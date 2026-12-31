const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const base = 'http://127.0.0.1:3000';
const phase = process.argv[2];
assert.equal(process.env.BRISABASE_EXTERNAL_PROVIDER_PROFILE,'independent');
assert.equal(process.env.BRISABASE_RUNTIME_MODE,'integration');
assert.equal(process.env.E01_DISPOSABLE_RECOVERY_TEST,'true');
assert.ok(['before','after'].includes(phase));
// Only a fixed-format backup ID, digest and byte count cross the restart.
// No file is created or read by the HTTP test.
function validateId(id){
  assert.equal(typeof id,'string');
  assert.match(id,/^bak_[a-f0-9]{20}$/);
  return id;
}
function validateProof(value){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(),['id','sha256','size']);
  validateId(value.id);
  assert.equal(typeof value.sha256,'string');
  assert.match(value.sha256,/^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(value.size)&&value.size>0);
  return value;
}
const prior=phase==='after'?validateProof(JSON.parse(process.argv[3])):null;
let headers = {'content-type':'application/json'};
async function req(path,status,method='GET',body){
  const res=await fetch(base+path,{method,headers,signal:AbortSignal.timeout(120000),...(body===undefined?{}:{body:JSON.stringify(body)})});
  const raw=await res.text();let value;try{value=JSON.parse(raw)}catch{value=raw}
  assert.equal(res.status,status,method+' '+path+' HTTP '+res.status+' '+JSON.stringify(value).slice(0,500));return value;
}
async function hashArtifact(id){
  const r=await fetch(base+'/api/backups/'+encodeURIComponent(id)+'/export',{headers,signal:AbortSignal.timeout(120000)});
  assert.equal(r.status,200);
  const digest=crypto.createHash('sha256');let size=0;
  for await(const chunk of r.body){digest.update(chunk);size+=chunk.length;}
  assert.ok(size>0);return {sha256:digest.digest('hex'),size};
}
(async()=>{
  const auth=await req('/api/admin/auth/login',200,'POST',{email:'owner@brisabase.local',password:'SuperSecretSmokePassword123!'});
  headers={...headers,authorization:'Bearer '+auth.access_token,'x-organization-id':'org_local_1','x-project-id':'proj_local_1','x-environment-id':'env_proj_local_1_development'};
  const status=await req('/api/backups/recovery/status',200);
  assert.equal(status.backupEnabled,true);assert.equal(status.restoreCertificationConfigured,true);assert.equal(status.restoreCertified,false,'No restore fixture may exist before negative proof');
  if(phase==='before'){
    const backup=await req('/api/backups',201,'POST',{type:'full',components:['database']});
    validateId(backup.id);
    assert.equal(backup.encryption,'aes-256-gcm');
    assert.equal((await req('/api/backups/'+backup.id+'/verify',200)).valid,true);
    const blocked=await req('/api/backups/'+backup.id+'/restore',503,'POST',{confirm:true});
    assert.equal(blocked.error.code,'BACKUP_RESTORE_NOT_CERTIFIED');
    const proof=validateProof({id:backup.id,...await hashArtifact(backup.id)});
    console.error('Encrypted backup verified; restore denied without matching evidence.');
    console.log(JSON.stringify(proof));
  }else{
    assert.ok((await req('/api/backups',200)).some(item=>item.id===prior.id));
    assert.equal((await req('/api/backups/'+prior.id+'/verify',200)).valid,true);
    assert.deepEqual(await hashArtifact(prior.id),{sha256:prior.sha256,size:prior.size});
    console.log('Backup catalog and encrypted artifact survived API restart; byte length and SHA-256 unchanged:',prior.size,prior.sha256);
  }
})().catch(error=>{console.error(error.message);process.exitCode=1});
