// Destructive operations are restricted to the disposable release-gate project.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, createWriteStream, mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { S3StorageAdapter } from '../server/storage/s3StorageAdapter';
import { assertBackupSize, MAX_BACKUP_ARTIFACT_BYTES } from '../server/backup/backupLimits';
import { encryptBackup, decryptAndVerify } from '../server/backup/encryption';
import { persistVerifiedReplica } from '../server/backup/backupReplica';
import type { BackupArtifact, BackupRecord } from '../server/backup/types';

const project = 'brisabase-release-production';
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.BRISABASE_DISPOSABLE_CATALOG_TEST, 'true');
const prefix = 'bb-catalog-' + randomUUID();
const targetPg = prefix + '-pg', targetS3 = prefix + '-s3';
const targetVolumes = [prefix + '-pg-data', prefix + '-s3-data', prefix + '-s3-logs'];
const targetUser = 'fixture_recovery';
const secret = randomBytes(32).toString('hex');
const created: string[] = [];
const volumes: string[] = [];
const digest = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const max = 64 * 1024 * 1024;
const objectLimit = 128 * 1024 * 1024; // 112 MiB resume fixture, not a platform capacity promise.
const totalLimit = 256 * 1024 * 1024;
const scratch = mkdtempSync(join(tmpdir(), 'bb-catalog-copy-'));
function measurement(limit: number) {
  let size=0; const hash=createHash('sha256');
  const add=(chunk:Buffer)=>{size+=chunk.length;assertBackupSize(size,limit);hash.update(chunk);};
  return { add, result:()=>({size,sha256:hash.digest('hex')}) };
}
async function verifyStream(stream:Readable, limit:number) {
  const meter=measurement(limit);
  try { for await (const chunk of stream) meter.add(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)); return meter.result(); }
  finally { stream.destroy(); }
}
async function stageObject(stream:Readable, file:string, limit:number) {
  const meter=measurement(limit);
  const tap=new Transform({transform(chunk:Buffer,_encoding,done){try{meter.add(chunk);done(null,chunk);}catch(error){done(error as Error);}}});
  await pipeline(stream,tap,createWriteStream(file,{flags:'wx',mode:0o600}));
  return meter.result();
}
let stage = 'discovery';
function docker(args: string[], input?: Buffer | string, limit = max): Buffer {
  return execFileSync('docker', args, {input, timeout: 180000, maxBuffer: limit, stdio:['pipe','pipe','pipe']});
}
function inspect(name: string): any { return JSON.parse(docker(['inspect',name]).toString())[0]; }
function service(id: string, name: string): any {
  assert.match(id,/^[a-f0-9]{12,64}$/);
  const x = inspect(id);
  assert.equal(x.Config.Labels['com.docker.compose.project'],project);
  assert.equal(x.Config.Labels['com.docker.compose.service'],name);
  assert.equal(x.State.Running,true);
  assert.ok(!x.HostConfig.Privileged);
  assert.ok(!x.Mounts.some((m:any)=>String(m.Source).includes('docker.sock') || String(m.Destination).includes('docker.sock')));
  return x;
}
function env(x: any, name: string): string {
  const entry = (x.Config.Env as string[]).find(s=>s.startsWith(name+'='));
  assert.ok(entry, 'Missing fixture configuration: '+name);
  return entry.slice(name.length+1);
}
function ip(x:any, network:string):string {
  const value=x.NetworkSettings.Networks[project+'_'+network]?.IPAddress;
  assert.match(value,/^\d{1,3}(?:\.\d{1,3}){3}$/);
  return value;
}
function sql(id:string, user:string, database:string, query:string): any {
  return JSON.parse(docker(['exec',id,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U',user,'-d',database,'-c',query]).toString());
}
async function ready(fn:()=>boolean) { for(let i=0;i<60;i++){try{if(fn())return;}catch{}await delay(1000);}throw new Error('Fixture readiness failed'); }
function volume(name:string){docker(['volume','create',name]);volumes.push(name);}
async function main(){
  const app=service(process.argv[2],'brisabase'), pg=service(process.argv[3],'postgres'), s3=service(process.argv[4],'minio'), redis=service(process.argv[5],'redis'), executor=service(process.argv[6],'functions-executor');
  stage='network-perimeter';
  const edge=project+'_public-edge';
  assert.deepEqual(Object.keys(app.NetworkSettings.Networks).sort(),[project+'_backend',project+'_functions-plane',edge].sort());
  for(const x of [pg,s3,redis,executor]){
    assert.equal(Object.keys(x.HostConfig.PortBindings||{}).length,0);
    assert.ok(!x.NetworkSettings.Networks[edge]);
  }
  for(const binds of Object.values(app.HostConfig.PortBindings||{}) as any[])for(const bind of binds)assert.equal(bind.HostIp,'127.0.0.1');
  assert.equal(inspect(project+'_functions-plane').Internal,true);
  const destinations=[['postgres',5432,ip(pg,'backend')],['redis',6379,ip(redis,'backend')],['minio',9000,ip(s3,'backend')],['functions-executor',3100,ip(executor,'functions-plane')]] as const;
  const probe="const net=require('node:net');const assert=require('node:assert/strict');const [mode,raw]=process.argv.slice(1);function connect(host,port){return new Promise(resolve=>{const s=net.connect({host,port});const done=ok=>{s.destroy();resolve(ok)};s.setTimeout(1800,()=>done(false));s.once('error',()=>done(false));s.once('connect',()=>done(true))})}(async()=>{const rows=JSON.parse(raw);if(mode==='edge')assert.equal(await connect('brisabase',3000),true);for(const [name,port,ip] of rows){const expected=mode==='app';assert.equal(await connect(name,port),expected,name+' DNS');assert.equal(await connect(ip,port),expected,name+' IP')} })().catch(()=>process.exit(1))";
  docker(['exec',app.Id,'node','-e',probe,'app',JSON.stringify(destinations)]);
  docker(['run','--rm','--network',edge,'--entrypoint','node',app.Image,'-e',probe,'edge',JSON.stringify(destinations)]);
  console.log('Production Compose perimeter: API reaches services; public-edge DNS and direct IP denied; no stateful host ports or Docker socket PASS');

  stage='freeze-source';
  docker(['stop','--time','60',app.Id]);
  assert.equal(inspect(app.Id).State.Running,false);
  const db=env(pg,'POSTGRES_DB'), user=env(pg,'POSTGRES_USER');
  const storageBucket=env(app,'S3_BUCKET'), backupBucket=env(app,'BACKUP_STORAGE_BUCKET');
  const src=(bucket:string)=>new S3StorageAdapter({endpoint:'http://'+ip(s3,'backend')+':9000',region:'us-east-1',bucket,accessKey:env(app,'S3_ACCESS_KEY'),secretKey:env(app,'S3_SECRET_KEY')});
  // Use the actual application catalog and its real Hosting manifests.
  const catalogQuery=`SELECT json_build_object(
   'sites',(SELECT coalesce(json_agg(s ORDER BY id),'[]') FROM hosting_sites s),
   'deployments',(SELECT coalesce(json_agg(d ORDER BY id),'[]') FROM hosting_deployments d),
   'domains',(SELECT coalesce(json_agg(d ORDER BY id),'[]') FROM hosting_domains d),
   'backups',(SELECT coalesce(json_agg(b ORDER BY id),'[]') FROM backup_records b),
   'objects',(SELECT coalesce(json_agg(o ORDER BY id),'[]') FROM storage_objects o),
   'versions',(SELECT coalesce(json_agg(v ORDER BY id),'[]') FROM storage_object_versions v),
   'buckets',(SELECT coalesce(json_agg(b ORDER BY id),'[]') FROM storage_buckets b))`;
  const catalog=sql(pg.Id,user,db,catalogQuery);
  assert.ok(catalog.sites.length>0 && catalog.deployments.length>0 && catalog.backups.length>0);
  const roles=docker(['exec',pg.Id,'pg_dumpall','--roles-only','--no-role-passwords','-l',db,'-U',user],undefined,1024*1024);
  const dump=docker(['exec',pg.Id,'pg_dump','-U',user,'-d',db,'-Fc'],undefined,32*1024*1024);

  stage='prepare-clean-target';
  for(const name of targetVolumes)volume(name);
  created.push(targetPg);
  docker(['run','-d','--name',targetPg,'--network','none','-v',targetVolumes[0]+':/var/lib/postgresql/data','-e','POSTGRES_DB='+db,'-e','POSTGRES_USER='+targetUser,'-e','POSTGRES_PASSWORD='+secret,pg.Image]);
  await ready(()=>{docker(['exec',targetPg,'pg_isready','-h','127.0.0.1','-U',targetUser,'-d',db]);return true;});
  assert.equal(sql(targetPg,targetUser,db,"SELECT to_json(to_regclass('public.hosting_sites') IS NULL)"),true);
  docker(['run','--rm','--user','0','--entrypoint','/bin/sh','-v',targetVolumes[1]+':/data','-v',targetVolumes[2]+':/logs',s3.Image,'-ec','chown -R 10001:10001 /data /logs']);
  created.push(targetS3);
  docker(['run','-d','--name',targetS3,'-p','127.0.0.1::9000','--security-opt','no-new-privileges:true','-v',targetVolumes[1]+':/data','-v',targetVolumes[2]+':/logs','-e','RUSTFS_VOLUMES=/data','-e','RUSTFS_ADDRESS=0.0.0.0:9000','-e','RUSTFS_CONSOLE_ENABLE=false','-e','RUSTFS_OBS_LOG_DIRECTORY=/logs','-e','RUSTFS_ACCESS_KEY='+targetUser,'-e','RUSTFS_SECRET_KEY='+secret,s3.Image]);
  const address=docker(['port',targetS3,'9000/tcp']).toString().trim();
  assert.match(address,/^127\.0\.0\.1:\d+$/);
  await ready(()=>{docker(['exec',targetS3,'curl','-fsS','http://127.0.0.1:9000/health/ready']);return true;});
  docker(['exec',targetS3,'rc','alias','set','ci','http://127.0.0.1:9000',targetUser,secret]);
  const custodyBucket='catalog-recovery-fixture';
  for(const bucket of new Set([storageBucket,backupBucket,custodyBucket]))docker(['exec',targetS3,'rc','mb','ci/'+bucket]);
  // Dedicated fixture identity, with explicit policy and no delete permission.
  const copyUser='fixture-copy', copySecret=randomBytes(32).toString('hex');
  const buckets=[...new Set([storageBucket,backupBucket,custodyBucket])];
  const policy=JSON.stringify({Version:'2012-10-17',Statement:[
    {Effect:'Allow',Action:['s3:GetBucketLocation','s3:ListBucket'],Resource:buckets.map(b=>'arn:aws:s3:::'+b)},
    {Effect:'Allow',Action:['s3:GetObject','s3:PutObject'],Resource:buckets.map(b=>'arn:aws:s3:::'+b+'/*')}
  ]});
  docker(['exec','-i',targetS3,'sh','-c','umask 077; cat >/tmp/catalog-policy.json'],policy);
  docker(['exec',targetS3,'rc','admin','policy','create','ci','catalog-copy','/tmp/catalog-policy.json']);
  docker(['exec',targetS3,'rc','admin','user','add','ci',copyUser,copySecret]);
  docker(['exec',targetS3,'rc','admin','policy','attach','ci','catalog-copy','--user',copyUser]);
  const dst=(bucket:string)=>new S3StorageAdapter({endpoint:'http://'+address,region:'us-east-1',bucket,accessKey:copyUser,secretKey:copySecret});
  stage='verify-empty-target';
  for(const bucket of buckets)for await(const _ of dst(bucket).inventory(''))assert.fail('Recovery destination is not empty');

  stage='copy-cataloged-objects';
  const objects=new Map<string,{bucket:string;key:string;size?:number;checksum?:string}>();
  for(const row of [...catalog.objects,...catalog.versions]){
    const item={bucket:storageBucket,key:String(row.storage_key),size:Number(row.size),checksum:String(row.checksum)};
    assert.match(item.checksum,/^[a-f0-9]{64}$/);
    objects.set(item.bucket+'/'+item.key,item);
  }
  for(const row of catalog.backups) {
    if(!row.storage_key)continue;
    const item={bucket:backupBucket,key:String(row.storage_key)};
    objects.set(item.bucket+'/'+item.key,item);
  }
  const captured:Array<{bucket:string;key:string;size:number;sha256:string}>=[];
  let total=0;
  for(const item of objects.values()){
    stage='source-read-'+captured.length+(item.bucket===backupBucket?'-backup':'-storage');
    const stream=await src(item.bucket).getObjectStream(item.key);assert.ok(stream,'Catalog references missing object');
    stage='source-stream-'+captured.length;
    const limit=Math.min(item.bucket===backupBucket?MAX_BACKUP_ARTIFACT_BYTES:objectLimit,totalLimit-total,item.size??objectLimit);
    const file=join(scratch,'object-'+captured.length);
    const {size,sha256}=await stageObject(stream,file,limit);
    if(item.size!==undefined)assert.equal(size,item.size);
    if(item.checksum!==undefined)assert.equal(sha256,item.checksum);
    total+=size;assertBackupSize(total,totalLimit);
    stage='target-write-'+captured.length;
    const upload=createReadStream(file);
    try { await dst(item.bucket).putObjectStream(item.key,upload,'application/octet-stream',size,sha256); }
    finally { upload.destroy(); }
    stage='target-readback-'+captured.length;
    const copied=await dst(item.bucket).getObjectStream(item.key);assert.ok(copied);
    assert.deepEqual(await verifyStream(copied,size),{size,sha256});
    unlinkSync(file);
    captured.push({bucket:item.bucket,key:item.key,size,sha256});
  }
  stage='encrypt-catalog';
  process.env.BACKUP_ENCRYPTION_KEY=randomBytes(32).toString('hex');
  delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
  const archive=JSON.stringify({roles:roles.toString('base64'),dump:dump.toString('base64'),dumpSha:digest(dump),catalogSha:digest(JSON.stringify(catalog)),objects:captured});
  const record={id:'bak_'+randomBytes(10).toString('hex'),organizationId:'fixture',projectId:'fixture',environmentId:'fixture'} as BackupRecord;
  const encrypted=Buffer.from(JSON.stringify(encryptBackup(record,archive)));
  assert.ok(encrypted.length<=MAX_BACKUP_ARTIFACT_BYTES);
  const custody=dst(custodyBucket), key='catalog/fixture.bbbak';
  await persistVerifiedReplica(custody,key,encrypted);

  stage='source-loss';
  docker(['stop','--time','60',pg.Id,s3.Id]);
  for(const source of [app,pg,s3])assert.equal(inspect(source.Id).State.Running,false);
  const started=Date.now();
  const saved=await custody.getObject(key);assert.ok(saved && digest(saved)===digest(encrypted));
  const recovered=JSON.parse(decryptAndVerify(JSON.parse(saved.toString()) as BackupArtifact));
  const recoveredDump=Buffer.from(recovered.dump,'base64');
  assert.equal(digest(recoveredDump),recovered.dumpSha);
  stage='restore-catalog';
  docker(['exec','-i',targetPg,'psql','-X','-v','ON_ERROR_STOP=1','-U',targetUser,'-d',db],Buffer.from(recovered.roles,'base64'));
  docker(['exec','-i',targetPg,'pg_restore','--exit-on-error','-U',targetUser,'-d',db],recoveredDump);
  const restored=sql(targetPg,targetUser,db,catalogQuery);
  assert.equal(digest(JSON.stringify(restored)),recovered.catalogSha);
  stage='verify-hosting-and-objects';
  const verified=new Map<string,string>();
  for(const item of recovered.objects){
    const stream=await dst(item.bucket).getObjectStream(item.key);assert.ok(stream);
    const verifiedBytes=await verifyStream(stream,Math.min(item.size,item.bucket===backupBucket?MAX_BACKUP_ARTIFACT_BYTES:objectLimit));
    assert.equal(verifiedBytes.size,item.size);assert.equal(verifiedBytes.sha256,item.sha256);
    verified.set(item.bucket+'/'+item.key,item.sha256);
  }
  let active=0,rollback=0,pruned=0;
  for(const site of restored.sites){
    const releases=restored.deployments.filter((d:any)=>d.site_id===site.id);
    if(site.active_deployment_id){
      assert.equal(releases.filter((d:any)=>d.status==='active'&&d.id===site.active_deployment_id).length,1);
      assert.equal(releases.filter((d:any)=>d.status==='active').length,1);
    }
    const bucket=restored.buckets.find((b:any)=>b.name==='bb-hosting'&&b.project_id===site.project_id&&b.environment_id===site.environment_id);
    for(const release of releases){
      assert.equal(release.organization_id,site.organization_id);assert.equal(release.project_id,site.project_id);assert.equal(release.environment_id,site.environment_id);
      if(release.status==='pruned'){assert.equal(Object.keys(release.manifest).length,0);pruned++;continue;}
      if(!['active','superseded','ready'].includes(release.status))continue;
      assert.ok(bucket);
      for(const [file,meta] of Object.entries(release.manifest) as [string,any][]){
        const row=restored.objects.find((o:any)=>o.bucket_id===bucket.id&&o.path==='sites/'+site.id+'/'+release.id+'/'+file&&!o.deleted_at);
        assert.ok(row);assert.equal(Number(row.size),Number(meta.size));
        assert.equal(verified.get(storageBucket+'/'+row.storage_key),meta.checksum);
      }
      if(release.status==='active')active++;
      if(release.status==='superseded')rollback++;
    }
  }
  assert.ok(active>0 && rollback>0 && pruned>0);
  console.log(JSON.stringify({gate:'catalog-hosting-recovery',sha:process.env.GITHUB_SHA,sourceStopped:true,cleanPostgres:true,cleanRustFS:true,catalogDigest:recovered.catalogSha,catalogedObjects:captured.length,bytes:total,active,rollback,pruned,observedVerificationMs:Date.now()-started,limitation:'offline catalog and object reference recovery; no live API failover, Redis, TLS private keys or external services'}));
}
main().catch(error=>{
  const message=error instanceof Error ? error.message : '';
  const status=/^S3 request failed \((\d{3})\)/.exec(message)?.[1];
  const reason=status?'S3 HTTP '+status:message==='fetch failed'?'network fetch failed':message.includes('size exceeds')?'size budget exceeded':error instanceof Error?error.name:'Error';
  console.error('Catalog/perimeter qualification failed at '+stage+': '+reason);
  process.exitCode=1;
}).finally(()=>{
  for(const name of created.reverse())try{docker(['rm','-fv',name]);}catch{process.exitCode=1;}
  for(const name of volumes.reverse())try{docker(['volume','rm',name]);}catch{process.exitCode=1;}
  rmSync(scratch,{recursive:true,force:true});
});
