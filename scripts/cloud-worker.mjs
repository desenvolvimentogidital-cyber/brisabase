#!/usr/bin/env node
// Protocol probe; local Docker qualification is explicitly restricted to disposable CI.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { QualificationHost } from './cloud-executor-qualification.mjs';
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
}else if(command==='qualify'||command==='qualify-local'){
  const local=command==='qualify-local';
  if(local&&(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'||endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!outputPath))throw new Error('Local execution qualification requires disposable CI, loopback and private operator policy.');
  const operator=local?readPrivate(outputPath):null;
  if(local&&(!operator||!Array.isArray(operator.approved)||!operator.approved.length||operator.approved.some(x=>typeof x!=='string'||!/^sha256:[a-f0-9]{64}$/.test(x))))throw new Error('Explicit local image allowlist required.');
  const {workerToken}=readPrivate(credentialPath);
  const heartbeat=await call('heartbeat',{},workerToken);
  if(heartbeat.executionEnabled!==false)throw new Error('Unexpected execution mode.');
  const claim=await call('claim',{},workerToken);
  if(claim.kind!=='validate-spec-only'||claim.executionEnabled!==false)throw new Error('Unexpected job kind.');
  if(!claim.job){console.log('No pending specification.');}
  else{
    const j=claim.job;
    let accepted=typeof j.image==='string'&&/^(?:sha256:[a-f0-9]{64}|[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64})$/.test(j.image)&&Number.isInteger(j.cpu_millis)&&j.cpu_millis>=100&&j.cpu_millis<=1000&&Number.isInteger(j.memory_mib)&&j.memory_mib>=128&&j.memory_mib<=1024&&Number.isInteger(j.port)&&j.port>=1024&&j.port<=65535;
    if(local&&accepted){
      // Never accept execution options from the request. The operator owns
      // the allowlist, capacity policy and shared lock in the private directory.
      accepted=operator.approved.includes(j.image);
      if(accepted){
        const remaining=Date.parse(j.qualification_lease_until)-Date.now();
        if(!Number.isFinite(remaining)||remaining<60000)throw new Error('Insufficient qualification lease duration.');
        const host=new QualificationHost({approved:operator.approved,lockPath:join(dirname(resolve(outputPath)),'executor.lock'),policy:operator.policy});
        const group=host.forGroup(j.id);
        if(group.inventory().length)throw new Error('Existing qualification container requires operator reconciliation.');
        let candidate;
        try{candidate=await group.start({image:j.image,cpuMillis:j.cpu_millis,memoryMiB:j.memory_mib});}
        catch{accepted=false;}
        finally{if(candidate)group.remove(candidate);}
        if(group.inventory().length)throw new Error('Qualification cleanup not confirmed.');
      }
    }
    await call('result',{id:j.id,leaseId:j.qualification_lease_id,accepted},workerToken);
    console.log(local?'Disposable local qualification recorded; no running container retained.':'Specification qualification recorded (no container executed).');
  }
}else throw new Error('Usage: cloud-worker.mjs enroll|qualify|qualify-local ORIGIN PRIVATE_JSON [NEW_PRIVATE_JSON_OR_OPERATOR_POLICY]');
