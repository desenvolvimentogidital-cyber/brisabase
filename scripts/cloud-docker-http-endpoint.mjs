// CI-only transport for real Docker HTTP qualification; no public proxy or socket mount.
// The operator fixes full container IDs and group/network. Requests never choose targets.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isIPv4 } from 'node:net';
const run=promisify(execFile);
const label='io.brisabase.executor.qualification';
const idPattern=/^[a-f0-9]{64}$/;
const probe="const http=require('node:http');const [hostname,path,method]=process.argv.slice(1);const req=http.request({hostname,port:8080,path,method,agent:false,timeout:1200},res=>{const chunks=[];let n=0;res.on('data',c=>{n+=c.length;if(n>65536){res.destroy(new Error('limit'));return}chunks.push(c)});res.on('error',()=>process.exit(1));res.on('end',()=>console.log(JSON.stringify({status:res.statusCode,body:Buffer.concat(chunks).toString('base64')})))});req.on('timeout',()=>req.destroy(new Error('timeout')));req.on('error',()=>process.exit(1));req.end()";
async function inspect(id){
  const {stdout}=await run('docker',['inspect','--type','container',id],{timeout:2000,maxBuffer:1024*1024});
  return JSON.parse(stdout)[0];
}
export function dockerHttpEndpoint({group,networkId,gatewayId,targetId}){
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
  if(!/^[a-f0-9-]{36}$/.test(group)||![networkId,gatewayId,targetId].every(id=>typeof id==='string'&&idPattern.test(id)))throw new Error('Invalid scoped Docker endpoint.');
  return createServer(async(req,res)=>{
    if(!['GET','HEAD'].includes(req.method)||!['/','/health'].includes(req.url)){res.writeHead(400);res.end();return;}
    try{
      const [g,t]=await Promise.all([inspect(gatewayId),inspect(targetId)]);
      const find=c=>Object.values(c.NetworkSettings?.Networks||{}).find(n=>n.NetworkID===networkId);
      const gn=find(g),tn=find(t);
      if(g.Id!==gatewayId||t.Id!==targetId||g.Config.Labels?.[label]!==group||t.Config.Labels?.[label]!==group||!g.State.Running||!t.State.Running||!gn||!tn||!isIPv4(tn.IPAddress))throw new Error('Unavailable scoped target.');
      const {stdout}=await run('docker',['exec','--user','10001:10001',gatewayId,'node','-e',probe,tn.IPAddress,req.url,req.method],{timeout:1900,maxBuffer:100000});
      const result=JSON.parse(stdout);
      if(!Number.isInteger(result.status)||result.status<200||result.status>599||typeof result.body!=='string')throw new Error('Invalid response.');
      const body=Buffer.from(result.body,'base64');if(body.length>65536)throw new Error('Response limit.');
      res.writeHead(result.status,{'content-type':'text/plain'});res.end(req.method==='HEAD'?undefined:body);
    }catch{res.writeHead(503);res.end('Scoped container unavailable');}
  });
}
