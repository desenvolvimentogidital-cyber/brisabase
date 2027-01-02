import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, rmdirSync, copyFileSync, writeFileSync, readFileSync, rmSync, symlinkSync, chmodSync, existsSync, statSync, openSync, fstatSync, closeSync, constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
/*
 * Integration proof for docker-compose.local.yml.
 *
 * This client process talks only to the public BrisaBase HTTP/WebSocket API.
 * PostgreSQL, Redis and MinIO are reached exclusively through the running API;
 * there are no test doubles, direct database connections, or mock adapters.
 *
 * Run: BRISABASE_REAL_E2E=true npm.cmd run test:docker
 */
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { BrisaBaseClient } from '../../src/sdk/brisaBaseClient';

const enabled = process.env.BRISABASE_REAL_E2E === 'true';
if (!enabled) {
  console.log('Docker integration skipped. Set BRISABASE_REAL_E2E=true after the local compose stack is healthy.');
  process.exit(0);
}

const apiUrl = (process.env.BRISABASE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const serviceKey = process.env.BRISABASE_E2E_SERVICE_KEY || 'bb_srv_local_development_only';
const projectId = process.env.BRISABASE_E2E_PROJECT_ID || 'proj_local_1';
const environmentId = process.env.BRISABASE_E2E_ENVIRONMENT_ID || 'env_proj_local_1_development';
const runId = `docker_${Date.now().toString(36)}`;
const table = `proof_${runId}`;
const parentTable = `parent_${runId}`;
const childTable = `child_${runId}`;
const bucket = `proof-${Date.now().toString(36)}`;
const serviceHeaders = {
  apikey: serviceKey,
  'x-brisabase-service-bypass': 'true',
  'x-project-id': projectId,
  'x-environment-id': environmentId,
  'content-type': 'application/json',
};
let controlHeaders: Record<string, string> = {};
let isolationEnvironmentId: string | undefined;

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${apiUrl}${path}`, init);
}

async function body(response: Response): Promise<any> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}

async function expectStatus(response: Response, expected: number, description: string): Promise<any> {
  const payload = await body(response);
  assert.equal(response.status, expected, `${description}: ${JSON.stringify(payload)}`);
  return payload;
}

async function jsonRequest(path: string, method: string, payload: unknown, headers: HeadersInit = serviceHeaders, expected = 200): Promise<any> {
  const effectiveHeaders = headers === serviceHeaders && path.startsWith('/api/') && !path.startsWith('/api/auth/') ? controlHeaders : headers;
  return expectStatus(await request(path, { method, headers: effectiveHeaders, body: JSON.stringify(payload) }), expected, `${method} ${path}`);
}

function waitForSocketMessage(socket: WebSocket, predicate: (message: any) => boolean, timeoutMs = 10_000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Timed out waiting for a Realtime message from the Docker stack.'));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      let message: any;
      try { message = JSON.parse(raw.toString()); } catch { return; }
      if (!predicate(message)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    };
    socket.on('message', onMessage);
  });
}

async function signUp(email: string, password: string): Promise<any> {
  return jsonRequest('/api/auth/signup', 'POST', { email, password, project_id: projectId, environment_id: environmentId }, { 'content-type': 'application/json' }, 201);
}

async function login(email: string, password: string): Promise<any> {
  return jsonRequest('/api/auth/login', 'POST', { email, password, project_id: projectId, environment_id: environmentId }, { 'content-type': 'application/json' });
}

async function run(): Promise<void> {
  // Health endpoints tell the truth about each dependency. The complete health
  // report may be degraded for modules that are deliberately not certified as
  // persistent yet, but required Docker dependencies must all be healthy.
  const required = await expectStatus(await request('/health/required'), 200, 'required Docker health check');
  assert.equal(required.status, 'healthy');
  for (const service of ['database', 'redis', 'storage', 'mail', 'realtime']) {
    assert.equal(required.details?.[service]?.status, 'healthy', `${service} must be connected to a real service`);
  }
  for (const service of ['database', 'storage', 'realtime', 'functions', 'security', 'observability']) {
    const result = await expectStatus(await request(`/health/${service}`), 200, `health endpoint ${service}`);
    assert.notEqual(result.status, 'unhealthy', `${service} health endpoint is unavailable`);
  }

  const adminEmail = 'owner@brisabase.local';
  const adminPassword = 'SuperSecretSmokePassword123!';
  const bootstrap = await request('/api/admin/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-bootstrap-token': process.env.ADMIN_BOOTSTRAP_TOKEN || 'local-bootstrap-token-for-isolated-e2e-only-2026' }, body: JSON.stringify({ email: adminEmail, password: adminPassword, name: 'Local E2E Owner' }) });
  assert.equal(bootstrap.status, 201, `fresh-stack admin bootstrap must return HTTP 201: ${JSON.stringify(await body(bootstrap))}`);
  const adminLogin = await expectStatus(await request('/api/admin/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) }), 200, 'admin login');
  controlHeaders = { authorization: `Bearer ${adminLogin.access_token}`, 'x-organization-id': 'org_local_1', 'x-project-id': projectId, 'x-environment-id': environmentId, 'content-type': 'application/json' };
  await expectStatus(await request('/api/database/overview', { headers: serviceHeaders }), 403, 'data-plane service key must not enter the control plane');
  await expectStatus(await request('/api/functions', { headers: serviceHeaders }), 403, 'data-plane service key must not manage Functions');

  // Cloud central: real scoped persistence and idempotency; no Docker execution.
  const centralPath='/api/infrastructure/central';
  await expectStatus(await request(centralPath,{headers:serviceHeaders}),403,'data-plane cannot access central');
  const central=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'central overview');
  assert.equal(central.executionEnabled,false);
  assert.equal(central.externalProvisioningEnabled,false);
  const workload={requestKey:runId+'_workload',name:'proof-app',image:'nginx@sha256:'+'a'.repeat(64),cpuMillis:500,memoryMiB:512,port:8080};
  const reservation=await jsonRequest(centralPath+'/workloads','POST',workload,controlHeaders,201);
  assert.equal(reservation.status,'pending_worker');
  assert.equal((await jsonRequest(centralPath+'/workloads','POST',workload,controlHeaders)).id,reservation.id);
  await jsonRequest(centralPath+'/workloads','POST',{...workload,memoryMiB:1024},controlHeaders,409);
  await jsonRequest(centralPath+'/workloads','POST',{...workload,requestKey:runId+'_bad_image',image:'nginx:latest'},controlHeaders,400);
  const pending=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'central persisted reservation');
  assert.ok(pending.workloads.some((w:any)=>w.id===reservation.id));
  assert.equal(pending.usage.workloads,1);
  const workerPath=centralPath+'/workers';
  const enrolled=await jsonRequest(workerPath,'POST',{name:'proof-worker'},controlHeaders,201);
  const protocol='/internal/cloud-workers';
  const workerProtocolHeaders={'content-type':'application/json'};
  await jsonRequest(protocol+'/heartbeat','POST',{},workerProtocolHeaders,401);
  const enrollPayload={id:enrolled.id,enrollmentToken:enrolled.enrollmentToken};
  const enrollResults=await Promise.all([request(protocol+'/enroll',{method:'POST',headers:workerProtocolHeaders,body:JSON.stringify(enrollPayload)}),request(protocol+'/enroll',{method:'POST',headers:workerProtocolHeaders,body:JSON.stringify(enrollPayload)})]);
  assert.deepEqual(enrollResults.map(r=>r.status).sort(),[200,401]);
  const enrolledWorker=await body(enrollResults.find(r=>r.status===200)!);
  const workerHeaders={...workerProtocolHeaders,authorization:'Bearer '+enrolledWorker.workerToken};
  assert.equal((await jsonRequest(protocol+'/heartbeat','POST',{},workerHeaders)).executionEnabled,false);
  const claims=await Promise.all([jsonRequest(protocol+'/claim','POST',{},workerHeaders),jsonRequest(protocol+'/claim','POST',{},workerHeaders)]);
  assert.equal(claims.filter(c=>c.job).length,1);
  const job=claims.find(c=>c.job).job;
  assert.equal(job.id,reservation.id);
  const qualification={id:job.id,leaseId:job.qualification_lease_id,accepted:true};
  await jsonRequest(protocol+'/result','POST',{...qualification,leaseId:crypto.randomUUID()},workerHeaders,409);
  assert.equal((await jsonRequest(protocol+'/result','POST',qualification,workerHeaders)).qualification_status,'qualified');
  await jsonRequest(protocol+'/result','POST',qualification,workerHeaders,409);
  const receipt=await jsonRequest(protocol+'/result-status','POST',{id:job.id,leaseId:job.qualification_lease_id},workerHeaders);
  assert.equal(receipt.qualification_status,'qualified');
  const historyPath=centralPath+'/workloads/'+reservation.id+'/attempts';
  const history=await expectStatus(await request(historyPath,{headers:controlHeaders}),200,'durable attempt history');
  assert.equal(history.length,1);assert.equal(history[0].state,'qualified');
  assert.ok(!JSON.stringify(history).includes(job.qualification_lease_id));
  await expectStatus(await request(historyPath,{headers:serviceHeaders}),403,'data-plane cannot inspect worker history');
  const centralQualified=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'qualified reservation visible');
  assert.equal(centralQualified.workloads.find((w:any)=>w.id===reservation.id)?.qualification_status,'qualified');
  const workerList=await expectStatus(await request(workerPath,{headers:controlHeaders}),200,'worker inventory');
  assert.ok(workerList.some((w:any)=>w.id===enrolled.id));
  assert.ok(!JSON.stringify(workerList).includes(enrolledWorker.workerToken));
  assert.ok(!JSON.stringify(workerList).includes(enrolled.enrollmentToken));
  assert.ok(!Object.keys(workerList.find((w:any)=>w.id===enrolled.id)).some(key=>key.includes('hash')));
  const rotatedWorker=await jsonRequest(workerPath+'/'+enrolled.id+'/rotate','POST',{},controlHeaders);
  await jsonRequest(protocol+'/heartbeat','POST',{},workerHeaders,401);
  const replacement=await jsonRequest(protocol+'/enroll','POST',{id:enrolled.id,enrollmentToken:rotatedWorker.enrollmentToken},workerProtocolHeaders);
  await jsonRequest(workerPath+'/'+enrolled.id+'/revoke','POST',{},controlHeaders);
  await jsonRequest(protocol+'/heartbeat','POST',{}, {...workerProtocolHeaders,authorization:'Bearer '+replacement.workerToken},401);
  const cancelled=await jsonRequest(centralPath+'/workloads/'+reservation.id+'/cancel','POST',{},controlHeaders);
  assert.equal(cancelled.status,'cancelled');
  assert.equal((await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'released reservation')).usage.workloads,0);

  // Test actual server-clock lease expiry, cross-worker fencing and environment
  // isolation through HTTP only. No clock override, SQL mutation or short TTL.
  if(process.env.GITHUB_ACTIONS==='true'){
    const otherEnv=await jsonRequest('/api/projects/'+projectId+'/environments','POST',{name:'Worker isolation '+runId,type:'staging'},controlHeaders,201);
    assert.notEqual(otherEnv.id,environmentId);
    isolationEnvironmentId=otherEnv.id;
    const otherHeaders={...controlHeaders,'x-environment-id':otherEnv.id};
    const registrations:Array<{id:string;headers:Record<string,string>}>=[]; 
    const reservations:Array<{id:string;headers:Record<string,string>}>=[]; 
    const register=async(name:string,headers:Record<string,string>)=>{
      const reg=await jsonRequest(workerPath,'POST',{name},headers,201);
      registrations.push({id:reg.id,headers});
      const cred=await jsonRequest(protocol+'/enroll','POST',{id:reg.id,enrollmentToken:reg.enrollmentToken},workerProtocolHeaders);
      return {id:reg.id,headers:{...workerProtocolHeaders,authorization:'Bearer '+cred.workerToken}};
    };
    const reserve=async(suffix:string,headers:Record<string,string>)=>{
      const row=await jsonRequest(centralPath+'/workloads','POST',{...workload,requestKey:runId+suffix,cpuMillis:250,memoryMiB:128},headers,201);
      reservations.push({id:row.id,headers});return row;
    };
    const claim=async(headers:Record<string,string>)=>(await jsonRequest(protocol+'/claim','POST',{},headers)).job;
    const result=(j:any)=>({id:j.id,leaseId:j.qualification_lease_id,accepted:true});
    try{
      const a=await register('lease-worker-a',controlHeaders),b=await register('lease-worker-b',controlHeaders),foreign=await register('lease-worker-foreign',otherHeaders);
      const local=await reserve('_lease_retry',controlHeaders),remote=await reserve('_lease_foreign',otherHeaders);
      const localOverview=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'local environment inventory');
      assert.ok(localOverview.workloads.some((w:any)=>w.id===local.id));
      assert.ok(!localOverview.workloads.some((w:any)=>w.id===remote.id));
      const foreignOverview=await expectStatus(await request(centralPath,{headers:otherHeaders}),200,'foreign environment inventory');
      assert.ok(foreignOverview.workloads.some((w:any)=>w.id===remote.id));
      assert.ok(!foreignOverview.workloads.some((w:any)=>w.id===local.id));
      await jsonRequest(workerPath+'/'+a.id+'/rotate','POST',{},otherHeaders,404);
      await jsonRequest(centralPath+'/workloads/'+local.id+'/cancel','POST',{},otherHeaders,404);
      const first=await claim(a.headers);assert.equal(first.id,local.id);
      assert.equal(await claim(b.headers),null,'Live lease must not be stolen');
      // Even spoofed scope headers cannot change a worker's enrolled scope.
      const foreignJob=await claim({...foreign.headers,'x-project-id':projectId,'x-environment-id':environmentId});
      assert.equal(foreignJob.id,remote.id);
      await jsonRequest(protocol+'/result','POST',result(first),b.headers,409);
      await jsonRequest(protocol+'/result','POST',result(first),foreign.headers,409);
      await jsonRequest(protocol+'/result-status','POST',{id:first.id,leaseId:first.qualification_lease_id},foreign.headers,404);
      await expectStatus(await request(centralPath+'/workloads/'+local.id+'/attempts',{headers:otherHeaders}),404,'foreign attempt history denied');
      await jsonRequest(protocol+'/result','POST',result(foreignJob),a.headers,409);
      await jsonRequest(protocol+'/result','POST',result(foreignJob),foreign.headers);
      assert.equal(await claim(foreign.headers),null);
      // Wait for the actual two-minute lease, then fence the expired worker.
      const expires=Date.parse(first.qualification_lease_until);
      assert.ok(Number.isFinite(expires)&&expires-Date.now()>90000&&expires-Date.now()<=125000);
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,expires-Date.now()+1500)));
      await jsonRequest(protocol+'/result','POST',result(first),a.headers,409);
      const second=await claim(b.headers);assert.equal(second.id,local.id);
      assert.notEqual(second.qualification_lease_id,first.qualification_lease_id);
      await jsonRequest(protocol+'/result','POST',result(first),a.headers,409);
      // Administrative rotation interrupts a live lease; a third worker claim
      // uses a fresh fence. Revocation on attempt 3 exhausts the retry budget.
      const rotated=await jsonRequest(workerPath+'/'+b.id+'/rotate','POST',{},controlHeaders);
      await jsonRequest(protocol+'/result','POST',result(second),b.headers,401);
      const replacement=await jsonRequest(protocol+'/enroll','POST',{id:b.id,enrollmentToken:rotated.enrollmentToken},workerProtocolHeaders);
      const replacementHeaders={...workerProtocolHeaders,authorization:'Bearer '+replacement.workerToken};
      const third=await claim(a.headers);assert.equal(third.id,local.id);
      assert.notEqual(third.qualification_lease_id,second.qualification_lease_id);
      await jsonRequest(protocol+'/result','POST',result(second),replacementHeaders,409);
      await jsonRequest(workerPath+'/'+a.id+'/revoke','POST',{},controlHeaders);
      await jsonRequest(protocol+'/result','POST',result(third),a.headers,401);
      assert.equal(await claim(replacementHeaders),null);
      const exhausted=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'exhausted qualification');
      const row=exhausted.workloads.find((w:any)=>w.id===local.id);
      assert.equal(row.qualification_status,'exhausted');assert.equal(row.qualification_attempts,3);
      const attempts=await expectStatus(await request(centralPath+'/workloads/'+local.id+'/attempts',{headers:controlHeaders}),200,'three durable attempts');
      assert.deepEqual(attempts.map((x:any)=>x.attempt_no),[1,2,3]);
      assert.deepEqual(attempts.map((x:any)=>x.state),['expired','invalidated','invalidated']);
      assert.ok(attempts.every((x:any)=>x.finished_at));
      console.log('Real two-minute lease expiry, fresh fencing, cross-worker/environment denial, rotation and three-attempt exhaustion: PASS');
    }finally{
      for(const row of reservations)await jsonRequest(centralPath+'/workloads/'+row.id+'/cancel','POST',{},row.headers);
      for(const worker of registrations)await jsonRequest(workerPath+'/'+worker.id+'/revoke','POST',{},worker.headers);
    }
  }

  // Test the normal 15-minute enrollment issuance and the expired-token
  // predicate against a disposable real PostgreSQL fixture, without waiting
  // 15 minutes or introducing a test bypass in the public API.
  if(process.env.GITHUB_ACTIONS==='true'&&process.env.BRISABASE_DISPOSABLE_ENROLLMENT_EXPIRY_TEST==='true'){
    const reg=await jsonRequest(workerPath,'POST',{name:'expired-enrollment-proof'},controlHeaders,201);
    try{
      assert.equal(reg.expiresInSeconds,900);
      assert.match(reg.id,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
      const list=await expectStatus(await request(workerPath,{headers:controlHeaders}),200,'enrollment expiration inventory');
      const issued=Date.parse(list.find((w:any)=>w.id===reg.id).enrollment_expires_at);
      assert.ok(issued-Date.now()>870000&&issued-Date.now()<=905000);
      const run=promisify(execFile);
      const localOrigin=new URL(apiUrl);assert.equal(localOrigin.hostname,'127.0.0.1');
      const sql="UPDATE cloud_workers SET enrollment_expires_at=now()-interval '1 second' WHERE id='"+reg.id+"' AND name='expired-enrollment-proof' AND enrolled_at IS NULL RETURNING id";
      const changed=await run('docker',['compose','--project-name','brisabase-release-local','-f','docker-compose.local.yml','exec','-T','postgres','psql','-U','brisabase','-d','brisabase','-v','ON_ERROR_STOP=1','-tA','-c',sql],{timeout:10000});
      assert.ok(changed.stdout.includes(reg.id),'Only the disposable enrollment fixture may be expired');
      await jsonRequest(protocol+'/enroll','POST',{id:reg.id,enrollmentToken:reg.enrollmentToken},workerProtocolHeaders,401);
      const rotated=await jsonRequest(workerPath+'/'+reg.id+'/rotate','POST',{},controlHeaders);
      await jsonRequest(protocol+'/enroll','POST',{id:reg.id,enrollmentToken:reg.enrollmentToken},workerProtocolHeaders,401);
      await jsonRequest(protocol+'/enroll','POST',{id:reg.id,enrollmentToken:rotated.enrollmentToken},workerProtocolHeaders);
      console.log('Real 15-minute enrollment issuance, expired database fixture denied, old token fenced and rotated token accepted: PASS');
    }finally{await jsonRequest(workerPath+'/'+reg.id+'/revoke','POST',{},controlHeaders);}
  }

  // Run the real agent CLI against the real API, on a disposable CI Docker host.
  // No Docker socket in the API. The agent alone receives an operator allowlist.
  if(process.env.GITHUB_ACTIONS==='true'){
    const run=promisify(execFile);
    const dir=mkdtempSync(join(tmpdir(),'bb-worker-e2e-'));
    const tag='bb-worker-e2e:'+crypto.randomUUID();
    const releaseTag='bb-worker-release:'+crypto.randomUUID(),gatewayTag='bb-worker-gateway:'+crypto.randomUUID();
    const origin=new URL(apiUrl);
    if(origin.hostname==='localhost')origin.hostname='127.0.0.1';
    assert.equal(origin.hostname,'127.0.0.1');
    const cliEnrollment=join(dir,'enrollment.json'),cliCredential=join(dir,'worker.json'),cliPolicy=join(dir,'policy.json');
    const cliWorker=await jsonRequest(workerPath,'POST',{name:'cli-proof-worker'},controlHeaders,201);
    const invokeAt=(target:string,command:string,...args:string[])=>run(process.execPath,['scripts/cloud-worker.mjs',command,target,...args],{timeout:90000,env:{...process.env,BRISABASE_DISPOSABLE_EXECUTOR_TEST:'true'}});
    const invoke=(command:string,...args:string[])=>invokeAt(origin.origin,command,...args);
    try{
      const workerId:unknown=cliWorker.id,enrollmentToken:unknown=cliWorker.enrollmentToken;
      if(typeof workerId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(workerId)||typeof enrollmentToken!=='string'||!/^[A-Za-z0-9_-]{32,512}$/.test(enrollmentToken))throw new Error('Invalid worker enrollment fixture receipt.');
      writeFileSync(cliEnrollment,JSON.stringify({id:workerId,enrollmentToken}),{mode:0o600,flag:'wx'});
      const occupied=join(dir,'occupied.json'),linked=join(dir,'linked.json'),unsafe=join(dir,'unsafe.json'),replay=join(dir,'replay.json');
      writeFileSync(occupied,'preserve me',{mode:0o600});
      symlinkSync(cliEnrollment,linked);
      writeFileSync(unsafe,readFileSync(cliEnrollment),{mode:0o600});
      chmodSync(unsafe,0o644);
      await assert.rejects(()=>invoke('enroll',cliEnrollment,occupied));
      assert.equal(readFileSync(occupied,'utf8'),'preserve me');
      await assert.rejects(()=>invoke('enroll',linked,cliCredential));
      await assert.rejects(()=>invoke('enroll',unsafe,cliCredential));
      assert.equal(existsSync(cliCredential),false);
      // All local failures occurred before the one-time token was consumed.
      await invoke('enroll',cliEnrollment,cliCredential);
      assert.equal(statSync(cliCredential).mode&0o777,0o600);
      await assert.rejects(()=>invoke('enroll',cliEnrollment,replay));
      assert.equal(existsSync(replay),false);
      console.log('Worker enrollment output reservation, symlink/permission denial, token preservation and failed enrollment cleanup: PASS');
      // Pin the same immutable fixture base previously qualified by the executor.
      const base='node@sha256:752ea8a2f758c34002a0461bd9f1cee4f9a3c36d48494586f60ffce1fc708e0e';
      await run('docker',['pull',base],{timeout:120000});
      writeFileSync(join(dir,'Dockerfile'),['FROM '+base,'HEALTHCHECK --interval=1s --timeout=2s --retries=2 CMD ["node","-e","process.exit(0)"]','CMD ["node","-e","setInterval(()=>{},1000)"]',''].join('\n'));
      writeFileSync(join(dir,'.dockerignore'),'**\n!Dockerfile\n!.dockerignore\n');
      await run('docker',['build','--network','none','--tag',tag,dir],{timeout:120000});
      const image=(await run('docker',['image','inspect','--format','{{.Id}}',tag])).stdout.trim();
      assert.match(image,/^sha256:[a-f0-9]{64}$/);
      // Ensure credential files are excluded from the build context.
      writeFileSync(cliPolicy,JSON.stringify({approved:[image],policy:{count:2,cpuMillis:1000,memoryMiB:1024,reserveCpuMillis:500,reserveMemoryMiB:512}}),{mode:0o600});
      const localSpec={...workload,requestKey:runId+'_local_fixture',image,cpuMillis:250,memoryMiB:128};
      const localReservation=await jsonRequest(centralPath+'/workloads','POST',localSpec,controlHeaders,201);
      await invoke('qualify-local',cliCredential,cliPolicy);
      const qualified=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'CLI Docker qualification result');
      assert.equal(qualified.workloads.find((w:any)=>w.id===localReservation.id)?.qualification_status,'qualified');
      const remaining=await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+localReservation.id]);
      assert.equal(remaining.stdout.trim(),'');
      await jsonRequest(centralPath+'/workloads/'+localReservation.id+'/cancel','POST',{},controlHeaders);
      const denied=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_unapproved',image:'sha256:'+'f'.repeat(64)},controlHeaders,201);
      await invoke('qualify-local',cliCredential,cliPolicy);
      const rejected=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'CLI allowlist rejection');
      assert.equal(rejected.workloads.find((w:any)=>w.id===denied.id)?.qualification_status,'rejected');
      await jsonRequest(centralPath+'/workloads/'+denied.id+'/cancel','POST',{},controlHeaders);
      console.log('Real worker CLI, local allowlist, Docker healthcheck, cleanup and API result: PASS');
      // Forward one genuine qualification, then drop its successful result
      // response AFTER the real API commits. The CLI must read the receipt,
      // not replay the result. The proxy is local, disposable and path-limited.
      const lost=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_lost_response'},controlHeaders,201);
      let resultPosts=0,receiptPosts=0,dropped=false;
      const allowed=new Set(['heartbeat','claim','result','result-status'].map(x=>protocol+'/'+x));
      const faultProxy=createServer(async(req,res)=>{
        try{
          if(req.method!=='POST'||!allowed.has(req.url||'')){res.writeHead(404);res.end();return;}
          const chunks:Buffer[]=[];let bytes=0;
          for await(const chunk of req){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>65536){res.writeHead(413);res.end();return;}chunks.push(b);}
          const reply=await fetch(origin.origin+req.url,{method:'POST',headers:{'content-type':'application/json',authorization:req.headers.authorization||''},body:Buffer.concat(chunks).toString('utf8'),signal:AbortSignal.timeout(10000),redirect:'error'});
          const payload=await reply.text();
          if(req.url===protocol+'/result'){resultPosts++;if(reply.ok&&!dropped){dropped=true;res.destroy();return;}}
          if(req.url===protocol+'/result-status')receiptPosts++;
          res.writeHead(reply.status,{'content-type':'application/json'});res.end(payload);
        }catch{if(!res.destroyed){res.writeHead(502);res.end();}}
      });
      try{
        await new Promise<void>((resolve,reject)=>{faultProxy.once('error',reject);faultProxy.listen(0,'127.0.0.1',()=>resolve());});
        const address=faultProxy.address();
        assert.ok(address&&typeof address!=='string');
        const proof=await invokeAt('http://127.0.0.1:'+address.port,'qualify-local',cliCredential,cliPolicy);
        assert.match(proof.stdout,/Committed result recovered from durable receipt/);
        assert.equal(resultPosts,1);assert.equal(receiptPosts,1);assert.equal(dropped,true);
        const persisted=await expectStatus(await request(centralPath+'/workloads/'+lost.id+'/attempts',{headers:controlHeaders}),200,'lost result durable history');
        assert.equal(persisted.length,1);assert.equal(persisted[0].state,'qualified');
        assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+lost.id])).stdout.trim(),'');
        console.log('Real API committed result, dropped transport response, authenticated receipt and no duplicate execution: PASS');
      }finally{
        faultProxy.closeAllConnections();
        await new Promise<void>(resolve=>faultProxy.close(()=>resolve()));
        await jsonRequest(centralPath+'/workloads/'+lost.id+'/cancel','POST',{},controlHeaders);
      }
      // Full flow using the actual API reservation and CLI lease. Build in a
      // separate context that contains no credential files.
      const build=join(dir,'release-build');mkdirSync(build);
      for(const file of ['cloud-release-fixture-service.mjs','cloud-release-fixture-gateway.mjs','cloud-scoped-gateway.mjs','cloud-mtls-health-probe.mjs'])copyFileSync(join('scripts',file),join(build,file==='cloud-mtls-health-probe.mjs'?'health-probe.mjs':file));
      const tcpHealth=(port:number)=>'HEALTHCHECK --interval=1s --timeout=2s --retries=3 CMD ["node","-e","const s=require(\'net\').connect('+port+',\'127.0.0.1\');s.on(\'connect\',()=>process.exit(0));s.on(\'error\',()=>process.exit(1))"]';
      writeFileSync(join(build,'Dockerfile'),['FROM '+base,'WORKDIR /app','COPY cloud-release-fixture-service.mjs ./',tcpHealth(8443),'CMD ["node","cloud-release-fixture-service.mjs"]',''].join('\n'));
      await run('docker',['build','--network','none','--tag',releaseTag,build],{timeout:120000});
      writeFileSync(join(build,'Dockerfile'),['FROM '+base,'WORKDIR /app','COPY cloud-release-fixture-gateway.mjs cloud-scoped-gateway.mjs health-probe.mjs ./',tcpHealth(8080),'CMD ["node","cloud-release-fixture-gateway.mjs"]',''].join('\n'));
      await run('docker',['build','--network','none','--tag',gatewayTag,build],{timeout:120000});
      const releaseImage=(await run('docker',['image','inspect','--format','{{.Id}}',releaseTag])).stdout.trim();
      const gatewayImage=(await run('docker',['image','inspect','--format','{{.Id}}',gatewayTag])).stdout.trim();
      writeFileSync(join(dir,'identity-master.key'),crypto.randomBytes(32),{mode:0o600,flag:'wx'});
      writeFileSync(cliPolicy,JSON.stringify({approved:[releaseImage],gatewayImage,policy:{count:2,cpuMillis:1000,memoryMiB:1024,reserveCpuMillis:500,reserveMemoryMiB:512},diskPolicy:{path:dir,minFreeMiB:128}}),{mode:0o600});
      const integrated=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_integrated_release',image:releaseImage,port:8443},controlHeaders,201);
      try{
        const proof=await invoke('qualify-release-local',cliCredential,cliPolicy);
        assert.match(proof.stdout,/Release identities restored from authenticated encrypted custody: PASS/);
        assert.match(proof.stdout,/Reserved image, generated identity, scoped gateway, mTLS promotion, data path, revocation and cleanup: PASS/);
        const attempts=await expectStatus(await request(centralPath+'/workloads/'+integrated.id+'/attempts',{headers:controlHeaders}),200,'integrated release receipt');
        assert.equal(attempts.length,1);assert.equal(attempts[0].state,'qualified');
        assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+integrated.id])).stdout.trim(),'');
        assert.equal((await run('docker',['network','ls','-q','--filter','label=io.brisabase.executor.qualification='+integrated.id])).stdout.trim(),'');
        console.log('Real API reservation through worker, scoped Docker release, mTLS gateway and durable receipt: PASS');
        // Explicit authorization is required even for a qualified reservation.
        const sessionPath=centralPath+'/workloads/'+integrated.id;
        await jsonRequest(protocol+'/session-claim','POST',{id:crypto.randomUUID()},workerProtocolHeaders,401);
        const session=await jsonRequest(sessionPath+'/authorize-session','POST',{workerId:cliWorker.id},controlHeaders,201);
        const again=await jsonRequest(sessionPath+'/authorize-session','POST',{workerId:cliWorker.id},controlHeaders,201);
        assert.equal(again.id,session.id);
        const live=invoke('serve-release-local',cliCredential,cliPolicy,session.id);
        // Attach a handler immediately to avoid an unhandled rejection while polling.
        live.catch(()=>undefined);
        try{
          let state:any;
          for(let i=0;i<50;i++){
            state=await expectStatus(await request(sessionPath+'/session',{headers:controlHeaders}),200,'authorized lifecycle state');
            if(state.state==='running')break;
            await new Promise(resolve=>setTimeout(resolve,500));
          }
          assert.equal(state.state,'running');
          assert.match(state.service_fingerprint,/^[a-f0-9]{64}$/);assert.match(state.gateway_fingerprint,/^[a-f0-9]{64}$/);assert.notEqual(state.service_fingerprint,state.gateway_fingerprint);
          const firstRenewal=Date.parse(state.last_renewed_at);
          await assert.rejects(()=>invoke('recover-session-local',cliCredential,cliPolicy,session.id));
          await new Promise(resolve=>setTimeout(resolve,12000));
          state=await expectStatus(await request(sessionPath+'/session',{headers:controlHeaders}),200,'renewed lifecycle state');
          assert.equal(state.state,'running');
          assert.ok(Date.parse(state.last_renewed_at)>firstRenewal);
          const ids=(await run('docker',['ps','-q','--filter','label=io.brisabase.executor.qualification='+integrated.id])).stdout.trim().split('\n').filter(Boolean);
          assert.equal(ids.length,2);
          await jsonRequest(sessionPath+'/stop-session','POST',{},controlHeaders);
          const result=await live;
          assert.match(result.stdout,/Authorized lifecycle stopped with durable cleanup receipt: PASS/);
          const stopped=await expectStatus(await request(sessionPath+'/session',{headers:controlHeaders}),200,'stopped lifecycle receipt');
          assert.equal(stopped.state,'stopped');assert.ok(stopped.stopped_at);
          assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+integrated.id])).stdout.trim(),'');
          await assert.rejects(()=>invoke('serve-release-local',cliCredential,cliPolicy,session.id));
          console.log('Explicit lifecycle authorization, sustained authenticated session, lease renewal, operator stop and durable cleanup receipt: PASS');
        }finally{
          await jsonRequest(sessionPath+'/stop-session','POST',{},controlHeaders);
          await live.catch(()=>undefined);
        }
      }finally{await jsonRequest(centralPath+'/workloads/'+integrated.id+'/cancel','POST',{},controlHeaders);}
      // Lose the finish request BEFORE the API commits, after successful
      // local cleanup. Recovery must use durable proof, not restart Docker.
      const lostFinish=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_lost_session_finish',image:releaseImage,port:8443},controlHeaders,201);
      const finishPath=centralPath+'/workloads/'+lostFinish.id;
      let finishLease='',finishPosts=0;
      const lifecycleProxy=createServer(async(req,res)=>{
        try{
          if(req.method!=='POST'||![protocol+'/session-claim',protocol+'/session-renew',protocol+'/session-finish'].includes(req.url||'')){res.writeHead(404);res.end();return;}
          const chunks:Buffer[]=[];let bytes=0;
          for await(const chunk of req){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>65536){res.writeHead(413);res.end();return;}chunks.push(b);}
          const body=Buffer.concat(chunks).toString('utf8');
          if(req.url===protocol+'/session-finish'){finishPosts++;finishLease=JSON.parse(body).leaseId;res.destroy();return;}
          const reply=await fetch(origin.origin+req.url,{method:'POST',headers:{'content-type':'application/json',authorization:req.headers.authorization||''},body,signal:AbortSignal.timeout(10000),redirect:'error'});
          res.writeHead(reply.status,{'content-type':'application/json'});res.end(await reply.text());
        }catch{if(!res.destroyed){res.writeHead(502);res.end();}}
      });
      try{
        await invoke('qualify-release-local',cliCredential,cliPolicy);
        const session=await jsonRequest(finishPath+'/authorize-session','POST',{workerId:cliWorker.id},controlHeaders,201);
        await new Promise<void>((resolve,reject)=>{lifecycleProxy.once('error',reject);lifecycleProxy.listen(0,'127.0.0.1',()=>resolve());});
        const address=lifecycleProxy.address();assert.ok(address&&typeof address!=='string');
        const live=invokeAt('http://127.0.0.1:'+address.port,'serve-release-local',cliCredential,cliPolicy,session.id);
        live.catch(()=>undefined);
        try{
          let state:any;
          for(let i=0;i<50;i++){
            state=await expectStatus(await request(finishPath+'/session',{headers:controlHeaders}),200,'lost finish lifecycle readiness');
            if(state.state==='running')break;
            await new Promise(resolve=>setTimeout(resolve,500));
          }
          assert.equal(state.state,'running');
          await jsonRequest(finishPath+'/cancel','POST',{},controlHeaders);
          await assert.rejects(()=>live);
          assert.equal(finishPosts,1);assert.match(finishLease,/^[a-f0-9-]{36}$/);
          assert.equal(existsSync(join(dir,'release-'+lostFinish.id)),false);
          const receipt=join(dir,'recovered-'+lostFinish.id+'-'+finishLease+'.json');
          const receiptFd=openSync(receipt,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
          try { assert.equal(fstatSync(receiptFd).mode&0o777,0o600); assert.equal(JSON.parse(readFileSync(receiptFd,'utf8')).lease,finishLease); } finally { closeSync(receiptFd); }
          assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+lostFinish.id])).stdout.trim(),'');
          assert.equal((await run('docker',['network','ls','-q','--filter','label=io.brisabase.executor.qualification='+lostFinish.id])).stdout.trim(),'');
          const held=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'lost finish quota held');
          assert.ok(held.usage.workloads>=1);
          for(let i=0;i<50;i++){
            state=await expectStatus(await request(finishPath+'/session',{headers:controlHeaders}),200,'lost finish expired lease');
            if(state.state==='recovery_required')break;
            await new Promise(resolve=>setTimeout(resolve,500));
          }
          assert.equal(state.state,'recovery_required');
          assert.match((await invoke('reconcile-sessions-local',cliCredential,cliPolicy)).stdout,/Reconciled sessions: 1/);
          assert.match((await invoke('reconcile-sessions-local',cliCredential,cliPolicy)).stdout,/Reconciled sessions: 0/);
          const stopped=await expectStatus(await request(finishPath+'/session',{headers:controlHeaders}),200,'lost finish recovered');
          assert.equal(stopped.state,'stopped');assert.ok(stopped.recovered_at);
          const released=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'lost finish quota released');
          assert.equal(released.usage.workloads,held.usage.workloads-1);
          console.log('Lost session finish before commit, durable local cleanup proof, fencing and quota release: PASS');
        }finally{await jsonRequest(finishPath+'/stop-session','POST',{},controlHeaders);await live.catch(()=>undefined);}
      }finally{
        lifecycleProxy.closeAllConnections();
        if(lifecycleProxy.listening)await new Promise<void>(resolve=>lifecycleProxy.close(()=>resolve()));
        await jsonRequest(finishPath+'/cancel','POST',{},controlHeaders);
      }
      // Exercise crash recovery for a persistent session rather than only a
      // specification lease. The database expiration is the recovery fence.
      const crashSessionWork=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_session_recovery',image:releaseImage,port:8443},controlHeaders,201);
      const crashPath=centralPath+'/workloads/'+crashSessionWork.id;
      try{
        await invoke('qualify-release-local',cliCredential,cliPolicy);
        const session=await jsonRequest(crashPath+'/authorize-session','POST',{workerId:cliWorker.id},controlHeaders,201);
        // Obtain a running session, then kill the actual child process.
        const child=execFile(process.execPath,['scripts/cloud-worker.mjs','serve-release-local',origin.origin,cliCredential,cliPolicy,session.id],{timeout:90000,env:{...process.env,BRISABASE_DISPOSABLE_EXECUTOR_TEST:'true'}});
        const ended=new Promise<void>((resolve)=>child.once('close',()=>resolve()));
        try{
          let state:any;
          for(let i=0;i<50;i++){
            state=await expectStatus(await request(crashPath+'/session',{headers:controlHeaders}),200,'crash session readiness');
            if(state.state==='running')break;
            await new Promise(resolve=>setTimeout(resolve,500));
          }
          assert.equal(state.state,'running');
          child.kill('SIGKILL');await ended;
          await jsonRequest(crashPath+'/cancel','POST',{},controlHeaders);
          const held=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'cancelled session still reserved');
          assert.ok(held.usage.workloads>=1);
          await assert.rejects(()=>invoke('recover-session-local',cliCredential,cliPolicy,session.id));
          assert.match((await invoke('reconcile-sessions-local',cliCredential,cliPolicy)).stdout,/Reconciled sessions: 0/);
          // Start the supervisor before natural expiry. It must discover
          // and fence the session without an operator supplying its ID.
          const supervisorLock=join(dir,'recovery-supervisor.lock');
          mkdirSync(supervisorLock,{mode:0o700});
          try{
            await assert.rejects(()=>invoke('supervise-sessions-local',cliCredential,cliPolicy));
            assert.ok(existsSync(supervisorLock));
          }finally{rmdirSync(supervisorLock);}
          const recovered=await invoke('supervise-sessions-local',cliCredential,cliPolicy);
          assert.match(recovered.stdout,/Expired session fenced, recovered and durably stopped: PASS/);
          assert.match(recovered.stdout,/Supervisor rounds: (?:[2-9]|[1-9][0-9]+); recovered sessions: 1/);
          assert.equal(existsSync(supervisorLock),false);
          assert.match((await invoke('reconcile-sessions-local',cliCredential,cliPolicy)).stdout,/Reconciled sessions: 0/);
          const stopped=await expectStatus(await request(crashPath+'/session',{headers:controlHeaders}),200,'recovered session');
          assert.equal(stopped.state,'stopped');assert.ok(stopped.recovered_at);
          assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+crashSessionWork.id])).stdout.trim(),'');
          const released=await expectStatus(await request(centralPath,{headers:controlHeaders}),200,'recovered quota released');
          assert.equal(released.usage.workloads,held.usage.workloads-1);
          console.log('Persistent session SIGKILL, held quota, natural expiry, server-authorized recovery, durable identities and quota release: PASS');
        }finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await ended;}
      }finally{await jsonRequest(crashPath+'/cancel','POST',{},controlHeaders);}
      // Crash with host lock held, after Docker start returned successfully.
      // A wrong lease or missing checkpoint must never retire the lock.
      const locked=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_locked_start',image:releaseImage,port:8443},controlHeaders,201);
      const lockDir=join(dir,'executor.lock'),checkpointPath=join(lockDir,'completed-start.json');
      try{
        await assert.rejects(()=>run(process.execPath,['scripts/cloud-worker.mjs','qualify-release-local',origin.origin,cliCredential,cliPolicy],{timeout:90000,env:{...process.env,BRISABASE_DISPOSABLE_EXECUTOR_TEST:'true',BRISABASE_TEST_KILL_AFTER_DOCKER_START:'true'}}),(error:any)=>error.signal==='SIGKILL');
        const journal=JSON.parse(readFileSync(join(dir,'release-'+locked.id,'journal.json'),'utf8'));
        const checkpoint=readFileSync(checkpointPath);
        assert.equal(JSON.parse(checkpoint.toString('utf8')).lease,journal.lease);
        await jsonRequest(centralPath+'/workloads/'+locked.id+'/cancel','POST',{},controlHeaders);
        await assert.rejects(()=>invoke('recover-release-local',cliPolicy,locked.id,crypto.randomUUID()));
        rmSync(checkpointPath);
        await assert.rejects(()=>invoke('recover-release-local',cliPolicy,locked.id,journal.lease));
        assert.ok(existsSync(lockDir));
        assert.ok((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+locked.id])).stdout.trim());
        // Restore the exact recorded proof only in this test fixture.
        writeFileSync(checkpointPath,checkpoint,{mode:0o600,flag:'wx'});
        await invoke('recover-release-local',cliPolicy,locked.id,journal.lease);
        assert.equal(existsSync(lockDir),false);
        assert.equal((await run('docker',['ps','-aq','--filter','label=io.brisabase.executor.qualification='+locked.id])).stdout.trim(),'');
        assert.equal((await run('docker',['network','ls','-q','--filter','label=io.brisabase.executor.qualification='+locked.id])).stdout.trim(),'');
        console.log('Actual SIGKILL with completed Docker start, ambiguous lock denial, scoped checkpoint recovery and cleanup: PASS');
      }finally{await jsonRequest(centralPath+'/workloads/'+locked.id+'/cancel','POST',{},controlHeaders);}
      // Actual process death after authenticated promotion, followed by an
      // explicit recovery. Cancel in the real API first to fence the lease.
      const interrupted=await jsonRequest(centralPath+'/workloads','POST',{...localSpec,requestKey:runId+'_interrupted_release',image:releaseImage,port:8443},controlHeaders,201);
      const groupLabel='io.brisabase.executor.qualification';
      const foreignGroup=crypto.randomUUID();
      let unrelated:string|undefined;
      try{
        await assert.rejects(()=>run(process.execPath,['scripts/cloud-worker.mjs','qualify-release-local',origin.origin,cliCredential,cliPolicy],{timeout:90000,env:{...process.env,BRISABASE_DISPOSABLE_EXECUTOR_TEST:'true',BRISABASE_TEST_KILL_RELEASE_AFTER_PROMOTION:'true'}}),(error:any)=>error.signal==='SIGKILL');
        const journalPath=join(dir,'release-'+interrupted.id,'journal.json');
        const journal=JSON.parse(readFileSync(journalPath,'utf8'));
        assert.equal(journal.group,interrupted.id);assert.match(journal.lease,/^[a-f0-9-]{36}$/);
        const leftovers=(await run('docker',['ps','-aq','--filter','label='+groupLabel+'='+interrupted.id])).stdout.trim().split('\n').filter(Boolean);
        assert.equal(leftovers.length,2);
        // Create the foreign-group fixture only after the crash, so it cannot
        // consume the two reserved slots while the release is starting.
        unrelated=(await run('docker',['create','--network','none','--cpus','0.25','--memory','128m','--label',groupLabel+'='+foreignGroup,releaseImage])).stdout.trim();
        await jsonRequest(centralPath+'/workloads/'+interrupted.id+'/cancel','POST',{},controlHeaders);
        await assert.rejects(()=>invoke('recover-release-local',cliPolicy,interrupted.id,crypto.randomUUID()));
        assert.equal((await run('docker',['ps','-aq','--filter','label='+groupLabel+'='+interrupted.id])).stdout.trim().split('\n').length,2);
        const recovered=await invoke('recover-release-local',cliPolicy,interrupted.id,journal.lease);
        assert.match(recovered.stdout,/Interrupted qualification recovered/);
        assert.equal(existsSync(journalPath),false);
        assert.equal((await run('docker',['ps','-aq','--filter','label='+groupLabel+'='+interrupted.id])).stdout.trim(),'');
        assert.equal((await run('docker',['network','ls','-q','--filter','label='+groupLabel+'='+interrupted.id])).stdout.trim(),'');
        assert.equal(JSON.parse(readFileSync(join(dir,'recovered-'+interrupted.id+'-'+journal.lease+'.json'),'utf8')).containers,2);
        assert.ok((await run('docker',['inspect','--format','{{.Id}}',unrelated])).stdout.trim()===unrelated);
        const attempts=await expectStatus(await request(centralPath+'/workloads/'+interrupted.id+'/attempts',{headers:controlHeaders}),200,'cancelled interrupted attempt');
        assert.equal(attempts.length,1);assert.equal(attempts[0].state,'cancelled');
        console.log('Actual worker SIGKILL, API fencing, lease-scoped recovery, durable receipt and unrelated container preservation: PASS');
      }finally{
        if(unrelated)await run('docker',['rm','-f',unrelated]).catch(()=>undefined);
        await jsonRequest(centralPath+'/workloads/'+interrupted.id+'/cancel','POST',{},controlHeaders);
      }
    }finally{
      await jsonRequest(workerPath+'/'+cliWorker.id+'/revoke','POST',{},controlHeaders);
      for(const imageTag of [tag,releaseTag,gatewayTag])await run('docker',['image','rm',imageTag]).catch(()=>undefined);
      rmSync(dir,{recursive:true,force:true});
    }
  }

  // AUTH: signup, login/JWT, get user, refresh rotation and logout use
  // PostgreSQL session/token records and Redis-backed rate limiting.
  const password = `Docker-E2E-${runId}-Password!`;
  const userAEmail = `alice.${runId}@brisabase.local`;
  const userBEmail = `bob.${runId}@brisabase.local`;
  const signupA = await signUp(userAEmail, password);
  const signupB = await signUp(userBEmail, password);
  assert.ok(signupA.session?.access_token && signupB.session?.access_token, 'development seed must allow verified local signup');
  const insightsPath='/api/security/insights';
  const insightsBefore=await expectStatus(await request(insightsPath,{headers:controlHeaders}),200,'security insights before fixture');
  const otherHeaders=isolationEnvironmentId?{...controlHeaders,'x-environment-id':isolationEnvironmentId}:undefined;
  const otherBefore=otherHeaders?await expectStatus(await request(insightsPath,{headers:otherHeaders}),200,'foreign insights before fixture'):undefined;
  for(let n=0;n<6;n++){
    await jsonRequest('/api/auth/login','POST',{email:`e02-missing-${runId}-${n}@brisabase.local`,password,project_id:projectId,environment_id:environmentId},{'content-type':'application/json'},401);
  }
  const insightsAfter=await expectStatus(await request(insightsPath,{headers:controlHeaders}),200,'security insights after fixture');
  assert.equal(insightsAfter.mode,'local-threshold-advisory');
  assert.ok(insightsAfter.signals.some((signal:any)=>signal.code==='LOGIN_FAILURE_BURST'));
  assert.ok(insightsAfter.counts.failedLogins>=insightsBefore.counts.failedLogins+6);
  const rateSpike=insightsAfter.signals.find((signal:any)=>signal.code==='LOGIN_FAILURE_RATE_SPIKE');
  assert.ok(rateSpike&&rateSpike.observed>=6&&rateSpike.threshold>=6,'real recent login burst must produce adaptive advisory');
  assert.ok(!JSON.stringify(insightsAfter).includes('"recent"'),'no per-event time classification may leak');
  assert.deepEqual(Object.keys(insightsAfter).sort(),['counts','mode','sampleLimit','sampledEvents','signals','truncated','windowMinutes']);
  assert.ok(!JSON.stringify(insightsAfter).includes('@brisabase.local'));
  if(otherHeaders){
    const otherAfter=await expectStatus(await request(insightsPath,{headers:otherHeaders}),200,'foreign insights after fixture');
    assert.equal(otherAfter.counts.failedLogins,otherBefore.counts.failedLogins);
    assert.deepEqual(otherAfter.signals,otherBefore.signals,'local login burst cannot affect other environment advisories');
  }
  const deniedInsights=await request(insightsPath,{headers:serviceHeaders});
  assert.ok([401,403].includes(deniedInsights.status),'data-plane service credential cannot see security insights');
  console.log('Security insights: real failed-login advisory, aggregate privacy and environment isolation: PASS');
  const loginA = await login(userAEmail, password);
  const loginB = await login(userBEmail, password);
  let accessA = loginA.session.access_token as string;
  const accessB = loginB.session.access_token as string;
  let sdkA = new BrisaBaseClient({ url: apiUrl, projectId, environmentId, accessToken: accessA });
  const sdkService = new BrisaBaseClient({ url: apiUrl, projectId, environmentId, apiKey: serviceKey });
  const sdkAdmin = new BrisaBaseClient({ url: apiUrl, projectId, environmentId, accessToken: adminLogin.access_token });
  const userA = await expectStatus(await request('/api/auth/user', { headers: { authorization: `Bearer ${accessA}` } }), 200, 'get signed-in user');
  assert.equal(userA.email, userAEmail);
  assert.equal((await sdkA.auth.getUser()).email, userAEmail, 'SDK Auth client must use the real API');
  const firstRefresh = loginA.session.refresh_token as string;
  const rotated = await jsonRequest('/api/auth/refresh', 'POST', { refresh_token: firstRefresh }, { 'content-type': 'application/json' });
  assert.notEqual(rotated.refresh_token, firstRefresh, 'refresh token must rotate');
  await expectStatus(await request('/api/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: firstRefresh }) }), 401, 'reused refresh token must be rejected');
  await expectStatus(await request('/api/auth/user', { headers: { authorization: `Bearer ${rotated.access_token}` } }), 401, 'refresh replay must revoke the rotated session family');
  const recoveredLoginA = await login(userAEmail, password);
  accessA = recoveredLoginA.session.access_token as string;
  sdkA = new BrisaBaseClient({ url: apiUrl, projectId, environmentId, accessToken: accessA });
  const userAAfterReplay = await expectStatus(await request('/api/auth/user', { headers: { authorization: `Bearer ${accessA}` } }), 200, 'new login after replay revocation');
  assert.equal(userAAfterReplay.email, userAEmail);
  if(isolationEnvironmentId){
    const remoteHeaders={...controlHeaders,'x-environment-id':isolationEnvironmentId};
    const remoteAuth=`/api/projects/${projectId}/environments/${isolationEnvironmentId}/auth`;
    const remoteUsers=await expectStatus(await request(remoteAuth+'/users',{headers:remoteHeaders}),200,'list users in other environment');
    assert.ok(Array.isArray(remoteUsers)&&!remoteUsers.some((row:any)=>row.id===userA.id));
    await expectStatus(await request(remoteAuth+'/users/'+userA.id+'/status',{method:'PATCH',headers:remoteHeaders,body:JSON.stringify({status:'disabled'})}),404,'cannot disable a user from a different environment');
    await expectStatus(await request(remoteAuth+'/users/'+userA.id+'/authorization',{method:'PATCH',headers:remoteHeaders,body:JSON.stringify({role:'user',claims:{foreign:true}})}),404,'cannot alter claims across environments');
    await expectStatus(await request(remoteAuth+'/sessions/'+recoveredLoginA.session.session_id+'/revoke',{method:'POST',headers:remoteHeaders,body:'{}'}),404,'cannot revoke session from different environment');
    await expectStatus(await request('/api/auth/user',{headers:{authorization:`Bearer ${accessA}`}}),200,'local account remains active after all denied changes');
    console.log('Auth cross-environment: no foreign list/read, status, claims or session revocation; original session intact: PASS');
  }

  // DATABASE: schemas, tables, rows, relationship, index, migration, SQL,
  // PostgreSQL function and trigger all execute through the real data plane.
  await jsonRequest('/api/database/schemas', 'POST', { name: 'public' }, serviceHeaders, 201);
  await jsonRequest('/api/database/tables', 'POST', {
    name: parentTable,
    columns: [{ name: 'id', type: 'text', isPrimaryKey: true, isNullable: false }],
  }, serviceHeaders, 201);
  await jsonRequest('/api/database/tables', 'POST', {
    name: childTable,
    columns: [{ name: 'id', type: 'text', isPrimaryKey: true, isNullable: false }, { name: 'parent_id', type: 'text', isNullable: false }],
  }, serviceHeaders, 201);
  await jsonRequest('/api/database/relationships', 'POST', { fromTable: childTable, fromColumn: 'parent_id', toTable: parentTable, toColumn: 'id', type: 'one-to-many', onDelete: 'CASCADE', onUpdate: 'NO ACTION' }, serviceHeaders, 201);
  await jsonRequest('/api/database/indexes', 'POST', { name: `idx_${childTable}_parent`, tableName: childTable, columns: ['parent_id'], type: 'btree', isUnique: false }, serviceHeaders, 201);
  await jsonRequest('/api/database/tables', 'POST', {
    name: table,
    columns: [
      { name: 'id', type: 'text', isPrimaryKey: true, isNullable: false },
      { name: 'owner_id', type: 'text', isNullable: false },
      { name: 'message', type: 'text', isNullable: false },
    ],
  }, serviceHeaders, 201);
  const databaseFunction = `touch_${runId}`;
  await jsonRequest('/api/database/functions', 'POST', { name: databaseFunction, returnType: 'trigger', language: 'plpgsql', definition: 'BEGIN RETURN NEW; END' }, serviceHeaders, 201);
  await jsonRequest('/api/database/triggers', 'POST', { name: `trg_${runId}`, tableName: table, event: 'INSERT', timing: 'BEFORE', functionName: databaseFunction }, serviceHeaders, 201);
  const migration = await jsonRequest('/api/database/migrations', 'POST', { name: `insert-${runId}`, sqlUp: `INSERT INTO ${table} (id,owner_id,message) VALUES ('migration-row','system','from migration')` }, serviceHeaders, 201);
  assert.equal(migration.status, 'success');
  const sql = await jsonRequest('/api/database/sql/execute', 'POST', { query: `SELECT id FROM ${table} WHERE id = 'migration-row'` }, serviceHeaders);
  assert.equal(sql.rowCount, 1, 'SQL editor must query the real project schema');
  const scopedPlan=await jsonRequest('/api/database/sql/explain','POST',{query:`SELECT id FROM ${table} WHERE id = 'migration-row'`,analyze:false},serviceHeaders);
  assert.ok(scopedPlan.plan,'EXPLAIN must remain functional for a scoped read');
  for(const endpoint of ['/api/database/sql/execute','/api/database/sql/explain']){
    for(const query of [`SELECT id FROM ${table}; SELECT 1`,`SELECT * FROM ${table}, pg_roles`,`SELECT * FROM ${table}, public.users`,{query:'SELECT 1'}]){
      await jsonRequest(endpoint,'POST',{query},serviceHeaders,400);
    }
  }
  const afterDeniedSql=await jsonRequest('/api/database/sql/execute','POST',{query:`SELECT id FROM ${table} WHERE id = 'migration-row'`},serviceHeaders);
  assert.equal(afterDeniedSql.rowCount,1,'Rejected SQL must leave the project table unchanged');
  const auditView=await jsonRequest('/api/database/objects/views','POST',{name:'view_'+runId,query:`SELECT id FROM ${table} WHERE id='migration-row'`},serviceHeaders,201);
  assert.equal(auditView.name,'view_'+runId);
  const auditMatView=await jsonRequest('/api/database/objects/materialized-views','POST',{name:'mat_'+runId,query:`SELECT id FROM ${table} WHERE id='migration-row'`},serviceHeaders,201);
  assert.equal(auditMatView.name,'mat_'+runId);
  const enumName='enum_'+runId;
  const enumValues=['normal',"it's safe","back\\slash","x'); DROP TABLE proof; --",'ação','é'.repeat(31),'😀'];
  const createdEnum=await jsonRequest('/api/database/objects/enums','POST',{name:enumName,values:enumValues},serviceHeaders,201);
  assert.deepEqual(createdEnum.values,enumValues);
  const enums=await expectStatus(await request('/api/database/objects/enums',{headers:controlHeaders}),200,'enum literal roundtrip');
  assert.deepEqual(enums.find((item:any)=>item.name===enumName)?.values,enumValues);
  for(const values of [[],['a',' a '],[''],['é'.repeat(32)],['x\u0000y'],['\uD800'],[{}],Array(1025).fill('a')]){
    await jsonRequest('/api/database/objects/enums','POST',{name:'denied_'+enumName,values},serviceHeaders,400);
  }
  const tableAfterEnum=await jsonRequest('/api/database/sql/execute','POST',{query:`SELECT id FROM ${table} WHERE id = 'migration-row'`},serviceHeaders);
  assert.equal(tableAfterEnum.rowCount,1,'Enum labels must never execute as SQL.');

  for(const endpoint of ['/api/database/objects/views','/api/database/objects/materialized-views'])await jsonRequest(endpoint,'POST',{name:'denied_'+runId,query:'SELECT * FROM public.auth_users'},serviceHeaders,400);
  await jsonRequest('/api/database/functions','POST',{name:'denied_fn_'+runId,returnType:'text',language:'sql',definition:'SELECT id FROM public.auth_users'},serviceHeaders,400);
  await jsonRequest('/api/database/migrations','POST',{name:'denied-'+runId,sqlUp:'SELECT * FROM public.auth_users'},serviceHeaders,400);

  const literalQuery=await jsonRequest('/api/database/sql/execute','POST',{query:"SELECT 'it''s safe; --' AS literal, 9007199254740993::text AS exact_number"},serviceHeaders);
  assert.equal(literalQuery.rows[0].literal,"it's safe; --");
  assert.equal(literalQuery.rows[0].exact_number,'9007199254740993');
  const parameterized=await jsonRequest('/api/database/sql/execute','POST',{query:`SELECT id FROM ${table} WHERE id = 'migration-row' AND message = 'from migration'`,maxRows:1},serviceHeaders);
  assert.equal(parameterized.rowCount,1,'Bound comparison values and independent result limit must coexist');
  await jsonRequest('/api/database/sql/execute','POST',{query:`UPDATE ${table} SET message='it''s safe; --' WHERE id='migration-row'`},serviceHeaders);
  const restoredLiteral=await jsonRequest('/api/database/sql/execute','POST',{query:`SELECT message FROM ${table} WHERE id='migration-row'`},serviceHeaders);
  assert.equal(restoredLiteral.rows[0].message,"it's safe; --");
  await jsonRequest('/api/database/sql/execute','POST',{query:`UPDATE ${table} SET message='from migration' WHERE id='migration-row'`},serviceHeaders);
  for(const query of ["SELECT E'abc'","SELECT 'a' 'b'","SELECT 1 ## 2"])await jsonRequest('/api/database/sql/execute','POST',{query},serviceHeaders,400);

  // SECURITY/RLS: service bypass is explicit; users can only see their own row.
  for (const [operation, condition] of [
    ['SELECT', 'row.owner_id = auth.uid()'],
    ['INSERT', 'new.owner_id = auth.uid()'],
    ['UPDATE', 'row.owner_id = auth.uid() and new.owner_id = auth.uid()'],
    ['DELETE', 'row.owner_id = auth.uid()'],
  ]) {
    await jsonRequest('/api/security/policies', 'POST', { name: `${operation.toLowerCase()} own ${table}`, resourceType: 'table', resource: table, operation, condition }, serviceHeaders, 201);
  }
  const localPolicies=await expectStatus(await request('/api/security/policies',{headers:controlHeaders}),200,'list scoped RLS policies');
  const ownPolicy=localPolicies.find((policy:any)=>policy.resource===table&&policy.operation==='SELECT');
  assert.ok(ownPolicy);
  for(const patch of [{id:'forged'},{organizationId:'foreign'},{projectId:'foreign'},{environmentId:'foreign'},{operation:'EXECUTE'},{enabled:'false'},{condition:'true and'},{condition:'('.repeat(25)+'true'+')'.repeat(25)}]){
    await jsonRequest('/api/security/policies/'+ownPolicy.id,'PATCH',patch,controlHeaders,400);
  }
  if(isolationEnvironmentId){
    const otherScope={...controlHeaders,'x-environment-id':isolationEnvironmentId};
    const remotePolicies=await expectStatus(await request('/api/security/policies',{headers:otherScope}),200,'list other environment policies');
    assert.ok(!remotePolicies.some((policy:any)=>policy.id===ownPolicy.id));
    await jsonRequest('/api/security/policies/'+ownPolicy.id,'PATCH',{enabled:false},otherScope,404);
    await expectStatus(await request('/api/security/policies/'+ownPolicy.id,{method:'DELETE',headers:otherScope}),404,'foreign environment cannot delete policy');
  }
  const renamed=await jsonRequest('/api/security/policies/'+ownPolicy.id,'PATCH',{name:'E02 '+ownPolicy.name},controlHeaders);
  assert.equal(renamed.id,ownPolicy.id);assert.equal(renamed.projectId,projectId);assert.equal(renamed.environmentId,environmentId);assert.equal(renamed.condition,ownPolicy.condition);
  console.log('RLS policy management: immutable identity, invalid expressions and foreign scope denied: PASS');
  const userARow = await jsonRequest(`/rest/v1/${table}`, 'POST', { id: 'alice-row', owner_id: signupA.user.id, message: 'private alice row' }, serviceHeaders, 201);
  await jsonRequest(`/rest/v1/${table}`, 'POST', { id: 'bob-row', owner_id: signupB.user.id, message: 'private bob row' }, serviceHeaders, 201);
  assert.equal(userARow.id, 'alice-row');
  const aRows = await expectStatus(await request(`/rest/v1/${table}?select=id,owner_id,message&order=id.asc`, { headers: { authorization: `Bearer ${accessA}` } }), 200, 'RLS select for user A');
  const bRows = await expectStatus(await request(`/rest/v1/${table}?select=id,owner_id,message&order=id.asc`, { headers: { authorization: `Bearer ${accessB}` } }), 200, 'RLS select for user B');
  assert.ok(aRows.some((row: any) => row.id === 'alice-row'));
  assert.ok(!aRows.some((row: any) => row.id === 'bob-row'), 'user A must not receive user B private data');
  assert.ok(bRows.some((row: any) => row.id === 'bob-row'));
  assert.ok(!bRows.some((row: any) => row.id === 'alice-row'), 'user B must not receive user A private data');
  const sdkRows = await sdkA.from(table).select('id,owner_id').eq('id', 'alice-row').get();
  assert.equal(sdkRows.error, null, `SDK Database error: ${JSON.stringify(sdkRows.error)}`);
  assert.equal(sdkRows.data?.[0]?.id, 'alice-row', 'SDK Database client must honor real RLS scope');
  assert.ok((await sdkAdmin.security.listPolicies()).some((policy: any) => policy.resource === table), 'SDK Security client must use an administrative control-plane session');
  assert.ok(Array.isArray(await sdkAdmin.observability.health()), 'SDK Observability client must use an administrative control-plane session');
  const anonymous = await request(`/rest/v1/${table}?select=id`);
  assert.ok(anonymous.status >= 400, `anonymous request unexpectedly accessed scoped data (${anonymous.status})`);

  // REST + REALTIME: the change events follow API commits into PostgreSQL and
  if(isolationEnvironmentId){
    const deniedSocket=new WebSocket(`${apiUrl.replace(/^http/,'ws')}/realtime/v1/websocket`);
    try{
      await new Promise<void>((resolve,reject)=>{deniedSocket.once('open',resolve);deniedSocket.once('error',reject);});
      const denied=waitForSocketMessage(deniedSocket,m=>m.type==='error'&&m.error?.code==='AUTH_FAILED');
      deniedSocket.send(JSON.stringify({type:'connect',apiKey:serviceKey,projectId,environmentId:isolationEnvironmentId}));
      await denied;
      console.log('Realtime cross-environment credential mismatch denied: PASS');
    }finally{deniedSocket.close();}
  }
  // Redis-backed WebSocket delivery. INSERT, UPDATE and DELETE are all proven.
  const socket = new WebSocket(`${apiUrl.replace(/^http/, 'ws')}/realtime/v1/websocket`);
  try {
    await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
    const connected = waitForSocketMessage(socket, (message) => message.type === 'connected' && message.payload?.connectionId);
    socket.send(JSON.stringify({ type: 'connect', apiKey: serviceKey }));
    await connected;
    const subscribed = waitForSocketMessage(socket, (message) => message.type === 'subscribed' && message.channel === 'docker-proof');
    socket.send(JSON.stringify({ type: 'subscribe', channel: 'docker-proof', schema: 'public', table, event: '*' }));
    await subscribed;

    const insertEvent = waitForSocketMessage(socket, (message) => message.type === 'event' && message.table === table && message.payload?.event === 'INSERT' && message.payload?.new?.id === 'realtime-row');
    await jsonRequest(`/rest/v1/${table}`, 'POST', { id: 'realtime-row', owner_id: signupA.user.id, message: 'created through REST' }, serviceHeaders, 201);
    await insertEvent;
    const updateEvent = waitForSocketMessage(socket, (message) => message.type === 'event' && message.table === table && message.payload?.event === 'UPDATE' && message.payload?.new?.message === 'updated through REST');
    await jsonRequest(`/rest/v1/${table}/realtime-row`, 'PATCH', { message: 'updated through REST' }, serviceHeaders);
    await updateEvent;
    const deleteEvent = waitForSocketMessage(socket, (message) => message.type === 'event' && message.table === table && message.payload?.event === 'DELETE' && message.payload?.old?.id === 'realtime-row');
    await expectStatus(await request(`/rest/v1/${table}/realtime-row`, { method: 'DELETE', headers: serviceHeaders }), 204, 'REST delete');
    await deleteEvent;
  } finally {
    socket.close();
  }

  const sdkRealtimeEvent = new Promise<any>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SDK Realtime client timed out.')), 10_000);
    const channel = sdkService.channel('sdk-docker-proof').on('postgres_changes', { event: 'INSERT', schema: 'public', table }, async (event) => {
      if (event.new?.id !== 'sdk-realtime-row') return;
      clearTimeout(timer);
      await channel.unsubscribe();
      resolve(event);
    });
    channel.subscribe().then(async () => {
      await jsonRequest(`/rest/v1/${table}`, 'POST', { id: 'sdk-realtime-row', owner_id: signupA.user.id, message: 'SDK subscription proof' }, serviceHeaders, 201);
    }).catch((error) => { clearTimeout(timer); reject(error); });
  });
  assert.equal((await sdkRealtimeEvent).new.id, 'sdk-realtime-row', 'SDK Realtime client must receive a real event');

  const filtered = await expectStatus(await request(`/rest/v1/${table}?select=id,message&message=ilike.%private%&order=id.asc&limit=1&offset=0`, { headers: serviceHeaders }), 200, 'REST filtering, ordering, selection and pagination');
  assert.equal(filtered.length, 1);

  // FUNCTIONS: this proves the sandboxed runtime, API authentication, secret
  // redaction path, environment variables, queue/cron control and metrics on
  // the running server. Persistent Functions storage remains separately marked
  // as a known limitation by /health/functions.
  // Function slugs are public URL identifiers and are normalized by the API.
  // Keep this test's invocation URL identical to the resulting slug.
  const functionSlug = `echo-${runId.replace(/_/g, '-')}`;
  const createdFunction = await jsonRequest('/api/functions', 'POST', {
    name: `Echo ${runId}`,
    slug: functionSlug,
    access: 'service',
    code: 'export default async (req, ctx) => ({ status: 200, body: { source: req.body?.source || null, environment: ctx.env.LOCAL_E2E_FLAG || null, hasSecret: Boolean(ctx.secrets.LOCAL_E2E_SECRET) } });',
  }, serviceHeaders, 201);
  await jsonRequest(`/api/functions/${createdFunction.id}/deploy`, 'POST', {}, serviceHeaders);
  await jsonRequest('/api/functions/secrets/LOCAL_E2E_SECRET', 'PUT', { value: `secret-${runId}` }, serviceHeaders, 201);
  await jsonRequest('/api/functions/environment/LOCAL_E2E_FLAG', 'PUT', { value: 'real-runtime' }, serviceHeaders);
  const functionResponse = await expectStatus(await request(`/functions/v1/${functionSlug}`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ source: 'docker-integration' }) }), 200, 'Function invocation');
  assert.equal(functionResponse.source, 'docker-integration');
  assert.equal(functionResponse.environment, 'real-runtime');
  assert.equal(functionResponse.hasSecret, true);
  const functionLogs = await expectStatus(await request(`/api/functions/${createdFunction.id}/logs`, { headers: controlHeaders }), 200, 'Function logs');
  const functionMetrics = await expectStatus(await request(`/api/functions/${createdFunction.id}/metrics`, { headers: controlHeaders }), 200, 'Function metrics');
  assert.ok(functionLogs.length >= 1 && functionMetrics.invocations >= 1);
  assert.ok((await sdkAdmin.functions.list()).some((item: any) => item.id === createdFunction.id), 'SDK Functions control-plane client must use an administrative session');
  await jsonRequest(`/api/functions/${createdFunction.id}/crons`, 'POST', { expression: '* * * * *' }, serviceHeaders, 201);
  const queue = await jsonRequest('/api/functions/queues', 'POST', { name: `queue-${runId}` }, serviceHeaders, 201);
  const queued = await jsonRequest(`/api/functions/queues/${queue.name}/jobs`, 'POST', { functionId: createdFunction.id, payload: { source: 'queue' } }, serviceHeaders, 201);
  assert.equal(queued.status, 'queued');

  // STORAGE: all bytes go through MinIO, while object metadata/version state is
  // persisted in PostgreSQL. The public API never returns storageKey here.
  const createdBucket = await jsonRequest('/api/storage/buckets', 'POST', { name: bucket, versioningEnabled: true }, serviceHeaders, 201);
  assert.equal(createdBucket.name, bucket);
  // The real data plane is deny-by-default. Grant the E2E user only their own
  // object prefix before validating the public SDK storage contract.
  for (const operation of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
    await jsonRequest('/api/security/policies', 'POST', {
      name: `Docker storage ${operation.toLowerCase()} own ${runId}`,
      resourceType: 'storage',
      resource: `${bucket}/*`,
      operation,
      condition: 'context.path starts_with auth.uid()',
    }, serviceHeaders, 201);
  }
  const firstUpload = await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`, { method: 'POST', headers: { ...serviceHeaders, 'content-type': 'text/plain', 'x-storage-metadata': JSON.stringify({ source: 'docker-e2e' }) }, body: 'first MinIO version' }), 201, 'storage upload v1');
  const secondUpload = await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`, { method: 'POST', headers: { ...serviceHeaders, 'content-type': 'text/plain' }, body: 'second MinIO version' }), 201, 'storage upload v2');
  assert.equal(firstUpload.storageKey, undefined);
  assert.equal(secondUpload.storageKey, undefined);
  assert.equal(firstUpload.metadata.source, 'docker-e2e');
  const downloaded = await request(`/storage/v1/object/${bucket}/proof.txt`, { headers: serviceHeaders });
  assert.equal(downloaded.status, 200);
  assert.equal(await downloaded.text(), 'second MinIO version');
  // The proof object was written by the service role with an explicit RLS
  // bypass. A normal dashboard session must not silently inherit that bypass.
  await expectStatus(await request(`/api/storage/buckets/${bucket}/versions?path=proof.txt`, { headers: controlHeaders }), 403, 'control-plane storage versions must honor RLS');
  const versions = await expectStatus(await request(`/storage/v1/object/versions/${bucket}?path=proof.txt`, { headers: serviceHeaders }), 200, 'service storage versions');
  assert.ok(versions.length >= 1, 'versioning must retain the prior object version');
  const signed = await jsonRequest(`/storage/v1/object/signed/${bucket}`, 'POST', { path: 'proof.txt', expiresIn: 60 }, serviceHeaders);
  const signedDownload = await fetch(signed.signedUrl);
  assert.equal(signedDownload.status, 200);
  assert.equal(await signedDownload.text(), 'second MinIO version');
  // Signed URLs are scoped bearer capabilities; reject altered grammar,
  // signature, object path and operation. Do not log tokens.
  const proofUrl=new URL(signed.signedUrl);
  const proofToken=proofUrl.searchParams.get('token');
  assert.ok(proofToken);
  const signedReadPath=(value:string)=>proofUrl.pathname+'?token='+encodeURIComponent(value);
  await expectStatus(await request(signedReadPath(proofToken+'.extra')),403,'signed token trailing segment denied');
  const last=proofToken.slice(-1);
  await expectStatus(await request(signedReadPath(proofToken.slice(0,-1)+(last==='A'?'B':'A'))),403,'altered signed token denied');
  await expectStatus(await request(proofUrl.pathname.replace(/proof\.txt$/,'other.txt')+'?token='+encodeURIComponent(proofToken)),403,'signed token path substitution denied');
  await expectStatus(await request(proofUrl.pathname.replace('/object/sign/','/object/upload/')+'?token='+encodeURIComponent(proofToken),{method:'PUT',headers:{'content-type':'text/plain'},body:'must not write'}),403,'read token cannot authorize upload');
  if(isolationEnvironmentId){
    await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`,{headers:{...serviceHeaders,'x-environment-id':isolationEnvironmentId}}),401,'storage service key cannot change environment');
    await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`,{headers:{authorization:`Bearer ${accessA}`,'x-project-id':projectId,'x-environment-id':isolationEnvironmentId}}),401,'storage user token cannot change environment');
  }
  console.log('Storage signed capability: strict grammar, signature/path/operation denial and scoped credential checks: PASS');
  const shortSigned=await jsonRequest(`/storage/v1/object/signed/${bucket}`,'POST',{path:'proof.txt',expiresIn:1},serviceHeaders);
  const expires=Date.parse(shortSigned.expiresAt);
  assert.ok(Number.isFinite(expires));
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,expires-Date.now())+150));
  const expiredPath=new URL(shortSigned.signedUrl);
  await expectStatus(await request(expiredPath.pathname+expiredPath.search),403,'expired signed URL denied');
  const validAgain=await jsonRequest(`/storage/v1/object/signed/${bucket}`,'POST',{path:'proof.txt',expiresIn:60},serviceHeaders);
  const newRead=new URL(validAgain.signedUrl);
  const readAgain=await request(newRead.pathname+newRead.search);
  assert.equal(readAgain.status,200);
  assert.equal(await readAgain.text(),'second MinIO version');
  console.log('E02 Storage signed URL expiry: expired capability denied, fresh capability works: PASS');
  await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`, { method: 'DELETE', headers: serviceHeaders }), 200, 'storage soft delete');
  await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt`, { headers: serviceHeaders }), 404, 'soft-deleted object must not download');
  await jsonRequest(`/storage/v1/object/restore/${bucket}`, 'POST', { path: 'proof.txt' }, serviceHeaders);
  const restored = await request(`/storage/v1/object/${bucket}/proof.txt`, { headers: serviceHeaders });
  assert.equal(restored.status, 200);
  assert.equal(await restored.text(), 'second MinIO version');
  const sdkPath = `${userA.id}/sdk.txt`;
  const sdkUpload = await sdkA.storage.from(bucket).upload(sdkPath, 'SDK MinIO object');
  assert.equal(sdkUpload.error, null, `SDK Storage upload error: ${JSON.stringify(sdkUpload.error)}`);
  const sdkDownload = await sdkA.storage.from(bucket).download(sdkPath);
  assert.equal(sdkDownload.error, null, `SDK Storage download error: ${JSON.stringify(sdkDownload.error)}`);
  assert.equal(await sdkDownload.data?.text(), 'SDK MinIO object');
  await expectStatus(await request(`/storage/v1/object/${bucket}/proof.txt?soft=false`, { method: 'DELETE', headers: serviceHeaders }), 200, 'storage purge');

  // Same signed custom claim gates REST, GraphQL and private Storage.
  // A real scoped authorization update must revoke previously issued tokens.
  const claimObject='claims-proof.txt';
  const claimObjectUrl='/storage/v1/object/'+bucket+'/'+claimObject;
  const claimPolicy=await jsonRequest('/api/security/policies','POST',{
    name:'E02 claims table '+runId,resourceType:'table',resource:table,operation:'SELECT',
    condition:"row.id = 'bob-row' and auth.claim('e02_reader') = true",
  },controlHeaders,201);
  const claimStoragePolicy=await jsonRequest('/api/security/policies','POST',{
    name:'E02 claims storage '+runId,resourceType:'storage',resource:bucket+'/'+claimObject,operation:'SELECT',
    condition:"auth.claim('e02_reader') = true",
  },controlHeaders,201);
  await expectStatus(await request(claimObjectUrl,{method:'POST',headers:{...serviceHeaders,'content-type':'text/plain'},body:'claim protected fixture'}),201,'create private claims object');
  const authorizationPath='/api/projects/'+projectId+'/environments/'+environmentId+'/auth/users/'+userA.id+'/authorization';
  const privateChannel='private:custom:e02-'+runId;
  const setReader=(enabled:boolean)=>jsonRequest(authorizationPath,'PATCH',{role:'user',claims:enabled?{e02_reader:true,realtime_private_channels:[privateChannel]}:{}},controlHeaders);
  const claimSlug='claim-'+runId.replace(/_/g,'-');
  const claimFunction=await jsonRequest('/api/functions','POST',{name:'E02 claims '+runId,slug:claimSlug,access:'authenticated',executionMode:'user',
    code:'export default async (req,ctx)=>{const rows=await ctx.database.from('+JSON.stringify(table)+').eq("id","bob-row").select("id");const st=ctx.storage.from('+JSON.stringify(bucket)+');let downloaded=null,signed=false,wrote=false;try{downloaded=(await st.download("claims-proof.txt")).base64}catch{}try{signed=Boolean((await st.createSignedUrl("claims-proof.txt",30)).signedUrl)}catch{}try{await st.upload("claims-proof.txt","must not overwrite");wrote=true}catch{}return {status:200,body:{visible:rows.some(r=>r.id==="bob-row"),downloaded,signed,wrote}};}'
  },controlHeaders,201);
  await jsonRequest('/api/functions/'+claimFunction.id+'/deploy','POST',{},controlHeaders);
  const invokeClaim=(token:string,forged=false)=>request('/functions/v1/'+claimSlug,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',...(forged?{'x-security-claims':'{"e02_reader":true}'}:{})},body:'{}'});
  const checkFunction=async(token:string,allowed:boolean,forged=false)=>{
    const value=await expectStatus(await invokeClaim(token,forged),200,'user Function RPC claims');
    assert.equal(value.visible,allowed);assert.equal(value.signed,allowed);assert.equal(value.wrote,false,'SELECT claim must never grant UPDATE');
    assert.equal(value.downloaded,allowed?Buffer.from('claim protected fixture').toString('base64'):null);
  };
  const checkReader=async(token:string,allowed:boolean,forged=false)=>{
    const headers={'authorization':'Bearer '+token,'content-type':'application/json',...(forged?{'x-security-claims':'{"e02_reader":true}'}:{})};
    const rows=await expectStatus(await request('/rest/v1/'+table+'?select=id&id=eq.bob-row',{headers}),200,'claim scoped REST read');
    assert.equal(rows.some((row:any)=>row.id==='bob-row'),allowed);
    const graph=await expectStatus(await request('/graphql/v1',{method:'POST',headers,body:JSON.stringify({query:'query ClaimRead { '+table+'(where: { id: { eq: "bob-row" } }) { id } }'})}),200,'claim scoped GraphQL read');
    assert.equal(graph.errors,undefined,'GraphQL claim query must execute');
    assert.equal(graph.data[table].some((row:any)=>row.id==='bob-row'),allowed);
    const storage=await request(claimObjectUrl,{headers});
    assert.equal(storage.status,allowed?200:403,'claim scoped private storage read');
    if(allowed)assert.equal(await storage.text(),'claim protected fixture');else await storage.text();
  };
  const realtimeReader=async(token:string)=>{
    const ws=new WebSocket(apiUrl.replace(/^http/,'ws')+'/realtime/v1/websocket');
    try{
      await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
      const ready=waitForSocketMessage(ws,m=>m.type==='connected');
      ws.send(JSON.stringify({type:'connect',token,projectId,environmentId}));
      await ready;
      const subscribed=waitForSocketMessage(ws,m=>m.type==='subscribed'&&m.channel==='e02-claims');
      ws.send(JSON.stringify({type:'subscribe',channel:'e02-claims',schema:'public',table,event:'UPDATE'}));
      await subscribed;
      return ws;
    }catch(error){ws.close();throw error;}
  };
  async function privateSocket(token:string){
    const ws=new WebSocket(apiUrl.replace(/^http/,'ws')+'/realtime/v1/websocket');
    try{
      await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
      const ready=waitForSocketMessage(ws,m=>m.type==='connected'&&m.payload?.connectionId);
      ws.send(JSON.stringify({type:'connect',token,projectId,environmentId}));
      await ready;
      return ws;
    }catch(error){ws.terminate();throw error;}
  }
  const privateRequest=(ws:WebSocket,frame:Record<string,unknown>,expected:string)=>{
    const response=waitForSocketMessage(ws,m=>m.type===expected||m.type==='error');
    ws.send(JSON.stringify(frame));return response;
  };
  async function deniedPrivate(token:string){
    const ws=await privateSocket(token);
    try{
      const join=await privateRequest(ws,{type:'join',channel:privateChannel},'joined');
      assert.equal(join.error?.code,'FORBIDDEN');
      const subscribe=await privateRequest(ws,{type:'subscribe',channel:privateChannel,schema:'public',table,event:'UPDATE'},'subscribed');
      assert.equal(subscribe.error?.code,'FORBIDDEN');
      const broadcast=await privateRequest(ws,{type:'broadcast',channel:privateChannel,event:'proof',payload:{}},'broadcast');
      assert.equal(broadcast.error?.code,'NOT_JOINED');
      const presence=await privateRequest(ws,{type:'presence',channel:privateChannel,event:'sync'},'presence_state');
      assert.equal(presence.error?.code,'NOT_JOINED');
    }finally{ws.terminate();}
  }
  let claimSocket:WebSocket|undefined,privatePeer:WebSocket|undefined;
  try{
    await deniedPrivate(accessA);
    await checkReader(accessA,false,true);
    await checkFunction(accessA,false,true);
    await setReader(true);
    await expectStatus(await request('/rest/v1/'+table+'?select=id',{headers:{authorization:'Bearer '+accessA}}),401,'pre-grant session revoked');
    const granted=await login(userAEmail,password);
    const grantedToken=granted.session.access_token as string;
    await checkReader(grantedToken,true);
    const refreshed=await jsonRequest('/api/auth/refresh','POST',{refresh_token:granted.session.refresh_token},{'content-type':'application/json'});
    await checkReader(refreshed.access_token,true);
    await checkFunction(refreshed.access_token,true);
    claimSocket=await realtimeReader(refreshed.access_token);
    privatePeer=await privateSocket(refreshed.access_token);
    await deniedPrivate(accessB);
    for(const ws of [claimSocket,privatePeer]){
      assert.equal((await privateRequest(ws,{type:'join',channel:privateChannel},'joined')).type,'joined');
      assert.equal((await privateRequest(ws,{type:'join',channel:privateChannel+'-other'},'joined')).error?.code,'FORBIDDEN');
      assert.equal((await privateRequest(ws,{type:'join',channel:'private:service'},'joined')).error?.code,'FORBIDDEN');
    }
    assert.equal((await privateRequest(claimSocket,{type:'subscribe',channel:privateChannel,schema:'public',table,event:'UPDATE'},'subscribed')).type,'subscribed');
    const privateDelivery=waitForSocketMessage(privatePeer,m=>m.type==='broadcast'&&m.channel===privateChannel&&m.event==='private-proof');
    claimSocket.send(JSON.stringify({type:'broadcast',channel:privateChannel,event:'private-proof',payload:{proof:true}}));
    assert.deepEqual((await privateDelivery).payload,{proof:true});
    const tracked=await privateRequest(claimSocket,{type:'presence',channel:privateChannel,event:'track',state:{proof:true}},'presence_state');
    assert.equal(tracked.type,'presence_state');
    assert.ok(tracked.state.some((entry:any)=>entry.metadata?.proof===true));
    const synced=await privateRequest(privatePeer,{type:'presence',channel:privateChannel,event:'sync'},'presence_state');
    assert.ok(synced.state.some((entry:any)=>entry.metadata?.proof===true));
    const claimEvent=waitForSocketMessage(claimSocket,m=>m.type==='event'&&m.table===table&&m.payload?.new?.id==='bob-row'&&m.payload?.new?.message==='private bob claim proof');
    await jsonRequest('/rest/v1/'+table+'/bob-row','PATCH',{message:'private bob claim proof'},serviceHeaders);
    await claimEvent;
    const revokedSocket=new Promise<number>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Realtime credential was not revoked')),20000);
      claimSocket!.once('close',code=>{clearTimeout(timer);resolve(code);});
    });
    const revokedPeer=new Promise<number>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Private channel peer credential was not revoked')),20000);
      privatePeer!.once('close',code=>{clearTimeout(timer);resolve(code);});
    });
    await setReader(false);
    const closed=await Promise.all([revokedSocket,revokedPeer]);
    assert.deepEqual(closed,[1008,1008],'Both active sockets must close after claim removal');
    console.log('E02 Custom Claims: real Realtime row grant and active socket revocation: PASS');
    await expectStatus(await invokeClaim(refreshed.access_token),401,'claim removal revokes Function credential');
    await expectStatus(await request(claimObjectUrl,{headers:{authorization:'Bearer '+refreshed.access_token}}),401,'claim removal revokes storage token');
    await expectStatus(await request('/rest/v1/'+table+'?select=id',{headers:{authorization:'Bearer '+refreshed.access_token}}),401,'claim removal revokes REST token');
    await expectStatus(await request('/graphql/v1',{method:'POST',headers:{authorization:'Bearer '+refreshed.access_token,'content-type':'application/json'},body:JSON.stringify({query:'{ '+table+' { id } }'})}),401,'claim removal revokes GraphQL token');
    const denied=await login(userAEmail,password);
    accessA=denied.session.access_token;
    sdkA=new BrisaBaseClient({url:apiUrl,projectId,environmentId,accessToken:accessA});
    await deniedPrivate(accessA);
    await checkReader(accessA,false,true);
    await checkFunction(accessA,false,true);
    console.log('E02-RT 05-06 exact private channel ACL: grant, other user/name denial, subscribe, broadcast, presence, active revocation and fresh-login denial: PASS');
    console.log('E02-S Custom Claims: user Function database and Storage RPC read/signed grant, forged headers, write denial and revoked token: PASS');
    console.log('E02 Custom Claims: REST, GraphQL and private Storage honor signed grants, refresh, forged header denial and revocation: PASS');
  }finally{
    claimSocket?.close();privatePeer?.close();
    await expectStatus(await request('/api/functions/'+claimFunction.id,{method:'DELETE',headers:controlHeaders}),204,'remove claims Function fixture');
    await jsonRequest('/rest/v1/'+table+'/bob-row','PATCH',{message:'private bob row'},serviceHeaders);
    await setReader(false);
    await expectStatus(await request('/api/security/policies/'+claimPolicy.id,{method:'DELETE',headers:controlHeaders}),204,'remove claims table fixture');
    await expectStatus(await request('/api/security/policies/'+claimStoragePolicy.id,{method:'DELETE',headers:controlHeaders}),204,'remove claims storage fixture');
    await expectStatus(await request(claimObjectUrl+'?soft=false',{method:'DELETE',headers:serviceHeaders}),200,'remove claims object fixture');
  }
  // Cleanup's authorization update also revokes the final session.
  accessA=(await login(userAEmail,password)).session.access_token;
  sdkA=new BrisaBaseClient({url:apiUrl,projectId,environmentId,accessToken:accessA});

  // Observability request IDs are returned by the public gateway. Detailed
  // metrics/traces are intentionally not declared persistent by this test.
  const observed = await request(`/rest/v1/${table}?select=id&limit=1`, { headers: { ...serviceHeaders, 'x-request-id': `req_${runId}` } });
  await expectStatus(observed, 200, 'observability request');
  assert.equal(observed.headers.get('x-request-id'), `req_${runId}`);
  const consoleSummary=await expectStatus(await request('/api/observability/console-summary?range=24h',{headers:controlHeaders}),200,'console real summary');
  assert.ok(Number.isInteger(consoleSummary.registeredUsers)&&consoleSummary.sampleCount<=10000&&Array.isArray(consoleSummary.health));
  const consoleAudit=await expectStatus(await request('/api/observability/audit?limit=1',{headers:controlHeaders}),200,'console scoped audit');
  assert.ok(consoleAudit.items.length<=1&&typeof consoleAudit.hasMore==='boolean');
  for(const row of consoleAudit.items)assert.ok(!('metadata' in row)&&!('ip_address' in row)&&!('user_agent' in row));
  await expectStatus(await request('/api/observability/audit?limit=51',{headers:controlHeaders}),400,'console audit limit');
  await expectStatus(await request('/api/observability/audit',{headers:{...controlHeaders,'x-environment-id':'nonexistent-console-environment'}}),403,'console audit rejects mismatched environment');
  const deniedConsole=await request('/api/observability/console-summary',{headers:serviceHeaders});
  assert.ok([401,403].includes(deniedConsole.status),'Data-plane credentials cannot access administrative console');

  // Console project quotas are persisted and enforced independently of the organization plan.
  const quotaPath='/api/observability/project-quotas';
  const priorQuotas=await expectStatus(await request(quotaPath,{headers:controlHeaders}),200,'project quotas');
  try{
    const savedQuota=await jsonRequest(quotaPath,'PUT',{...priorQuotas.limits,apiRequests:0},controlHeaders);
    assert.equal(savedQuota.limits.apiRequests,0,'Project quota update and audit transaction committed');
    const quotaAudit=await expectStatus(await request('/api/observability/audit?action=project.quota.updated&limit=1',{headers:controlHeaders}),200,'quota audit persisted');
    assert.equal(quotaAudit.items[0]?.resource_id,projectId);
    await expectStatus(await request(`/rest/v1/${table}?select=id&limit=1`,{headers:serviceHeaders}),429,'project REST quota denies traffic');
    const usageBefore=await expectStatus(await request(quotaPath,{headers:controlHeaders}),200,'quota usage before concurrent requests');
    await jsonRequest(quotaPath,'PUT',{...priorQuotas.limits,apiRequests:usageBefore.usage.apiRequests+2},controlHeaders);
    const concurrent=await Promise.all(Array.from({length:4},()=>request(`/rest/v1/${table}?select=id&limit=1`,{headers:{...serviceHeaders,'x-request-id':'quota-concurrent-'+runId}})));
    assert.equal(concurrent.filter(r=>r.status===200).length,2,'Two available REST requests under concurrency');
    assert.equal(concurrent.filter(r=>r.status===429).length,2,'No over-admission under concurrency');
    const afterConcurrent=await expectStatus(await request(quotaPath,{headers:controlHeaders}),200,'quota usage after concurrent requests');
    assert.equal(afterConcurrent.usage.apiRequests,usageBefore.usage.apiRequests+2,'Repeated client request IDs must not bypass quota');
    await jsonRequest(quotaPath,'PUT',{...priorQuotas.limits,apiRequests:null,storageBytes:0},controlHeaders);
    const denied=await request(`/storage/v1/object/${bucket}/quota-proof.txt`,{method:'POST',headers:{...serviceHeaders,'content-type':'text/plain'},body:'quota proof'});
    const storageDenial=await expectStatus(denied,429,'Project storage quota must deny upload');
    assert.equal(storageDenial.error?.code,'PLAN_LIMIT_EXCEEDED');
    const beforeStorage=await expectStatus(await request(quotaPath,{headers:controlHeaders}),200,'storage quota before concurrent writes');
    const content='e02-quota-proof';
    const bytes=Buffer.byteLength(content);
    await jsonRequest(quotaPath,'PUT',{...priorQuotas.limits,apiRequests:null,storageBytes:beforeStorage.usage.storageBytes+2*bytes},controlHeaders);
    const uploads=await Promise.all(Array.from({length:4},(_,index)=>request(`/storage/v1/object/${bucket}/quota-e02-${index}.txt`,{method:'POST',headers:{...serviceHeaders,'content-type':'text/plain'},body:content})));
    assert.equal(uploads.filter(r=>r.status===201).length,2,'only two concurrent storage writes fit quota');
    assert.equal(uploads.filter(r=>r.status===429).length,2,'remaining writes must be rejected');
    const afterStorage=await expectStatus(await request(quotaPath,{headers:controlHeaders}),200,'storage quota after concurrent writes');
    assert.equal(afterStorage.usage.storageBytes,beforeStorage.usage.storageBytes+2*bytes,'quota must account exactly for admitted bytes');
    for(let index=0;index<uploads.length;index++){
      await body(uploads[index]);
      const result=await request(`/storage/v1/object/${bucket}/quota-e02-${index}.txt`,{headers:serviceHeaders});
      if(uploads[index].status===201){assert.equal(result.status,200);assert.equal(await result.text(),content);}
      else await expectStatus(result,404,'denied upload must not create object');
    }
    console.log('Project storage quota: four concurrent writes, two admitted, two denied, exact byte accounting: PASS');
    await jsonRequest(quotaPath,'PUT',{...priorQuotas.limits,apiRequests:-1},controlHeaders,400);
  }finally{await jsonRequest(quotaPath,'PUT',priorQuotas.limits,controlHeaders);}
  console.log('Cloud console: persisted quota audit, concurrent REST admission and Storage quota denial PASS');
  const rule=await jsonRequest('/api/observability/alerts','POST',{name:'Console notification '+runId,metric:'api.requests',operator:'>',threshold:0,severity:'warning',channels:['webhook'],enabled:true},controlHeaders,201);
  try{
    // A real authorized request publishes the metric; poll the durable event, not a mock buffer.
    await expectStatus(await request(`/rest/v1/${table}?select=id&limit=1`,{headers:serviceHeaders}),200,'request triggers console notification');
    let inbox:any,selected:any;
    for(let attempt=0;attempt<30;attempt++){
      inbox=await expectStatus(await request('/api/observability/notifications',{headers:controlHeaders}),200,'persistent scoped inbox');
      selected=inbox.events.find((e:any)=>e.ruleName===rule.name);
      if(selected)break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(selected,'Real alert event must persist in inbox');
    assert.equal(selected.read,false);
    assert.equal(inbox.unread,inbox.events.filter((e:any)=>!e.read).length);
    await jsonRequest('/api/observability/notifications/read','POST',{ids:[]},controlHeaders,400);
    await jsonRequest('/api/observability/notifications/read','POST',{ids:['alr_'+'f'.repeat(20)]},controlHeaders,204);
    // The earlier worker fixture already creates staging in CI. Slugs are
    // unique per project and derived from type, so reuse an authorized scope.
    const environments=await expectStatus(await request('/api/projects/'+projectId+'/environments',{headers:controlHeaders}),200,'list notification isolation environments');
    const foreign=environments.find((e:any)=>e.id!==environmentId&&e.type==='staging')??environments.find((e:any)=>e.id!==environmentId)??await jsonRequest('/api/projects/'+projectId+'/environments','POST',{name:'Notification isolation '+runId,type:'staging'},controlHeaders,201);
    assert.notEqual(foreign.id,environmentId,'Notification isolation requires a different environment');
    const foreignHeaders={...controlHeaders,'x-environment-id':foreign.id};
    const foreignInbox=await expectStatus(await request('/api/observability/notifications',{headers:foreignHeaders}),200,'foreign environment inbox');
    assert.ok(!foreignInbox.events.some((e:any)=>e.id===selected.id),'Foreign environment must not see this notification');
    await jsonRequest('/api/observability/notifications/read','POST',{ids:[selected.id]},foreignHeaders,204);
    const stillUnread=await expectStatus(await request('/api/observability/notifications',{headers:controlHeaders}),200,'foreign environment cannot acknowledge');
    assert.equal(stillUnread.events.find((e:any)=>e.id===selected.id)?.read,false);
    // Independent authenticated viewer: signup before granting membership,
    // so no passwordless invitation or owner bootstrap is involved.
    const viewerEmail='console-'+runId+'@brisabase.local';
    const viewerPassword=crypto.randomUUID()+crypto.randomUUID();
    const signup=await jsonRequest('/api/admin/auth/signup','POST',{email:viewerEmail,password:viewerPassword,name:'Console E2E Viewer'},{'content-type':'application/json'},201);
    assert.ok(signup.user?.id&&signup.user.id!==adminLogin.user.id);
    const viewerLogin=await jsonRequest('/api/admin/auth/login','POST',{email:viewerEmail,password:viewerPassword},{'content-type':'application/json'});
    const viewerHeaders={...controlHeaders,authorization:'Bearer '+viewerLogin.access_token};
    await expectStatus(await request('/api/observability/notifications',{headers:viewerHeaders}),403,'nonmember inbox denied');
    const membership=await jsonRequest('/api/organizations/'+controlHeaders['x-organization-id']+'/members','POST',{email:viewerEmail,role:'viewer'},controlHeaders,201);
    try{
      const viewerInbox=await expectStatus(await request('/api/observability/notifications',{headers:viewerHeaders}),200,'viewer inbox before acknowledgement');
      assert.equal(viewerInbox.events.find((e:any)=>e.id===selected.id)?.read,false,'Independent reader initially unread');
      await jsonRequest(quotaPath,'PUT',priorQuotas.limits,viewerHeaders,403);
      await jsonRequest('/api/observability/notifications/read','POST',{ids:[selected.id]},controlHeaders,204);
      await jsonRequest('/api/observability/notifications/read','POST',{ids:[selected.id]},controlHeaders,204);
      const readBack=await expectStatus(await request('/api/observability/notifications',{headers:controlHeaders}),200,'owner acknowledgement persists and is idempotent');
      assert.equal(readBack.events.find((e:any)=>e.id===selected.id)?.read,true);
      const independent=await expectStatus(await request('/api/observability/notifications',{headers:viewerHeaders}),200,'viewer remains independent');
      assert.equal(independent.events.find((e:any)=>e.id===selected.id)?.read,false,'Owner read must not acknowledge on behalf of viewer');
      await jsonRequest('/api/observability/notifications/read','POST',{ids:[selected.id]},viewerHeaders,204);
      const viewerRead=await expectStatus(await request('/api/observability/notifications',{headers:viewerHeaders}),200,'viewer acknowledgement persists');
      assert.equal(viewerRead.events.find((e:any)=>e.id===selected.id)?.read,true);
    }finally{
      await expectStatus(await request('/api/organization-members/'+membership.id,{method:'DELETE',headers:controlHeaders}),204,'remove viewer membership');
    }
    await expectStatus(await request('/api/observability/notifications',{headers:viewerHeaders}),403,'revoked member inbox denied');
    console.log('Cloud console: real scoped notifications, independent readers, membership revocation and idempotent acknowledgement PASS');
  }finally{await expectStatus(await request('/api/observability/alerts/'+rule.id,{method:'DELETE',headers:controlHeaders}),204,'remove test alert rule');}
  // Logout revokes the backing PostgreSQL session and closes the access path.
  await expectStatus(await request('/api/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${accessA}` } }), 200, 'logout');
  await expectStatus(await request('/api/auth/user', { headers: { authorization: `Bearer ${accessA}` } }), 401, 'revoked session must reject get user');

  console.log('Docker integration passed: real PostgreSQL, Redis, MinIO, Mailpit, Auth, Database, REST, RLS, WebSocket Realtime, Storage and request IDs.');
}

run().catch((error) => {
  console.error('Docker integration failed:', error);
  process.exitCode = 1;
});
