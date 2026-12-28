// Experimental HTTP data plane for one operator-scoped Docker network.
// No Docker client/socket, dynamic destination from request, or public ingress.
// Release control remains separate; never retry a possibly side-effecting request.
import {createServer,request} from 'node:http';
import {readFileSync} from 'node:fs';
import {isIPv4} from 'node:net';
import {Transform,pipeline} from 'node:stream';
const methods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const hop=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','forwarded','expect']);
const idPattern=/^[a-z0-9][a-z0-9-]{0,62}$/;
const requestLimit=2*1024*1024,responseLimit=8*1024*1024;
function privateIp(ip){
  if(typeof ip!=='string'||!isIPv4(ip))return false;
  const [a,b]=ip.split('.').map(Number);
  return a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168);
}
function filtered(headers){
  const connection=String(headers.connection||'').split(',').map(s=>s.trim().toLowerCase());
  const result={};
  for(const [key,value] of Object.entries(headers)){
    const k=key.toLowerCase();
    if(value!==undefined&&!hop.has(k)&&!connection.includes(k)&&!k.startsWith('x-forwarded-')&&k!=='x-real-ip')result[k]=value;
  }
  return result;
}
function bounded(max){
  let bytes=0;
  return new Transform({transform(chunk,encoding,callback){bytes+=chunk.length;callback(bytes>max?new Error('Body limit exceeded'):null,chunk);}});
}
export function createScopedGateway({releases,stateFile,requireLease=false}){
  if(!releases||typeof releases!=='object'||Array.isArray(releases))throw new Error('Invalid operator release map');
  const targets=new Map();
  for(const [id,t] of Object.entries(releases)){
    if(!idPattern.test(id)||!t||Object.keys(t).sort().join(',')!=='host,port'||!privateIp(t.host)||!Number.isInteger(t.port)||t.port<1024||t.port>65535)throw new Error('Invalid fixed private upstream');
    targets.set(id,Object.freeze({host:t.host,port:t.port}));
  }
  if(!targets.size||targets.size>16)throw new Error('Invalid release count');
  function selected(){
    const s=JSON.parse(readFileSync(stateFile,'utf8'));
    const fields=requireLease?'active,expiresAt,generation,previous':'active,generation,previous';
    if(!s||Object.keys(s).sort().join(',')!==fields||!Number.isSafeInteger(s.generation)||s.generation<0||[s.active,s.previous].some(id=>id!==null&&!targets.has(id))||(s.active===null&&s.previous!==null)||(s.active!==null&&s.active===s.previous))throw new Error('Invalid persisted route');
    if(requireLease&&(!Number.isSafeInteger(s.expiresAt)||s.expiresAt<=Date.now()||s.expiresAt>Date.now()+30000))return null;
    return s.active===null?null:targets.get(s.active);
  }
  let inflight=0;
  const server=createServer({maxHeaderSize:16384,requestTimeout:15000,headersTimeout:5000},(req,res)=>{
    const fail=status=>{if(res.writableEnded||res.destroyed)return;if(res.headersSent){res.destroy();return;}res.writeHead(status,{'content-type':'text/plain','connection':'close'});res.end('Gateway request unavailable');};
    if(!methods.has(req.method)||!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')||req.headers.upgrade){fail(400);return;}
    if(req.headers['content-length']!==undefined&&Number(req.headers['content-length'])>requestLimit){fail(413);return;}
    let target;try{target=selected();}catch{fail(503);return;}
    if(!target||inflight>=32){fail(503);return;}
    inflight++;
    const headers=filtered(req.headers);
    delete headers.host;
    const upstream=request({hostname:target.host,port:target.port,path:req.url,method:req.method,headers,agent:false},reply=>{
      if(reply.headers['content-length']!==undefined&&Number(reply.headers['content-length'])>responseLimit){reply.destroy();fail(502);return;}
      const h=filtered(reply.headers);
      res.writeHead(reply.statusCode,h);
      pipeline(reply,bounded(responseLimit),res,err=>{if(err)res.destroy();});
    });
    // Distinguish an unreachable/refused peer from an expired deadline.
    // Set the terminal response before destroying the socket; subsequent
    // error callbacks must not truncate an already-ended error response.
    let timedOut=false;
    const deadline=()=>{timedOut=true;fail(504);upstream.destroy();};
    const timer=setTimeout(deadline,15000);
    const connectTimer=setTimeout(deadline,3000);
    upstream.once('socket',socket=>{
      if(!socket.connecting)clearTimeout(connectTimer);
      else socket.once('connect',()=>clearTimeout(connectTimer));
    });
    res.once('close',()=>{clearTimeout(timer);clearTimeout(connectTimer);inflight--;upstream.destroy();});
    upstream.on('error',()=>fail(timedOut?504:502));
    pipeline(req,bounded(requestLimit),upstream,err=>{if(err){fail(timedOut?504:502);upstream.destroy();}});
  });
  server.on('connect',(_req,socket)=>socket.destroy());
  server.on('upgrade',(_req,socket)=>socket.destroy());
  server.maxConnections=64;
  return server;
}
