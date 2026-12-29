import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Client} from 'pg';

// Only the explicitly disposable local release stack may run this test.
// A random database and two roles are created; existing application data is untouched.
if(process.env.BRISABASE_DISPOSABLE_DATABASE_ROLES!=='true')throw new Error('Disposable role qualification only.');
const port=Number(process.env.BRISABASE_POSTGRES_PORT);
assert.ok(Number.isInteger(port)&&port>1024&&port<=65535);
const suffix=crypto.randomBytes(6).toString('hex');
const db='bb_role_'+suffix,owner='bb_owner_'+suffix,app='bb_app_'+suffix;
const ownerSecret=crypto.randomBytes(32).toString('hex'),appSecret=crypto.randomBytes(32).toString('hex');
const url=(user:string,password:string,database:string)=>`postgresql://${user}:${password}@127.0.0.1:${port}/${database}`;
const admin=new Client({connectionString:url('brisabase','brisabase','postgres')});
let database:Client|undefined,restricted:Client|undefined;
let runtime:import('../db/postgres').PostgresRuntime|undefined;
let madeDb=false,madeOwner=false,madeApp=false;
async function main(){
  await admin.connect();
  try{
    await admin.query(`CREATE ROLE "${owner}" LOGIN PASSWORD '${ownerSecret}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);madeOwner=true;
    await admin.query(`CREATE ROLE "${app}" LOGIN PASSWORD '${appSecret}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);madeApp=true;
    await admin.query(`CREATE DATABASE "${db}" OWNER "${owner}"`);madeDb=true;
    database=new Client({connectionString:url(owner,ownerSecret,db)});await database.connect();
    await database.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO "${app}"; GRANT CONNECT,CREATE ON DATABASE "${db}" TO "${app}"`);
    await database.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO "${app}"; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO "${app}"`);
    execFileSync(process.execPath,['server/db/migrate.cjs'],{env:{...process.env,DATABASE_URL:url(owner,ownerSecret,db),DATABASE_MIGRATION_URL:url(owner,ownerSecret,db),DATABASE_SSL:'false',BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS:'false'},stdio:'pipe',timeout:90000});
    await database.query(`REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.brisabase_schema_migrations FROM "${app}"`);
    restricted=new Client({connectionString:url(app,appSecret,db)});await restricted.connect();
    const deny=async(sql:string,code='42501')=>assert.rejects(()=>restricted!.query(sql),(e:any)=>e.code===code);
    await deny('CREATE TABLE public.forbidden(id int)');
    await deny('DELETE FROM public.brisabase_schema_migrations');
    await deny('ALTER TABLE public.auth_users ADD COLUMN forbidden text');
    await deny(`SET ROLE "${owner}"`);
    await restricted.query('CREATE SCHEMA tenant_fixture; CREATE TABLE tenant_fixture.rows(id int)');
    // PostgreSQL itself must reject mismatched project/environment/user/session references.
    await restricted.query("INSERT INTO users(id,email,name) VALUES('owner','owner@fixture.invalid','Owner'); INSERT INTO organizations(id,name,slug,owner_id) VALUES('o','Org','org','owner'); INSERT INTO projects(id,organization_id,name,slug) VALUES('a','o','A','a'),('b','o','B','b'); INSERT INTO project_environments(id,project_id,name,slug,type) VALUES('ea','a','A','a','development'),('eb','b','B','b','development'); INSERT INTO auth_users(id,project_id,environment_id,email) VALUES('ua','a','ea','a@fixture.invalid'),('ub','b','eb','b@fixture.invalid'); INSERT INTO auth_sessions(id,user_id,project_id,environment_id,expires_at) VALUES('sa','ua','a','ea',now()+interval '1 hour')");
    await deny("INSERT INTO auth_users(id,project_id,environment_id,email) VALUES('bad','a','eb','bad@fixture.invalid')",'23503');
    await deny("INSERT INTO auth_sessions(id,user_id,project_id,environment_id,expires_at) VALUES('bad','ub','a','ea',now()+interval '1 hour')",'23503');
    await deny("INSERT INTO auth_refresh_tokens(id,session_id,user_id,project_id,environment_id,token_hash,family_id,expires_at) VALUES('bad','sa','ub','b','eb',repeat('a',64),'f',now()+interval '1 hour')",'23503');
    await deny("INSERT INTO project_database_registry(project_id,environment_id,schema_name) VALUES('a','eb','bad')",'23503');
    // A native PostgreSQL RLS fixture proves transaction-local scope with a
    // restricted role; it is not a replacement for BrisaBase's existing API RLS.
    await database.query("CREATE TABLE public.role_rls_fixture(project_id text NOT NULL); INSERT INTO public.role_rls_fixture VALUES('a'),('b'); ALTER TABLE public.role_rls_fixture ENABLE ROW LEVEL SECURITY; ALTER TABLE public.role_rls_fixture FORCE ROW LEVEL SECURITY; CREATE POLICY scope_fixture ON public.role_rls_fixture USING(project_id=current_setting('brisabase.project_id',true))");
    process.env.DATABASE_URL=url(app,appSecret,db);
    delete process.env.DATABASE_MIGRATION_URL;
    process.env.DATABASE_SSL='false';
    process.env.BRISABASE_EXTERNAL_MIGRATIONS='true';
    process.env.DATABASE_POOL_MIN='0';process.env.DATABASE_POOL_MAX='1';
    const {PostgresRuntime}=await import('../db/postgres');
    runtime=new PostgresRuntime();await runtime.initialize();
    assert.equal((await runtime.query('SELECT project_id FROM public.role_rls_fixture')).length,0);
    await runtime.transaction(async client=>{
      await client.query("SELECT set_config('brisabase.project_id','a',true)");
      assert.deepEqual((await client.query('SELECT project_id FROM public.role_rls_fixture')).rows,[{project_id:'a'}]);
    });
    assert.equal((await runtime.query('SELECT project_id FROM public.role_rls_fixture')).length,0);
    await assert.rejects(()=>runtime!.transaction(async client=>{
      await client.query("SELECT set_config('brisabase.project_id','b',true)");
      assert.deepEqual((await client.query('SELECT project_id FROM public.role_rls_fixture')).rows,[{project_id:'b'}]);
      throw new Error('intentional rollback');
    }),/intentional rollback/);
    assert.equal((await runtime.query('SELECT project_id FROM public.role_rls_fixture')).length,0);
    await assert.rejects(()=>runtime!.migrate(),/disabled/);
    await runtime.close();runtime=undefined;
    const saved=(await database.query("SELECT version,checksum FROM public.brisabase_schema_migrations ORDER BY version LIMIT 1")).rows[0];
    await database.query("UPDATE public.brisabase_schema_migrations SET checksum=repeat('0',64) WHERE version=$1",[saved.version]);
    runtime=new PostgresRuntime();
    await assert.rejects(()=>runtime!.initialize(),/checksum mismatch/);
    await database.query("UPDATE public.brisabase_schema_migrations SET checksum=$2 WHERE version=$1",[saved.version,saved.checksum]);
    runtime=undefined;
    console.log('Separate migration/runtime roles, denied DDL and history mutation, real scope FKs, native RLS fixture, pool commit/rollback isolation and tampered history denial: PASS');
  }finally{
    if(runtime)await runtime.close().catch(()=>undefined);
    if(restricted)await restricted.end().catch(()=>undefined);
    if(database)await database.end().catch(()=>undefined);
    try{if(madeDb)await admin.query(`DROP DATABASE "${db}"`);if(madeApp)await admin.query(`DROP ROLE "${app}"`);if(madeOwner)await admin.query(`DROP ROLE "${owner}"`);}
    finally{await admin.end();}
  }
}
main().catch(e=>{console.error('Database role qualification failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
