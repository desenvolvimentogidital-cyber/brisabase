// Experimental HTTP data plane for one operator-scoped Docker network.
// No Docker client/socket, dynamic destination from request, or public ingress.
// Release control remains separate; never retry a possibly side-effecting request.
import {createServer,request} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {X509Certificate,createHash,createPrivateKey} from 'node:crypto';
import {readFileSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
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
function tlsPolicy(value){
  if(!value||Object.keys(value).sort().join(',')!=='ca,fingerprint,servername'||typeof value.ca!=='string'||value.ca.length>16384||typeof value.servername!=='string'||!/^release-[a-z0-9-]{1,63}\.internal$/.test(value.servername)||typeof value.fingerprint!=='string'||! /^[a-f0-9]{64}$/.test(value.fingerprint))throw new Error('Invalid TLS release identity');
  // Parse operator trust material before the listener starts.
  new X509Certificate(value.ca);
  return Object.freeze({...value});
}
function clientPolicy(value){
  if(!value||Object.keys(value).sort().join(',')!=='cert,key'||typeof value.cert!=='string'||typeof value.key!=='string'||value.cert.length>16384||value.key.length>16384)throw new Error('Invalid gateway client identity');
  const cert=new X509Certificate(value.cert),key=createPrivateKey(value.key);
  if(!cert.checkPrivateKey(key)||Date.parse(cert.validFrom)>Date.now()||Date.parse(cert.validTo)<=Date.now())throw new Error('Invalid gateway client certificate or key');
  return Object.freeze({cert:value.cert,key:value.key});
}
// Operator publishes a single atomic bundle, never a path from a request.
// Reject stale/reused generations within this process; invalid updates do not
// silently fall back to a cached key. Durable revocation belongs to the service.
export function rotatingClient(file,policyFile=null){
  if(typeof file!=='string'||!file.startsWith('/'))throw new Error('Invalid client identity file');
  let last=null;
  return ()=>{
    let fd,raw;
    try{
      fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const stat=fstatSync(fd);
      if(!stat.isFile()||stat.size<1||stat.size>32768||(stat.mode&0o022)!==0)throw new Error('Unsafe client identity file');
      raw=readFileSync(fd,'utf8');if(Buffer.byteLength(raw)>32768)throw new Error('Client identity exceeds limit');
    }finally{if(fd!==undefined)closeSync(fd);}
    const value=JSON.parse(raw);
    if(!value||Object.keys(value).sort().join(',')!=='cert,generation,key'||!Number.isSafeInteger(value.generation)||value.generation<1)throw new Error('Invalid client identity generation');
    const digest=createHash('sha256').update(raw).digest('hex');
    if(policyFile){
      // Operator-owned persistent authorization, independently mounted from the
      // rotating bundle. A stale bundle remains denied after process restart.
      const policy=JSON.parse(readFileSync(policyFile,'utf8'));
      if(!policy||Object.keys(policy).sort().join(',')!=='allowedFingerprints,minGeneration'||!Number.isSafeInteger(policy.minGeneration)||policy.minGeneration<1||!Array.isArray(policy.allowedFingerprints)||policy.allowedFingerprints.length>8||!policy.allowedFingerprints.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))throw new Error('Invalid persistent client policy');
      const cert=new X509Certificate(value.cert);
      const pin=createHash('sha256').update(cert.raw).digest('hex');
      if(value.generation<policy.minGeneration||!policy.allowedFingerprints.includes(pin))throw new Error('Client identity revoked or stale');
    }
    if(last&&(value.generation<last.generation||(value.generation===last.generation&&digest!==last.digest)))throw new Error('Client identity generation conflict');
    if(!last||value.generation>last.generation){
      const pair=clientPolicy({cert:value.cert,key:value.key}),cert=new X509Certificate(pair.cert);
      last={generation:value.generation,digest,pair,from:Date.parse(cert.validFrom),until:Date.parse(cert.validTo)};
    }
    if(Date.now()<last.from||Date.now()>=last.until)throw new Error('Client identity expired');
    return last.pair;
  };
}
export function createScopedGateway({releases,stateFile,requireLease=false,requireTls=false,requireMtls=false,clientIdentity=null,clientIdentityFile=null,clientPolicyFile=null}){
  if(clientIdentity&&clientIdentityFile)throw new Error('Only one gateway identity source is allowed');
  if(requireMtls&&(!requireTls||(!clientIdentity&&!clientIdentityFile)))throw new Error('Mutual TLS requires authenticated TLS and gateway identity');
  if((clientIdentity||clientIdentityFile)&&!requireTls)throw new Error('Gateway identity requires authenticated TLS');
  const fixedClient=clientIdentity?clientPolicy(clientIdentity):null;
  if(clientPolicyFile&&!clientIdentityFile)throw new Error('Persistent identity policy requires rotating identity');
  const loadClient=clientIdentityFile?rotatingClient(clientIdentityFile,clientPolicyFile):()=>fixedClient;
  if(clientIdentityFile)loadClient();
  if(requireTls&&!requireLease)throw new Error('TLS qualification requires expiring routes');
  if(!releases||typeof releases!=='object'||Array.isArray(releases))throw new Error('Invalid operator release map');
  const targets=new Map();
  for(const [id,t] of Object.entries(releases)){
    if(!idPattern.test(id)||!t||!['host,port','host,port,tls'].includes(Object.keys(t).sort().join(','))||!privateIp(t.host)||!Number.isInteger(t.port)||t.port<1024||t.port>65535)throw new Error('Invalid fixed private upstream');
    if(requireTls&&!t.tls)throw new Error('Authenticated TLS required for every release');
    targets.set(id,Object.freeze({host:t.host,port:t.port,tls:t.tls?tlsPolicy(t.tls):null}));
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
    let client;try{client=loadClient();}catch{fail(503);return;}
    inflight++;
    const headers=filtered(req.headers);
    delete headers.host;
    const transport=target.tls?httpsRequest:request;
    const tlsOptions=target.tls?{
      ca:target.tls.ca,servername:target.tls.servername,rejectUnauthorized:true,minVersion:'TLSv1.2',...(client||{}),
      checkServerIdentity:(_hostname,certificate)=>{
        const mismatch=checkServerIdentity(target.tls.servername,certificate);
        if(mismatch)return mismatch;
        if(!certificate.raw||createHash('sha256').update(certificate.raw).digest('hex')!==target.tls.fingerprint)return new Error('Release certificate fingerprint mismatch');
      }
    }:{};
    const upstream=transport({hostname:target.host,port:target.port,path:req.url,method:req.method,headers,agent:false,...tlsOptions},reply=>{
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
      if(target.tls)socket.once('secureConnect',()=>clearTimeout(connectTimer));
      else if(!socket.connecting)clearTimeout(connectTimer);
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
