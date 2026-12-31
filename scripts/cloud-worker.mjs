#!/usr/bin/env node
// Protocol probe; local Docker qualification is explicitly restricted to disposable CI.
import { openSync, closeSync, fstatSync, lstatSync, readSync, writeFileSync, fsyncSync, unlinkSync, mkdirSync, rmdirSync, constants } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve, dirname, join } from 'node:path';
import { QualificationHost } from './cloud-executor-qualification.mjs';
import { qualifyRelease } from './cloud-release-qualification.mjs';
import { recoverRelease } from './cloud-release-recovery.mjs';
const [command, origin, credentialPath, outputPath]=process.argv.slice(2);
const endpoint=new URL(origin);
if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname!=='/'||!(endpoint.protocol==='https:'||(endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1')))throw new Error('Use an HTTPS origin (HTTP loopback only for local tests).');
const secretPattern=/^[A-Za-z0-9_-]{43}$/;
const uuidPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function privateDirectory(file){
  // Operator-owned parent; do not accept a writable shared directory or a
  // symbolic link as the immediate parent of a credential.
  const parent=lstatSync(dirname(file));
  if(!parent.isDirectory()||(process.platform!=='win32'&&(parent.uid!==process.getuid()||(parent.mode&0o077)!==0)))throw new Error('Credential directory must be private (0700).');
}
function readPrivate(path){
  const full=resolve(path);
  privateDirectory(full);
  let fd;
  try{
    fd=openSync(full,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
    const info=fstatSync(fd);
    if(!info.isFile()||info.size<1||info.size>65536||(process.platform!=='win32'&&(info.uid!==process.getuid()||(info.mode&0o077)!==0)))throw new Error('Unsafe credential file.');
    const buffer=Buffer.alloc(65537);let length=0;
    while(length<buffer.length){const count=readSync(fd,buffer,length,buffer.length-length,null);if(!count)break;length+=count;}
    if(length>65536)throw new Error('Credential file exceeds limit.');
    try{return JSON.parse(buffer.subarray(0,length).toString('utf8'));}catch{throw new Error('Invalid private JSON.');}
    finally{buffer.fill(0);}
  }finally{if(fd!==undefined)closeSync(fd);}
}
async function call(path,body={},workerToken){
  const res=await fetch(new URL('/internal/cloud-workers/'+path,endpoint),{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',...(workerToken?{Authorization:'Bearer '+workerToken}:{})},body:JSON.stringify(body)});
  if(!res.ok){const error=new Error('Worker protocol HTTP '+res.status);error.status=res.status;throw error;}
  return res.json();
}
if(command==='recover-session-local'||command==='reconcile-sessions-local'||command==='supervise-sessions-local'){
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'||endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!outputPath||(command==='recover-session-local'&&!uuidPattern.test(process.argv[6]||'')))throw new Error('Disposable recovery requires private operator policy and a valid scope.');
  readPrivate(outputPath);
  const {workerToken}=readPrivate(credentialPath);
  if(typeof workerToken!=='string'||!secretPattern.test(workerToken))throw new Error('Invalid worker credential.');
  async function reconcile(){
    const discovered=command==='recover-session-local'?{sessions:[{id:process.argv[6]}]}:await call('session-recoverable',{},workerToken);
    if(!Array.isArray(discovered.sessions)||discovered.sessions.length>4||discovered.sessions.some(s=>!s||!uuidPattern.test(s.id||'')))throw new Error('Invalid recovery inventory.');
    for(const {id} of discovered.sessions){
      const fenced=await call('session-recovery',{id},workerToken);
      if(!uuidPattern.test(fenced.workload_id||'')||!uuidPattern.test(fenced.lease_id||''))throw new Error('Invalid recovery authorization.');
      recoverRelease(join(dirname(resolve(outputPath)),'executor.lock'),fenced.workload_id,fenced.lease_id);
      const result=await call('session-finish',{id,leaseId:fenced.lease_id},workerToken);
      if(result.id!==id||result.state!=='stopped')throw new Error('Recovery receipt not confirmed.');
      console.log('Expired session fenced, recovered and durably stopped: PASS');
    }
    return discovered.sessions.length;
  }
  if(command==='supervise-sessions-local'){
    if(process.platform!=='linux')throw new Error('Disposable Linux CI only.');
    // Bounded supervisor qualification, not a production daemon. A stale
    // supervisor lock after SIGKILL is deliberately not broken automatically.
    const lock=join(dirname(resolve(outputPath)),'recovery-supervisor.lock');
    mkdirSync(lock,{mode:0o700});
    let stop=false,total=0,rounds=0;
    const onStop=()=>{stop=true;};
    process.on('SIGTERM',onStop);process.on('SIGINT',onStop);
    try{
      const deadline=process.hrtime.bigint()+30_000_000_000n;
      while(!stop&&process.hrtime.bigint()<deadline){
        total+=await reconcile();rounds++;
        if(!stop&&process.hrtime.bigint()<deadline)await delay(1000);
      }
      console.log('Supervisor rounds: '+rounds+'; recovered sessions: '+total);
    }finally{
      process.removeListener('SIGTERM',onStop);process.removeListener('SIGINT',onStop);
      rmdirSync(lock);
    }
  }else{
    const count=await reconcile();
    if(command==='reconcile-sessions-local')console.log('Reconciled sessions: '+count);
  }
}else if(command==='serve-release-local'){
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'||endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!outputPath||!uuidPattern.test(process.argv[6]||''))throw new Error('Disposable lifecycle requires loopback, private policy and explicit session ID.');
  const operator=readPrivate(outputPath),{workerToken}=readPrivate(credentialPath),id=process.argv[6];
  if(!Array.isArray(operator.approved)||!operator.approved.length||operator.approved.some(x=>typeof x!=='string'||!/^sha256:[a-f0-9]{64}$/.test(x))||typeof workerToken!=='string'||!secretPattern.test(workerToken))throw new Error('Invalid operator policy or worker credential.');
  const claimed=await call('session-claim',{id},workerToken);
  if(claimed.kind!=='disposable-lifecycle-only'||claimed.executionEnabled!==false||!claimed.job)throw new Error('Unexpected lifecycle mode.');
  const job=claimed.job,leaseId=job.qualification_lease_id;
  // No automatic retry of a claimed session. Cleanup is required before
  // confirming stop. A crash leaves a fenced journal for operator recovery.
  await qualifyRelease(job,operator,join(dirname(resolve(outputPath)),'executor.lock'),{renew:identity=>call('session-renew',{id,leaseId,...identity},workerToken)});
  const result=await call('session-finish',{id,leaseId},workerToken);
  if(result.id!==id||result.state!=='stopped')throw new Error('Cleanup receipt not confirmed.');
  console.log('Authorized lifecycle stopped with durable cleanup receipt: PASS');
}else if(command==='recover-release-local'){
  if(endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!outputPath||!process.argv[6])throw new Error('Recovery requires loopback, private operator file, workload and lease UUID.');
  readPrivate(credentialPath);
  const recovered=recoverRelease(join(dirname(resolve(credentialPath)),'executor.lock'),outputPath,process.argv[6]);
  console.log('Interrupted qualification recovered: '+JSON.stringify(recovered));
}else if(command==='enroll'){
  if(!outputPath)throw new Error('Provide a new private worker credential output file.');
  const input=readPrivate(credentialPath);
  if(!input||!uuidPattern.test(input.id||'')||!secretPattern.test(input.enrollmentToken||''))throw new Error('Invalid enrollment credentials.');
  const output=resolve(outputPath);
  privateDirectory(output);
  // Reserve the output exclusively BEFORE consuming the one-time token.
  const fd=openSync(output,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|(constants.O_NOFOLLOW||0),0o600);
  const identity=fstatSync(fd);let saved=false;
  try{
    const result=await call('enroll',{id:input.id,enrollmentToken:input.enrollmentToken});
    if(!result||typeof result.id!=='string'||result.id!==input.id||typeof result.workerToken!=='string'||!secretPattern.test(result.workerToken))throw new Error('Invalid enrollment response.');
    writeFileSync(fd,JSON.stringify({id:input.id,workerToken:result.workerToken})+'\n');
    fsyncSync(fd);saved=true;
  }catch{
    throw new Error('Enrollment was not saved. If the server consumed the token, an administrator must rotate it before retrying.');
  }finally{
    closeSync(fd);
    if(!saved){
      // Never delete a replacement created at the same path.
      try{const current=lstatSync(output);if(current.dev===identity.dev&&current.ino===identity.ino)unlinkSync(output);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  console.log('Worker enrolled. Remove the used enrollment file securely.');
}else if(command==='qualify'||command==='qualify-local'||command==='qualify-release-local'){
  const release=command==='qualify-release-local';
  const local=command!=='qualify';
  if(local&&(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'||endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!outputPath))throw new Error('Local execution qualification requires disposable CI, loopback and private operator policy.');
  const operator=local?readPrivate(outputPath):null;
  if(local&&(!operator||!Array.isArray(operator.approved)||!operator.approved.length||operator.approved.some(x=>typeof x!=='string'||!/^sha256:[a-f0-9]{64}$/.test(x))))throw new Error('Explicit local image allowlist required.');
  const {workerToken}=readPrivate(credentialPath);
  if(typeof workerToken!=='string'||!secretPattern.test(workerToken))throw new Error('Invalid worker credential.');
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
      if(accepted&&release){
        // Fail closed without reporting a result if orchestration/cleanup fails.
        accepted=await qualifyRelease(j,operator,join(dirname(resolve(outputPath)),'executor.lock'));
      }else if(accepted){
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
    const resultRequest={id:j.id,leaseId:j.qualification_lease_id,accepted};
    try{await call('result',resultRequest,workerToken);}
    catch(error){
      // A timeout/5xx may occur after COMMIT. Query the authenticated receipt,
      // never send result twice or launch another container on this lease.
      if(error.status&&error.status<500)throw error;
      const receipt=await call('result-status',{id:j.id,leaseId:j.qualification_lease_id},workerToken);
      if(receipt.id!==j.id||receipt.qualification_status!==(accepted?'qualified':'rejected'))throw new Error('Qualification result not confirmed.');
      console.log('Committed result recovered from durable receipt.');
    }
    console.log(local?'Disposable local qualification recorded; no running container retained.':'Specification qualification recorded (no container executed).');
  }
}else throw new Error('Usage: cloud-worker.mjs enroll|qualify|qualify-local|qualify-release-local|serve-release-local|recover-session-local|reconcile-sessions-local|supervise-sessions-local|recover-release-local ORIGIN PRIVATE_JSON [NEW_PRIVATE_JSON_OR_OPERATOR_POLICY]');
