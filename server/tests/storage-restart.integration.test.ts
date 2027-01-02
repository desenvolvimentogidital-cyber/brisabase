import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readRestartFixture,writeRestartFixture} from './restartFixture';
import {createClient,BrisaBaseError} from '../../developer/sdk/client';

async function main(){
  const base=String(process.env.BRISABASE_API_URL||'');
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const fixture=await readRestartFixture(process.env.BRISABASE_STORAGE_RESTART_FIXTURE!);
  const sdk=createClient({url:base,projectId:fixture.projectId,environmentId:fixture.environmentId,apiKey:fixture.apiKey});
  const stage=process.env.BRISABASE_STORAGE_SCHEDULER_STAGE;
  if(stage==='prepare'){
    // Only disposable data, following the bucket's existing literal-prefix
    // policy. Keep both matching and nonmatching aged controls.
    await sdk.storage.upload(fixture.bucket,'old_%/scheduled-expire.txt','scheduled expiration','text/plain');
    await sdk.storage.upload(fixture.bucket,'old_X/scheduled-keep.txt','scheduled preservation','text/plain');
    const matching=await sdk.storage.initiateMultipart(fixture.bucket,'old_%/scheduled-pending');
    const nonmatching=await sdk.storage.initiateMultipart(fixture.bucket,'old_X/scheduled-pending');
    await sdk.storage.uploadPart(matching.id,1,Buffer.from('expired staging'));
    await sdk.storage.uploadPart(nonmatching.id,1,Buffer.from('preserved staging'));
    await writeRestartFixture(process.env.BRISABASE_STORAGE_RESTART_FIXTURE!,{...fixture,oldSession:matching.id,otherSession:nonmatching.id});
    console.log('Storage scheduler disposable fixtures prepared.');
    return;
  }
  if(stage==='verify'){
    let expired=false;
    for(let attempt=0;attempt<15;attempt++){
      const status=await sdk.storage.multipartStatus(fixture.oldSession);
      const object=await fetch(base+'/storage/v1/object/'+encodeURIComponent(fixture.bucket)+'/old_%25/scheduled-expire.txt',{headers:{apikey:fixture.apiKey}});
      await object.text();
      assert.ok([200,404].includes(object.status),'Unexpected scheduler read status: '+object.status);
      if(status.status==='aborted'&&object.status===404){expired=true;break;}
      await new Promise(resolve=>setTimeout(resolve,5000));
    }
    assert.ok(expired,'The real runtime scheduler did not apply the aged policy.');
    assert.equal((await sdk.storage.multipartStatus(fixture.otherSession)).status,'pending');
    assert.equal(await (await sdk.storage.download(fixture.bucket,'old_X/scheduled-keep.txt')).text(),'scheduled preservation');
    assert.equal(await (await sdk.storage.download(fixture.bucket,'old_X/keep.txt')).text(),'keep');
    await sdk.storage.abortMultipart(fixture.otherSession);
    console.log('E02-ST-C real lifecycle scheduler: automatic expiration, multipart abort, literal prefix and aged nonmatching data preserved across runtime recreation: PASS');
    return;
  }
  assert.equal(stage,undefined,'Invalid scheduler qualification stage.');
  const status=await sdk.storage.multipartStatus(fixture.uploadId);
  assert.deepEqual(status.parts.map(p=>p.partNumber),[1,2]);assert.equal(status.uploadedBytes,56*1024*1024);
  const chunk=Buffer.alloc(28*1024*1024,71);
  const checksum=createHash('sha256').update(chunk).digest('hex');
  await sdk.storage.uploadPart(fixture.uploadId,2,chunk,checksum);
  await Promise.all([sdk.storage.uploadPart(fixture.uploadId,3,chunk,checksum),sdk.storage.uploadPart(fixture.uploadId,4,chunk,checksum)]);
  const whole=createHash('sha256');for(let i=0;i<4;i++)whole.update(chunk);const expected=whole.digest('hex');
  const completed=await sdk.storage.completeMultipart(fixture.uploadId,expected);
  assert.equal(completed.size,112*1024*1024);assert.equal(completed.checksum,expected);
  const response=await fetch(base+'/storage/v1/object/'+encodeURIComponent(fixture.bucket)+'/restart.bin',{headers:{apikey:fixture.apiKey}});
  assert.equal(response.status,200);const hash=createHash('sha256');let count=0;
  for await(const bytes of response.body as any){hash.update(bytes);count+=bytes.length;}
  assert.equal(count,112*1024*1024);assert.equal(hash.digest('hex'),expected);
  // The final object plus staged parts would exceed the 256 MiB physical cap.
  const pressure=await sdk.storage.initiateMultipart(fixture.bucket,'pressure.bin');
  for(let n=1;n<=4;n++)await sdk.storage.uploadPart(pressure.id,n,chunk,checksum);
  await assert.rejects(()=>sdk.storage.completeMultipart(pressure.id,expected),(e:any)=>e instanceof BrisaBaseError&&e.status===429);
  assert.equal((await sdk.storage.multipartStatus(pressure.id)).status,'pending');
  await sdk.storage.abortMultipart(pressure.id);
  const login=await fetch(base+'/api/admin/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin.a@homologation.invalid',password:'ProductionContractPassword-2026!'})});
  assert.equal(login.status,200);const auth=await login.json();
  const headers={authorization:'Bearer '+auth.access_token,'x-organization-id':fixture.organizationId,'x-project-id':fixture.projectId,'x-environment-id':fixture.environmentId};
  const lifecycle=await fetch(base+'/api/storage/buckets/'+fixture.bucket+'/lifecycle/run',{method:'POST',headers});assert.equal(lifecycle.status,200);
  const outcome=await lifecycle.json();assert.equal(outcome.expiredObjects,1);assert.equal(outcome.abortedMultipart,1);
  assert.equal((await sdk.storage.multipartStatus(fixture.oldSession)).status,'aborted');
  assert.equal((await sdk.storage.multipartStatus(fixture.otherSession)).status,'pending');
  await sdk.storage.abortMultipart(fixture.otherSession);
  const cleanup=await fetch(base+'/api/storage/reconcile',{method:'POST',headers});assert.equal(cleanup.status,200);
  assert.ok((await cleanup.json()).deleted>=1);
  assert.equal(await (await sdk.storage.download(fixture.bucket,'orphan.txt')).text(),'new');
  assert.equal(await (await sdk.storage.download(fixture.bucket,'old_X/keep.txt')).text(),'keep');
  await assert.rejects(()=>sdk.storage.download(fixture.bucket,'old_%/expire.txt'),(e:any)=>e.status===404);
  console.log('SDK resumed 112 MiB after runtime recreation; SHA-256, physical cap, lifecycle literal prefix, orphan cleanup and preservation: PASS');
  const prefix='/hosting/v1/'+[fixture.projectId,fixture.environmentId,fixture.hostingSlug].map(encodeURIComponent).join('/')+'/';
  const activePath=prefix+'index.html';
  const current=await fetch(base+activePath);
  assert.equal(current.status,200);assert.match(await current.text(),/<title>Contract<\/title>/);
  const old=await fetch(base+prefix+'_deploy/'+encodeURIComponent(fixture.hostingPrunedId)+'/index.html');
  assert.equal(old.status,404);
  const activate=async(id:string)=>{
    const response=await fetch(base+'/api/hosting/sites/'+encodeURIComponent(fixture.hostingSiteId)+'/deployments/'+encodeURIComponent(id)+'/activate',{method:'POST',headers});
    assert.equal(response.status,200);await response.json();
  };
  await activate(fixture.hostingRollbackId);
  const rollback=await fetch(base+activePath);
  assert.equal(rollback.status,200);assert.match(await rollback.text(),/Second version/);
  await activate(fixture.hostingActiveId);
  const restored=await fetch(base+activePath);
  assert.equal(restored.status,200);assert.match(await restored.text(),/<title>Contract<\/title>/);
  const releases=await fetch(base+'/api/hosting/sites/'+encodeURIComponent(fixture.hostingSiteId)+'/deployments',{headers});
  assert.equal(releases.status,200);
  const versions=await releases.json();
  assert.equal(versions.filter((item:any)=>item.status==='active').length,1);
  assert.equal(versions.find((item:any)=>item.id===fixture.hostingPrunedId).status,'pruned');
  console.log('Hosting active content, rollback and pruned tombstone persisted after runtime recreation and storage reconciliation: PASS');
}
main().catch(e=>{console.error('Storage restart qualification failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
