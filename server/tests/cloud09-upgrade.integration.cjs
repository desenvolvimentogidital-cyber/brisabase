/* Actual PostgreSQL upgrade from the frozen Phase 07 migration tree.
 * Dedicated databases in the disposable Compose instance only. Never connects
 * to DATABASE_URL supplied by an operator or drops/reverts a live database. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const crypto=require('node:crypto');
const {Client}=require('pg');
const root=path.resolve(__dirname,'../..');
const baseline='598f372c0a724197bba17c60151a98475b01c705';
const compose=['compose','--project-name','brisabase-release-local','-f','docker-compose.local.yml'];
const docker=(args,options={})=>execFileSync('docker',[...compose,...args],{cwd:root,timeout:120000,maxBuffer:16*1024*1024,...options});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const git=args=>execFileSync('git',args,{cwd:root,maxBuffer:8*1024*1024});
async function main(){
 assert.equal(process.env.BRISABASE_CLOUD09_DISPOSABLE,'true');
 const port=String(process.env.BRISABASE_POSTGRES_PORT||'');assert.match(port,/^\d{1,5}$/);assert.ok(Number(port)>0&&Number(port)<=65535);
 assert.equal(docker(['port','postgres','5432'],{encoding:'utf8'}).trim(),'127.0.0.1:'+port);
 const id=docker(['ps','--quiet','postgres'],{encoding:'utf8'}).trim();assert.match(id,/^[a-f0-9]{12,64}$/);
 const labels=execFileSync('docker',['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}:{{index .Config.Labels "com.docker.compose.service"}}',id],{encoding:'utf8'}).trim();
 assert.equal(labels,'brisabase-release-local:postgres');
 const url=db=>'postgresql://brisabase:brisabase@127.0.0.1:'+port+'/'+db;
 const connect=async db=>{const c=new Client({connectionString:url(db),ssl:false,connectionTimeoutMillis:5000});await c.connect();return c;};
 const source='brisabase_cloud09_upgrade',rollback='brisabase_cloud09_rollback';
 const admin=await connect('brisabase');
 try{await admin.query('CREATE DATABASE brisabase_cloud09_upgrade');await admin.query('CREATE DATABASE brisabase_cloud09_rollback');}finally{await admin.end();}
 const temp=fs.mkdtempSync(path.join(root,'.cloud09-upgrade-'));
 try{
  const dir=path.join(temp,'migrations');fs.mkdirSync(dir);
  for(const file of ['migrate.cjs','legacy-compat.cjs','pg-ssl-options.cjs'])fs.writeFileSync(path.join(temp,file),git(['show',baseline+':server/db/'+file]));
  const list=git(['ls-tree','--name-only',baseline+':server/db/migrations']).toString('utf8').trim().split(/\r?\n/).filter(f=>/^\d+_.+\.sql$/.test(f)).sort();
  assert.ok(list.some(f=>f.startsWith('034_'))&&!list.some(f=>f.startsWith('035_')));
  const original=new Map();
  for(const file of list){const bytes=git(['show',baseline+':server/db/migrations/'+file]);assert.equal(hash(fs.readFileSync(path.join(root,'server/db/migrations',file))),hash(bytes),'Previously applied migration changed: '+file);original.set(file,hash(bytes));fs.writeFileSync(path.join(dir,file),bytes);}
  const migrate=(script,db)=>execFileSync(process.execPath,[script],{cwd:root,env:{...process.env,DATABASE_URL:url(db),DATABASE_MIGRATION_URL:url(db),DATABASE_SSL:'false',BRISABASE_DEPLOYMENT_MODE:'self-hosted',BRISABASE_MIGRATION_RUNTIME_ROLE:'',BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS:'true'},timeout:120000,stdio:'inherit'});
  migrate(path.join(temp,'migrate.cjs'),source);
  const c=await connect(source);
  const snapshot=async client=>({history:(await client.query('SELECT version,checksum FROM brisabase_schema_migrations ORDER BY version')).rows,project:(await client.query("SELECT id,organization_id,name FROM projects WHERE id='cloud09-project'")).rows,auth:(await client.query("SELECT id,email,user_metadata FROM auth_users WHERE id='cloud09-auth'")).rows,data:(await client.query('SELECT id,value FROM cloud09_fixture.records ORDER BY id')).rows});
  let before;
  try{
   await c.query("INSERT INTO users(id,email,name) VALUES('cloud09-owner','owner@fixture.invalid','Fixture'); INSERT INTO organizations(id,name,slug,owner_id) VALUES('cloud09-org','Fixture','cloud09-org','cloud09-owner'); INSERT INTO projects(id,organization_id,name,slug) VALUES('cloud09-project','cloud09-org','Original project','cloud09-project'); INSERT INTO project_environments(id,project_id,name,slug,type) VALUES('cloud09-env','cloud09-project','Development','development','development'); INSERT INTO auth_users(id,project_id,environment_id,email,user_metadata) VALUES('cloud09-auth','cloud09-project','cloud09-env','app@fixture.invalid','{\"proof\":true}'); CREATE SCHEMA cloud09_fixture; CREATE TABLE cloud09_fixture.records(id text PRIMARY KEY,value text NOT NULL); INSERT INTO cloud09_fixture.records VALUES('one','before upgrade'),('two','ação');");
   before=await snapshot(c);
   assert.equal(before.history.length,list.length);
   for(const row of before.history)assert.equal(row.checksum,original.get(row.version));
  }finally{await c.end();}
  // Preserve a pre-upgrade logical dump in memory, not in release artifacts.
  const dump=docker(['exec','-T','postgres','pg_dump','-U','brisabase','--no-owner','--no-privileges',source]);assert.ok(dump.length>0);
  migrate(path.join(root,'server/db/migrate.cjs'),source);
  migrate(path.join(root,'server/db/migrate.cjs'),source); // idempotency, checksums
  const upgraded=await connect(source);
  let applied;
  try{
   const after=await snapshot(upgraded);applied=after.history.length;
   assert.deepEqual(after.project,before.project);assert.deepEqual(after.auth,before.auth);assert.deepEqual(after.data,before.data);
   assert.deepEqual(after.history.slice(0,before.history.length),before.history);
   assert.ok(after.history.some(r=>r.version==='035_cloud_console_quotas_notifications.sql'));
   await upgraded.query("INSERT INTO cloud_project_quotas(project_id,organization_id,api_requests) VALUES('cloud09-project','cloud09-org',2)");
   await assert.rejects(upgraded.query("UPDATE cloud_project_quotas SET api_requests=-1 WHERE project_id='cloud09-project'"),e=>e.code==='23514');
   assert.equal((await upgraded.query("SELECT api_requests FROM cloud_project_quotas WHERE project_id='cloud09-project'")).rows[0].api_requests,'2');
  }finally{await upgraded.end();}
  // Rollback by restoring the pre-upgrade backup to a different empty DB;
  // never downgrade the upgraded source or claim automatic app rollback.
  docker(['exec','-T','postgres','psql','-U','brisabase','-d',rollback,'-v','ON_ERROR_STOP=1','-q'],{input:dump});
  const restored=await connect(rollback);
  try{assert.deepEqual(await snapshot(restored),before);assert.equal((await restored.query("SELECT to_regclass('public.cloud_project_quotas') AS relation")).rows[0].relation,null);}finally{await restored.end();}
  const evidence={gate:'cloud09-upgrade',baseline,baselineMigrations:list.length,candidateMigrations:applied,preUpgradeDumpSha256:hash(dump),preUpgradeDumpBytes:dump.length,historyPreserved:true,dataPreserved:true,idempotent:true,rollbackToSeparateDatabase:true,passed:true,limitation:'Synthetic SQL migration/restore, not full old runtime downgrade, production data migration or PITR'};
  fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});fs.writeFileSync(path.join(root,'artifacts/cloud09-upgrade.json'),JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence));
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
main().catch(e=>{console.error('Cloud 09 upgrade gate failed:',e.message);process.exitCode=1;});
