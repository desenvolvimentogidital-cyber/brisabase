import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {Client} from 'pg';

// Disposable release stack only. Seed the domain/connection instead of
// claiming DNS verification or contacting a public identity provider.
if(process.env.BRISABASE_E02_DISPOSABLE_SAML!=='true')throw Error('Disposable SAML qualification only.');
const api=new URL(process.env.BRISABASE_API_URL||'');
assert.equal(api.protocol,'http:');assert.equal(api.hostname,'127.0.0.1');
const port=Number(process.env.BRISABASE_POSTGRES_PORT);
assert.ok(Number.isInteger(port)&&port>1024&&port<=65535);
const db=new Client({connectionString:'postgresql://brisabase:brisabase@127.0.0.1:'+port+'/brisabase'});
const suffix=crypto.randomBytes(6).toString('hex');
const org='org_local_1',domain='e02-'+suffix+'.invalid',domainId='dom_'+suffix,connection='sso_'+suffix;
const email='member@'+domain,outsider='outsider@'+domain,outsiderId='usr_'+suffix;
const secret=crypto.randomBytes(32).toString('hex');
const iv=crypto.randomBytes(12);
const cipher=crypto.createCipheriv('aes-256-gcm',crypto.scryptSync('brisabase-local-auth-encryption-with-at-least-thirty-two-bytes','salt',32),iv);
const ciphertext=cipher.update(secret,'utf8','hex')+cipher.final('hex');
const encrypted=iv.toString('hex')+':'+cipher.getAuthTag().toString('hex')+':'+ciphertext;
const path='/enterprise/v1/sso/'+connection;
const request=(p:string,init:RequestInit={})=>fetch(new URL(p,api),{...init,redirect:'manual',signal:AbortSignal.timeout(15000)});
const post=(p:string,value:unknown,access?:string)=>request(p,{method:'POST',headers:{'content-type':'application/json',...(access?{authorization:'Bearer '+access}:{})},body:JSON.stringify(value)});
async function expect(response:Response,status:number){assert.equal(response.status,status,'Unexpected HTTP status for '+new URL(response.url).pathname);return response;}
async function start(){const r=await expect(await request(path+'/start'),302);const location=new URL(r.headers.get('location')||'');assert.equal(location.hostname,'gateway.invalid');const state=location.searchParams.get('state');assert.match(state||'',/^[a-f0-9]{64}$/);return state!;}
function assertion(state:string,address:string,ts=Date.now()){const timestamp=String(ts);return{state,email:address,name:'Disposable SSO member',timestamp,signature:crypto.createHmac('sha256',secret).update(state+'.'+timestamp+'.'+address).digest('hex')};}
const callback=(proof:ReturnType<typeof assertion>)=>post(path+'/callback',proof);
async function ticket(proof:ReturnType<typeof assertion>){const r=await expect(await callback(proof),302);const t=new URL(r.headers.get('location')||'').searchParams.get('sso_ticket');assert.match(t||'',/^[a-f0-9]{64}$/);return t!;}
const exchange=(t:string)=>post('/api/admin/auth/sso/exchange',{ticket:t});
async function main(){
 await db.connect();
 try{
  assert.equal((await db.query('SELECT count(*)::int AS n FROM organizations WHERE id=$1',[org])).rows[0].n,1);
  await db.query("INSERT INTO enterprise_domains(id,organization_id,domain,verification_token,status,verified_at) VALUES($1,$2,$3,$4,'verified',now())",[domainId,org,domain,suffix]);
  await db.query("INSERT INTO enterprise_sso_connections(id,organization_id,domain_id,name,protocol,saml_gateway_url,saml_gateway_secret_encrypted,enabled,jit_provisioning,default_role) VALUES($1,$2,$3,'Disposable signed gateway','saml_gateway','https://gateway.invalid/authorize',$4,true,true,'viewer')",[connection,org,domainId,encrypted]);
  const wrong=assertion(await start(),email);await expect(await callback({...wrong,signature:'0'.repeat(64)}),400);
  await expect(await callback(wrong),400);
  await expect(await callback(assertion(await start(),email,Date.now()-360000)),400);
  await expect(await callback(assertion(await start(),'outside@other.invalid')),400);
  const proof=assertion(await start(),email);const t=await ticket(proof);
  await expect(await callback(proof),400);
  const exchanges=await Promise.all([exchange(t),exchange(t)]);
  assert.deepEqual(exchanges.map(r=>r.status).sort((a,b)=>a-b),[200,401]);
  const session=await exchanges.find(r=>r.status===200)!.json() as any;
  assert.equal(session.organization_id,org);assert.equal(session.user.email,email);
  const member=(await db.query('SELECT role FROM organization_members WHERE organization_id=$1 AND user_id=$2',[org,session.user.id])).rows[0];
  assert.equal(member.role,'viewer');
  await expect(await request('/api/admin/auth/me',{headers:{authorization:'Bearer '+session.access_token}}),200);
  const rotated=await (await expect(await post('/api/admin/auth/refresh',{refresh_token:session.refresh_token}),200)).json() as any;
  await expect(await post('/api/admin/auth/logout-all',{},rotated.access_token),200);
  await expect(await request('/api/admin/auth/me',{headers:{authorization:'Bearer '+rotated.access_token}}),401);
  await expect(await post('/api/admin/auth/refresh',{refresh_token:rotated.refresh_token}),401);
  // A connection changed after assertion cannot be exchanged.
  const stale=await ticket(assertion(await start(),email));
  await db.query("UPDATE enterprise_sso_connections SET enabled=false,updated_at=now() WHERE id=$1",[connection]);
  await expect(await exchange(stale),401);
  await db.query("UPDATE enterprise_sso_connections SET enabled=true,jit_provisioning=false,updated_at=now() WHERE id=$1",[connection]);
  // An existing global user is not automatically a member when JIT is disabled.
  await db.query("INSERT INTO users(id,email,name,status,role,mfa_enabled) VALUES($1,$2,'Outside member','active','viewer',false)",[outsiderId,outsider]);
  await expect(await callback(assertion(await start(),outsider)),400);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM organization_members WHERE organization_id=$1 AND user_id=$2',[org,outsiderId])).rows[0].n,0);
  // Existing explicit roles are preserved. Removing membership invalidates an issued ticket.
  await db.query("UPDATE organization_members SET role='developer' WHERE organization_id=$1 AND user_id=$2",[org,session.user.id]);
  const revoked=await ticket(assertion(await start(),email));
  assert.equal((await db.query('SELECT role FROM organization_members WHERE organization_id=$1 AND user_id=$2',[org,session.user.id])).rows[0].role,'developer');
  await db.query('DELETE FROM organization_members WHERE organization_id=$1 AND user_id=$2',[org,session.user.id]);
  await expect(await exchange(revoked),401);
  console.log('E02-Q signed SAML gateway: real callback, domain/signature/expiry/replay, one-time ticket exchange, role/JIT, session refresh/revoke and live connection/member checks: PASS (synthetic gateway assertion; no external IdP)');
 }finally{
  try{
   await db.query('DELETE FROM enterprise_sso_connections WHERE id=$1 AND organization_id=$2',[connection,org]);
   await db.query('DELETE FROM enterprise_domains WHERE id=$1 AND organization_id=$2',[domainId,org]);
   await db.query('DELETE FROM users WHERE email IN ($1,$2)',[email,outsider]);
  }finally{await db.end();}
 }
}
main().catch(e=>{console.error('E02-Q SAML gateway qualification failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
