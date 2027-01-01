import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import https from 'node:https';
import {createServer,Server} from 'node:http';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {Client} from 'pg';

if(process.env.BRISABASE_E02_DISPOSABLE_LOCAL_OIDC!=='true')throw Error('Disposable local OIDC test only.');
const api=new URL(process.env.BRISABASE_API_URL||'');
assert.equal(api.hostname,'127.0.0.1');assert.equal(api.protocol,'http:');
const pgPort=Number(process.env.BRISABASE_POSTGRES_PORT),redisPort=Number(process.env.BRISABASE_REDIS_PORT);
for(const port of [pgPort,redisPort])assert.ok(Number.isInteger(port)&&port>1024&&port<=65535);
const suffix=crypto.randomBytes(6).toString('hex'),org='org_local_1',domain='local-oidc-'+suffix+'.invalid',userId='usr_oidc_'+suffix,email='viewer@'+domain,subject='sub-'+suffix;
const clientId='client-'+suffix,secret=crypto.randomBytes(32).toString('hex');
const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...keys.publicKey.export({format:'jwk'}),kid:'local-key',alg:'RS256',use:'sig'};
const encode=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString('base64url');
const codes=new Map<string,{nonce:string;challenge:string;redirect:string}>();
const tokens=new Set<string>();
let issuer='',callback='',mode='valid',exchanges=0,stage='TLS setup';
// Generate a fresh TLS key in memory; OpenSSL needs a real file for -key
// on runners where /dev/stdin refers to a socket. Keep it private and ephemeral.
// Only the newly generated public certificate is captured from stdout.
const tlsKeys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const tlsKey=tlsKeys.privateKey.export({type:'pkcs8',format:'pem'});
function createCertificate():string{
 const directory=mkdtempSync(join(tmpdir(),'brisabase-tls-'));
 try{
  const path=join(directory,'key.pem');
  writeFileSync(path,tlsKey,{mode:0o600,flag:'wx'});
  return execFileSync('openssl',['req','-x509','-new','-key',path,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
 }finally{rmSync(directory,{recursive:true,force:true});}
}
const cert=createCertificate();
const parsedCert=new crypto.X509Certificate(cert);
assert.equal(parsedCert.checkHost('localhost'),'localhost');
assert.ok(parsedCert.checkPrivateKey(tlsKeys.privateKey));
const idp=https.createServer({key:tlsKey,cert},async(req,res)=>{
 try{
  const url=new URL(req.url||'/',issuer);
  let value:unknown;
  const currentSubject=mode==='subject'?'not-approved':subject;
  if(url.pathname==='/.well-known/openid-configuration')value={issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',userinfo_endpoint:issuer+'/userinfo',jwks_uri:issuer+(mode==='jwks'?'/unapproved':'/jwks')};
  else if(url.pathname==='/authorize'){
   assert.equal(url.searchParams.get('client_id'),clientId);assert.equal(url.searchParams.get('redirect_uri'),callback);assert.equal(url.searchParams.get('code_challenge_method'),'S256');
   const state=url.searchParams.get('state')!,nonce=url.searchParams.get('nonce')!,challenge=url.searchParams.get('code_challenge')!;
   assert.match(state,/^[a-f0-9]{64}$/);assert.match(nonce,/^[a-f0-9]{64}$/);assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
   const code=crypto.randomBytes(24).toString('hex');codes.set(code,{nonce,challenge,redirect:callback});const target=new URL(callback);target.searchParams.set('state',state);target.searchParams.set('code',code);res.writeHead(302,{location:target.href}).end();return;
  }else if(url.pathname==='/token'){
   const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
   const body=new URLSearchParams(Buffer.concat(chunks).toString()),code=body.get('code')||'',record=codes.get(code);codes.delete(code);assert.ok(record);
   assert.equal(req.method,'POST');assert.equal(body.get('client_id'),clientId);assert.equal(body.get('client_secret'),secret);assert.equal(body.get('redirect_uri'),record.redirect);assert.equal(body.get('grant_type'),'authorization_code');assert.equal(crypto.createHash('sha256').update(body.get('code_verifier')||'').digest('base64url'),record.challenge);
   exchanges++;const access=crypto.randomBytes(24).toString('hex');tokens.add(access);
   const now=Math.floor(Date.now()/1000),h=encode({alg:'RS256',kid:jwk.kid}),p=encode({iss:issuer,sub:currentSubject,aud:clientId,nonce:mode==='nonce'?'wrong':record.nonce,iat:now,exp:now+120});
   value={access_token:access,id_token:h+'.'+p+'.'+crypto.sign('RSA-SHA256',Buffer.from(h+'.'+p),keys.privateKey).toString('base64url')};
  }else if(url.pathname==='/jwks')value={keys:[jwk]};
  else if(url.pathname==='/userinfo'){assert.ok(tokens.has(String(req.headers.authorization||'').replace(/^Bearer /,'')));value={sub:currentSubject,email,email_verified:mode!=='unverified',name:'Local viewer'};}
  else{res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(value));
 }catch{res.writeHead(400).end();}
});
const appServer=createServer();
function listen(server:Server):Promise<number>{return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert.ok(a&&typeof a!=='string');resolve(a.port);});});}
async function close(server:Server){if(server.listening)await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
function browserAuthorize(value:string):Promise<string>{
 const url=new URL(value);assert.equal(url.origin,issuer);
 return new Promise((resolve,reject)=>{const req=https.get({hostname:'127.0.0.1',port:Number(url.port),servername:'localhost',path:url.pathname+url.search,headers:{host:url.host},ca:cert,rejectUnauthorized:true,signal:AbortSignal.timeout(10000)},res=>{res.resume();if(res.statusCode!==302||!res.headers.location)reject(Error('Fixture IdP authorization failed'));else resolve(res.headers.location);});req.on('error',reject);});
}
const req=(url:string,init:RequestInit={})=>fetch(url,{...init,redirect:'manual',signal:AbortSignal.timeout(15000)});
async function expected(r:Response,status:number,stage:string){if(r.status!==status){let code='unknown';try{const data=await r.clone().json() as any;if(typeof data.error?.code==='string'&&/^[A-Z_]{1,80}$/.test(data.error.code))code=data.error.code;}catch{}assert.equal(r.status,status,stage+' ('+code+')');}return r;}
async function main(){
 let pg:typeof import('../db/postgres').postgres|undefined,redis:typeof import('../redis').redisClient|undefined;
 let initialized=false,ownerConnected=false,roleCreated=false,domainId='',connection='';
 const role='e02_local_oidc_'+suffix,password=crypto.randomBytes(32).toString('hex');
 const owner=new Client({connectionString:'postgresql://brisabase:brisabase@127.0.0.1:'+pgPort+'/brisabase'});
 try{
  issuer='https://localhost:'+await listen(idp);const origin='http://127.0.0.1:'+await listen(appServer);
  stage='database role setup';await owner.connect();ownerConnected=true;
  await owner.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+password+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS");roleCreated=true;
  await owner.query('GRANT CONNECT ON DATABASE brisabase TO '+role);
  await owner.query('GRANT USAGE ON SCHEMA public TO '+role);
  await owner.query('GRANT SELECT ON public.brisabase_schema_migrations,public.organizations,public.enterprise_policies TO '+role);
  await owner.query('GRANT SELECT,INSERT,UPDATE,DELETE ON public.enterprise_domains,public.enterprise_sso_connections,public.users,public.organization_members,public.audit_logs,public.admin_sessions,public.admin_refresh_tokens TO '+role);
  process.env.DATABASE_URL='postgresql://'+role+':'+password+'@127.0.0.1:'+pgPort+'/brisabase';delete process.env.DATABASE_MIGRATION_URL;
  process.env.BRISABASE_EXTERNAL_MIGRATIONS='true';process.env.DATABASE_SSL='false';process.env.REDIS_URL='redis://127.0.0.1:'+redisPort;
  process.env.JWT_SECRET='brisabase-local-jwt-secret-with-at-least-thirty-two-bytes';process.env.AUTH_ENCRYPTION_KEY='brisabase-local-auth-encryption-with-at-least-thirty-two-bytes';
  process.env.APP_URL=origin;process.env.API_URL=origin;process.env.BRISABASE_EXTERNAL_PROVIDER_PROFILE='independent';process.env.BILLING_PROVIDER='disabled';
  // No SMTP or telemetry delivery is used by this focused OIDC harness.
  // The real independent Compose gates continue qualifying Mailpit.
  process.env.SMTP_ENABLED='false';process.env.SMTP_HOST='';process.env.SMTP_USER='';process.env.SMTP_PASSWORD='';process.env.SMTP_SECURE='false';
  process.env.ALERT_WEBHOOK_ENABLED='false';process.env.ALERT_WEBHOOK_URL='';process.env.ALERT_WEBHOOK_TOKEN='';process.env.OTEL_EXPORTER_OTLP_ENDPOINT='';
  const trust={organizationId:org,domain,issuer,authorizationEndpoint:issuer+'/authorize',tokenEndpoint:issuer+'/token',userinfoEndpoint:issuer+'/userinfo',jwksUri:issuer+'/jwks',clientId,ip:'127.0.0.1',caPem:cert,identities:[{subject,userId,email}]};
  process.env.BRISABASE_LOCAL_OIDC_TRUST=JSON.stringify(trust);
  stage='independent config';const {config}=await import('../config');assert.equal(config.externalProviderProfile,'independent');assert.equal(config.smtp.enabled,false);
  stage='database and Redis initialization';pg=(await import('../db/postgres')).postgres;redis=(await import('../redis')).redisClient;await pg.initialize();initialized=true;await redis.connect();
  stage='local trust negative cases';const {enterpriseEngine:engine}=await import('../enterprise/enterpriseEngine');
  const {parseLocalOidcTrust,requestLocalOidc}=await import('../enterprise/localOidc');
  assert.throws(()=>parseLocalOidcTrust(JSON.stringify({...trust,ip:'8.8.8.8'})));
  assert.throws(()=>parseLocalOidcTrust(JSON.stringify({...trust,jwksUri:'https://foreign.invalid/jwks'})));
  await assert.rejects(requestLocalOidc(parseLocalOidcTrust(JSON.stringify(trust)),issuer+'/not-approved'),/denied/);
  const {createEnterprisePublicRouter}=await import('../routes/enterprise');
  const {adminAuthRouter}=await import('../routes/adminAuth');
  const app=express();app.use(express.json());app.use(createEnterprisePublicRouter());app.use(adminAuthRouter);appServer.on('request',app);
  stage='viewer provisioning';const ownerId=(await pg.query<{owner_id:string}>('SELECT owner_id FROM organizations WHERE id=$1',[org]))[0].owner_id;
  const ctx={organizationId:org,userId:ownerId,role:'owner'};
  await pg.execute("INSERT INTO users(id,email,name,status,role,mfa_enabled) VALUES($1,$2,'Local OIDC viewer','active','viewer',false)",[userId,email]);
  await pg.execute("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES($1,$2,$3,'viewer')",['mem_oidc_'+suffix,org,userId]);
  stage='domain creation';const created=await engine.createDomain(ctx,domain);domainId=created.id;
  stage='domain verification';assert.equal((await engine.verifyDomain(ctx,domainId)).status,'verified');
  const input={domainId,name:'Local fixture',protocol:'oidc',issuer,authorizationEndpoint:trust.authorizationEndpoint,tokenEndpoint:trust.tokenEndpoint,userinfoEndpoint:trust.userinfoEndpoint,clientId,clientSecret:secret,enabled:true,enforced:false,jitProvisioning:false,defaultRole:'viewer'};
  stage='connection policy';await assert.rejects(engine.saveSso(ctx,{...input,jitProvisioning:true}),/operator trust/);
  await assert.rejects(engine.saveSso(ctx,{...input,tokenEndpoint:issuer+'/other'}),/operator trust/);
  stage='connection creation';const saved=await engine.saveSso(ctx,input);connection=saved.id;callback=origin+'/enterprise/v1/sso/'+connection+'/callback';
  const post=(path:string,body:unknown,token?:string)=>req(origin+path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  async function flow(){
   const start=await expected(await req(origin+'/enterprise/v1/sso/'+connection+'/start'),302,'start');
   const cookie=start.headers.get('set-cookie');assert.ok(cookie&&cookie.includes('HttpOnly')&&cookie.includes('Secure'));
   return{target:await browserAuthorize(start.headers.get('location')||''),cookie:cookie.split(';')[0]};
  }
  const call=(f:Awaited<ReturnType<typeof flow>>,cookie=f.cookie)=>req(f.target,{headers:{cookie}});
  stage='browser binding';const good=await flow();await expected(await call(good,'brisabase_local_sso='+'0'.repeat(64)),400,'browser binding');
  stage='nonce rejection';const before=exchanges;mode='nonce';await expected(await call(await flow()),400,'nonce');assert.ok(exchanges>before);
  stage='unverified email rejection';mode='unverified';await expected(await call(await flow()),400,'unverified email');
  stage='subject rejection';mode='subject';await expected(await call(await flow()),403,'unapproved subject');
  stage='JWKS rejection';mode='jwks';await expected(await call(await flow()),403,'unapproved JWKS');
  mode='valid';
  stage='callback concurrency';const callbackResults=await Promise.all([call(good),call(good)]);assert.deepEqual(callbackResults.map(r=>r.status).sort((a,b)=>a-b),[302,400]);
  const successful=callbackResults.find(r=>r.status===302)!;const ticket=new URL(successful.headers.get('location')||'').searchParams.get('sso_ticket');assert.match(ticket||'',/^[a-f0-9]{64}$/);
  stage='ticket exchange';const issued=await Promise.all([post('/api/admin/auth/sso/exchange',{ticket}),post('/api/admin/auth/sso/exchange',{ticket})]);assert.deepEqual(issued.map(r=>r.status).sort((a,b)=>a-b),[200,401]);
  const session=await issued.find(r=>r.status===200)!.json() as any;assert.equal(session.user.id,userId);assert.equal(session.organization_id,org);
  const me=(token:string)=>req(origin+'/api/admin/auth/me',{headers:{authorization:'Bearer '+token}});
  stage='session lifecycle';await expected(await me(session.access_token),200,'active local session');
  const renewed=await (await expected(await post('/api/admin/auth/refresh',{refresh_token:session.refresh_token}),200,'refresh')).json() as any;
  await expected(await me(renewed.access_token),200,'renewed local session');
  stage='privilege revocation';await pg.execute("UPDATE organization_members SET role='admin' WHERE organization_id=$1 AND user_id=$2",[org,userId]);
  await expected(await me(renewed.access_token),401,'privilege change denies session');
  await expected(await post('/api/admin/auth/refresh',{refresh_token:renewed.refresh_token}),401,'privilege change denies refresh');
  await pg.execute("UPDATE organization_members SET role='viewer' WHERE organization_id=$1 AND user_id=$2",[org,userId]);
  await expected(await me(renewed.access_token),401,'revoked session must not revive after role restoration');
  await expected(await post('/api/admin/auth/refresh',{refresh_token:renewed.refresh_token}),401,'revoked refresh must not revive');
  stage='explicit logout';
  const freshCallback=await expected(await call(await flow()),302,'new authorization after role restoration');
  const freshTicket=new URL(freshCallback.headers.get('location')||'').searchParams.get('sso_ticket');
  const fresh=await (await expected(await post('/api/admin/auth/sso/exchange',{ticket:freshTicket}),200,'new session')).json() as any;
  await expected(await post('/api/admin/auth/logout-all',{},fresh.access_token),200,'revoke local session');
  await expected(await me(fresh.access_token),401,'logout denied');
  await expected(await post('/api/admin/auth/refresh',{refresh_token:fresh.refresh_token}),401,'logout refresh denied');
  console.log('E02-U independent local OIDC: real pinned HTTPS, configured domain and viewer, PKCE/nonce, subject binding, cookie, exact endpoint denial, one-time ticket, session refresh and privilege/revocation denial: PASS');
 }finally{
  try{if(pg&&initialized){if(connection)await pg.execute('DELETE FROM enterprise_sso_connections WHERE id=$1',[connection]);if(domainId)await pg.execute('DELETE FROM enterprise_domains WHERE id=$1',[domainId]);await pg.execute('DELETE FROM users WHERE id=$1',[userId]);}}
  finally{try{await redis?.close();await pg?.close();}finally{try{if(roleCreated){await owner.query('DROP OWNED BY '+role);await owner.query('DROP ROLE '+role);} }finally{try{if(ownerConnected)await owner.end();}finally{await close(appServer);await close(idp);}}}}
 }
}
main().catch(error=>{console.error('E02-U local OIDC qualification failed at '+stage+':',error instanceof Error?error.message:String(error));process.exitCode=1;});
