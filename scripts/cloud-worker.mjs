#!/usr/bin/env node
// Standalone protocol probe, not a Docker executor. No paid services or host access.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
const [command, origin, credentialPath, outputPath]=process.argv.slice(2);
const endpoint=new URL(origin);
if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname!=='/'||!(endpoint.protocol==='https:'||(endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1')))throw new Error('Use an HTTPS origin (HTTP loopback only for local tests).');
function readPrivate(path){
  const full=resolve(path);
  if(process.platform!=='win32'&&(statSync(full).mode&0o077)!==0)throw new Error('Credential file must be private (0600).');
  return JSON.parse(readFileSync(full,'utf8'));
}
async function call(path,body={},workerToken){
  const res=await fetch(new URL('/internal/cloud-workers/'+path,endpoint),{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',...(workerToken?{Authorization:'Bearer '+workerToken}:{})},body:JSON.stringify(body)});
  if(!res.ok)throw new Error('Worker protocol HTTP '+res.status);
  return res.json();
}
if(command==='enroll'){
  if(!outputPath)throw new Error('Provide a new private worker credential output file.');
  const input=readPrivate(credentialPath);
  const result=await call('enroll',{id:input.id,enrollmentToken:input.enrollmentToken});
  writeFileSync(resolve(outputPath),JSON.stringify(result)+'\n',{mode:0o600,flag:'wx'});
  console.log('Worker enrolled. Remove the used enrollment file securely.');
}else if(command==='qualify'){
  const {workerToken}=readPrivate(credentialPath);
  const heartbeat=await call('heartbeat',{},workerToken);
  if(heartbeat.executionEnabled!==false)throw new Error('Unexpected execution mode.');
  const claim=await call('claim',{},workerToken);
  if(claim.kind!=='validate-spec-only'||claim.executionEnabled!==false)throw new Error('Unexpected job kind.');
  if(!claim.job){console.log('No pending specification.');}
  else{
    const j=claim.job;
    const accepted=typeof j.image==='string'&&/^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/.test(j.image)&&Number.isInteger(j.cpu_millis)&&j.cpu_millis>=100&&j.cpu_millis<=1000&&Number.isInteger(j.memory_mib)&&j.memory_mib>=128&&j.memory_mib<=1024&&Number.isInteger(j.port)&&j.port>=1024&&j.port<=65535;
    await call('result',{id:j.id,leaseId:j.qualification_lease_id,accepted},workerToken);
    console.log('Specification qualification recorded (no container executed).');
  }
}else throw new Error('Usage: cloud-worker.mjs enroll|qualify ORIGIN PRIVATE_JSON [NEW_PRIVATE_JSON]');
