import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import https from 'node:https';
import {createServer,Server} from 'node:http';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {rateLimit} from 'express-rate-limit';
import {Client} from 'pg';
import {chromium,type Browser,type Page} from '@playwright/test';

if(process.env.BRISABASE_E02_DISPOSABLE_KEYCLOAK!=='true')throw Error('Disposable self-hosted Keycloak qualification only.');
const api=new URL(process.env.BRISABASE_API_URL||'');
assert.equal(api.hostname,'127.0.0.1');assert.equal(api.protocol,'http:');
const pgPort=Number(process.env.BRISABASE_POSTGRES_PORT),redisPort=Number(process.env.BRISABASE_REDIS_PORT);
for(const port of [pgPort,redisPort])assert.ok(Number.isInteger(port)&&port>1024&&port<=65535);
const suffix=crypto.randomBytes(6).toString('hex'),org='org_kc_'+suffix,domain='keycloak-'+suffix+'.invalid',userId='usr_kc_'+suffix,email='viewer@'+domain,subject=crypto.randomUUID();
const otherEmail='other@'+domain,otherSubject=crypto.randomUUID();
const jitEmail='jit@'+domain,jitSubject=crypto.randomUUID(),jitId='usr_jit_'+suffix;
const collisionEmail='collision@'+domain,collisionSubject=crypto.randomUUID(),collisionId='usr_collision_'+suffix,existingId='usr_existing_'+suffix;
const privilegedEmail='admin@'+domain,privilegedSubject=crypto.randomUUID(),privilegedId='usr_priv_'+suffix;
const recoveryId='usr_rec_'+suffix,recoveryEmail='recovery@'+domain;
const clientId='brisabase-'+suffix,secret=crypto.randomBytes(32).toString('hex'),realm='bb-'+suffix;
const loginPassword=crypto.randomBytes(32).toString('hex')+'!Aa1';
const container='brisabase-e02-kc-'+suffix;
const image='quay.io/keycloak/keycloak:26.8.4';
const directory=mkdtempSync(join(tmpdir(),'brisabase-kc-'));
let stage='initialization';
const docker=(args:string[],timeout=120000)=>execFileSync('docker',args,{encoding:'utf8',timeout,stdio:['ignore','pipe','pipe']});
function listen(server:Server):Promise<number>{return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const a=server.address();assert.ok(a&&typeof a!=='string');resolve(a.port);});});}
async function close(server:Server){if(server.listening)await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
async function freePort(){const server=createServer();const port=await listen(server);await close(server);return port;}
async function main(){
 let pg:typeof import('../db/postgres').postgres|undefined,redis:typeof import('../redis').redisClient|undefined;
 let browser:Browser|undefined,appServer:ReturnType<typeof https.createServer>|undefined;
 let initialized=false,ownerConnected=false,roleCreated=false,domainId='',connection='',containerStarted=false;
 const role='e02_kc_'+suffix,password=crypto.randomBytes(32).toString('hex');
 const owner=new Client({connectionString:'postgresql://brisabase:brisabase@127.0.0.1:'+pgPort+'/brisabase'});
 try{
  stage='TLS and local ports';
  const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  const key=keys.privateKey.export({type:'pkcs8',format:'pem'});
  const keyFile=join(directory,'key.pem'),certFile=join(directory,'cert.pem'),realmFile=join(directory,'realm.json');
  // The directory is private on the runner; individually mounted disposable
  // files must be readable by Keycloak's non-root container user.
  writeFileSync(keyFile,key,{mode:0o644,flag:'wx'});
  const cert=execFileSync('openssl',['req','-x509','-new','-key',keyFile,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  writeFileSync(certFile,cert,{mode:0o644,flag:'wx'});
  const certObject=new crypto.X509Certificate(cert);
  assert.equal(certObject.checkHost('localhost'),'localhost');assert.ok(certObject.checkPrivateKey(keys.privateKey));
  const spki=crypto.createHash('sha256').update(keys.publicKey.export({type:'spki',format:'der'})).digest('base64');
  appServer=https.createServer({key,cert});
  // HTTPS on both the relying party and the actual IdP; no synthetic browser cookies.
  const origin='https://localhost:'+await listen(appServer),kcPort=await freePort();
  const kcOrigin='https://localhost:'+kcPort,issuer=kcOrigin+'/realms/'+realm,endpoint=issuer+'/protocol/openid-connect';
  stage='restricted database role';
  await owner.connect();ownerConnected=true;
  await owner.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+password+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS");roleCreated=true;
  await owner.query('GRANT CONNECT ON DATABASE brisabase TO '+role);
  await owner.query('GRANT USAGE ON SCHEMA public TO '+role);
  await owner.query('GRANT SELECT ON public.brisabase_schema_migrations,public.enterprise_ip_allowlist TO '+role);
  await owner.query('GRANT SELECT,INSERT,UPDATE,DELETE ON public.organizations,public.enterprise_policies,public.enterprise_domains,public.enterprise_sso_connections,public.users,public.organization_members,public.audit_logs,public.admin_sessions,public.admin_refresh_tokens TO '+role);
  process.env.DATABASE_URL='postgresql://'+role+':'+password+'@127.0.0.1:'+pgPort+'/brisabase';delete process.env.DATABASE_MIGRATION_URL;
  process.env.BRISABASE_EXTERNAL_MIGRATIONS='true';process.env.DATABASE_SSL='false';process.env.REDIS_URL='redis://127.0.0.1:'+redisPort;
  process.env.JWT_SECRET=crypto.randomBytes(32).toString('hex');process.env.AUTH_ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
  process.env.APP_URL=origin;process.env.API_URL=origin;process.env.BRISABASE_EXTERNAL_PROVIDER_PROFILE='independent';process.env.BILLING_PROVIDER='disabled';
  process.env.SMTP_ENABLED='false';process.env.SMTP_HOST='';process.env.SMTP_USER='';process.env.SMTP_PASSWORD='';process.env.SMTP_SECURE='false';
  process.env.ALERT_WEBHOOK_ENABLED='false';process.env.ALERT_WEBHOOK_URL='';process.env.ALERT_WEBHOOK_TOKEN='';process.env.OTEL_EXPORTER_OTLP_ENDPOINT='';
  const trust={organizationId:org,domain,issuer,authorizationEndpoint:endpoint+'/auth',tokenEndpoint:endpoint+'/token',userinfoEndpoint:endpoint+'/userinfo',jwksUri:endpoint+'/certs',clientId,ip:'127.0.0.1',caPem:cert,recoveryUserId:recoveryId,identities:[{subject,userId,email},{subject:jitSubject,userId:jitId,email:jitEmail,provision:true},{subject:collisionSubject,userId:collisionId,email:collisionEmail,provision:true},{subject:privilegedSubject,userId:privilegedId,email:privilegedEmail,privileged:true}]};
  process.env.BRISABASE_LOCAL_OIDC_TRUST=JSON.stringify(trust);
  const {config}=await import('../config');assert.equal(config.externalProviderProfile,'independent');
  pg=(await import('../db/postgres')).postgres;redis=(await import('../redis')).redisClient;await pg.initialize();initialized=true;await redis.connect();
  const {enterpriseEngine:engine}=await import('../enterprise/enterpriseEngine');
  const {parseLocalOidcTrust,requestLocalOidc,independentMandatorySsoBlocked}=await import('../enterprise/localOidc');
  const {createEnterprisePublicRouter}=await import('../routes/enterprise');
  const {adminAuthRouter}=await import('../routes/adminAuth');
  const app=express();app.disable('x-powered-by');app.use(express.json());app.use(express.urlencoded({extended:false,limit:'256kb'}));app.use(createEnterprisePublicRouter());app.use(adminAuthRouter);
  app.get('/',(_req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.type('html').send('<!doctype html><title>Disposable BrisaBase callback</title><p>SSO callback received.</p>');});
  const {authMiddleware,controlPlaneAuthorizationMiddleware}=await import('../middleware/auth');
  app.post('/api/organizations/:id/e02-mfa-probe',rateLimit({windowMs:60000,limit:120}),authMiddleware,controlPlaneAuthorizationMiddleware,(_req,res)=>res.json({ok:true}));
  app.post('/api/e02-unscoped-probe',rateLimit({windowMs:60000,limit:120}),authMiddleware,controlPlaneAuthorizationMiddleware,(_req,res)=>res.json({ok:true}));
  appServer.on('request',app);
  stage='viewer and connection provisioning';
  const {generateTotpSecret,generateTotpCode}=await import('../auth/mfa');
  const {encryptSecret,hashPasswordAsync}=await import('../auth/cryptoUtils');
  const recoveryFactor=generateTotpSecret().secret,recoveryPassword=crypto.randomBytes(32).toString('hex')+'!Aa1';
  await pg.execute("INSERT INTO users(id,email,name,status,role,mfa_enabled,mfa_secret_encrypted,password_hash) VALUES($1,$2,'Recovery owner','active','owner',true,$3,$4)",[recoveryId,recoveryEmail,encryptSecret(recoveryFactor),await hashPasswordAsync(recoveryPassword)]);
  await pg.execute("INSERT INTO organizations(id,name,slug,owner_id) VALUES($1,'Disposable Keycloak',$2,$3)",[org,'kc-'+suffix,recoveryId]);
  const ctx={organizationId:org,userId:recoveryId,role:'owner'};
  await pg.execute("INSERT INTO users(id,email,name,status,role,mfa_enabled) VALUES($1,$2,'Keycloak viewer','active','viewer',false)",[userId,email]);
  await pg.execute("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES($1,$2,$3,'viewer')",['mem_kc_'+suffix,org,userId]);
  const created=await engine.createDomain(ctx,domain);domainId=created.id;
  assert.equal((await engine.verifyDomain(ctx,domainId)).status,'verified');
  const input={domainId,name:'Keycloak qualification',protocol:'oidc',issuer,authorizationEndpoint:trust.authorizationEndpoint,tokenEndpoint:trust.tokenEndpoint,userinfoEndpoint:trust.userinfoEndpoint,clientId,clientSecret:secret,enabled:true,enforced:false,jitProvisioning:false,defaultRole:'viewer'};
  const saved=await engine.saveSso(ctx,input);connection=saved.id;
  const callback=origin+'/enterprise/v1/sso/'+connection+'/callback';
  const samlCallback=origin+'/enterprise/v1/sso/'+connection+'/saml/callback',spEntityId=origin+'/enterprise/saml';
  const kcUser=(id:string,address:string)=>({id,username:address,email:address,emailVerified:true,enabled:true,firstName:'Disposable',lastName:'Viewer',requiredActions:[],attributes:{bb_subject:[id],bb_email:[address]},credentials:[{type:'password',value:loginPassword,temporary:false}]});
  writeFileSync(realmFile,JSON.stringify({realm,enabled:true,sslRequired:'all',browserSecurityHeaders:{referrerPolicy:'strict-origin'},registrationAllowed:false,resetPasswordAllowed:false,loginWithEmailAllowed:true,duplicateEmailsAllowed:false,users:[kcUser(subject,email),kcUser(otherSubject,otherEmail),kcUser(jitSubject,jitEmail),kcUser(collisionSubject,collisionEmail),kcUser(privilegedSubject,privilegedEmail)],clients:[{clientId,enabled:true,protocol:'openid-connect',publicClient:false,secret,standardFlowEnabled:true,directAccessGrantsEnabled:false,implicitFlowEnabled:false,serviceAccountsEnabled:false,redirectUris:[callback],webOrigins:[origin],defaultClientScopes:['profile','email'],attributes:{'pkce.code.challenge.method':'S256','id.token.signed.response.alg':'RS256'}},{clientId:spEntityId,enabled:true,protocol:'saml',publicClient:false,redirectUris:[samlCallback],attributes:{'saml.server.signature':'true','saml.assertion.signature':'true','saml.client.signature':'false','saml.signature.algorithm':'RSA_SHA256','saml.force.post.binding':'true','saml_name_id_format':'username','saml_force_name_id_format':'true','saml_assertion_consumer_url_post':samlCallback,'saml.authnstatement':'true','saml.encrypt':'false'},protocolMappers:[{name:'Stable subject',protocol:'saml',protocolMapper:'saml-user-attribute-mapper',consentRequired:false,config:{'user.attribute':'bb_subject','attribute.name':'bb_subject','attribute.nameformat':'Basic'}},{name:'Email',protocol:'saml',protocolMapper:'saml-user-attribute-mapper',consentRequired:false,config:{'user.attribute':'bb_email','attribute.name':'email','attribute.nameformat':'Basic'}}]}]}),{mode:0o644,flag:'wx'});
  stage='Keycloak container startup';
  docker(['pull',image],240000);
  const imageId=docker(['image','inspect','--format','{{.Id}}',image]).trim();assert.match(imageId,/^sha256:[a-f0-9]{64}$/);
  console.log('E02-W Keycloak image '+image+' '+imageId);
  docker(['run','--rm','-d','--name',container,'--cap-drop','ALL','--security-opt','no-new-privileges:true','--memory','1536m','-p','127.0.0.1:'+kcPort+':8443',
   '--mount','type=bind,source='+keyFile+',target=/tmp/brisabase-key.pem,readonly',
   '--mount','type=bind,source='+certFile+',target=/tmp/brisabase-cert.pem,readonly',
   '--mount','type=bind,source='+realmFile+',target=/opt/keycloak/data/import/realm.json,readonly',
   imageId,'start-dev','--http-enabled=false','--https-certificate-file=/tmp/brisabase-cert.pem','--https-certificate-key-file=/tmp/brisabase-key.pem','--hostname='+kcOrigin,'--import-realm'],120000);containerStarted=true;
  stage='live discovery and JWKS';
  const pinned=parseLocalOidcTrust(JSON.stringify(trust));
  let ready=false;
  for(let attempt=0;attempt<90;attempt++){
   try{const r=await requestLocalOidc(pinned,issuer+'/.well-known/openid-configuration');if(r.ok){const d=await r.json() as any;assert.equal(d.issuer,issuer);assert.equal(d.jwks_uri,trust.jwksUri);assert.equal(d.authorization_endpoint,trust.authorizationEndpoint);assert.equal(d.token_endpoint,trust.tokenEndpoint);assert.equal(d.userinfo_endpoint,trust.userinfoEndpoint);ready=true;break;}}catch{/* startup retry only */}
   await new Promise(r=>setTimeout(r,2000));
  }
  assert.ok(ready,'Keycloak discovery readiness');
  const jwks=await requestLocalOidc(pinned,trust.jwksUri);assert.equal(jwks.status,200);
  assert.ok((await jwks.json() as any).keys.some((k:any)=>k.kty==='RSA'&&k.use==='sig'&&k.alg==='RS256'));
  // Trust exactly the ephemeral public key, not all certificate errors.
  // Server-side exchanges still use the full verified CA and hostname checks.
  browser=await chromium.launch({headless:true,args:['--ignore-certificate-errors-spki-list='+spki]});
  async function login(address:string):Promise<{page:Page;ticket:string|null}>{
   const context=await browser!.newContext({ignoreHTTPSErrors:false});
   const page=await context.newPage();
   await page.goto(origin+'/enterprise/v1/sso/'+connection+'/start');
   assert.equal(new URL(page.url()).origin,kcOrigin);
   assert.equal(new URL(page.url()).searchParams.get('code_challenge_method'),'S256');
   assert.ok(new URL(page.url()).searchParams.get('nonce'));
   await page.locator('#username').fill(address);
   await page.locator('#password').fill(loginPassword);
   await Promise.all([page.waitForURL(url=>url.origin===origin,{timeout:30000}),page.locator('#kc-login').click()]);
   const url=new URL(page.url());
   return{page,ticket:url.searchParams.get('sso_ticket')};
  }
  stage='real browser authorization and subject binding';
  const unapproved=await login(otherEmail);assert.equal(unapproved.ticket,null);
  assert.equal(new URL(unapproved.page.url()).pathname,new URL(callback).pathname);
  assert.equal((await unapproved.page.locator('body').innerText()).includes('SSO_CALLBACK_FAILED'),true);
  await unapproved.page.context().close();
  const good=await login(email);assert.match(good.ticket||'',/^[a-f0-9]{64}$/);
  const page=good.page;
  const post=(path:string,body:unknown,token?:string)=>page.evaluate(async ({path,body,token})=>{
   const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
   return{status:r.status,body:await r.json()};
  },{path,body,token});
  const me=(token:string)=>page.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,token);
  stage='one-time ticket and real session lifecycle';
  const exchanges=await Promise.all([post('/api/admin/auth/sso/exchange',{ticket:good.ticket}),post('/api/admin/auth/sso/exchange',{ticket:good.ticket})]);
  assert.deepEqual(exchanges.map(x=>x.status).sort((a,b)=>a-b),[200,401]);
  const session=exchanges.find(x=>x.status===200)!.body;
  assert.equal(session.user.id,userId);assert.equal(session.user.role,'viewer');assert.equal(session.organization_id,org);
  assert.equal(await me(session.access_token),200);
  const refresh=await post('/api/admin/auth/refresh',{refresh_token:session.refresh_token});assert.equal(refresh.status,200);
  const renewed=refresh.body;assert.equal(await me(renewed.access_token),200);
  stage='live trust and privilege revocation';
  await pg.execute("UPDATE organization_members SET role='admin' WHERE organization_id=$1 AND user_id=$2",[org,userId]);
  assert.equal(await me(renewed.access_token),401);
  assert.equal((await post('/api/admin/auth/refresh',{refresh_token:renewed.refresh_token})).status,401);
  await pg.execute("UPDATE organization_members SET role='viewer' WHERE organization_id=$1 AND user_id=$2",[org,userId]);
  assert.equal(await me(renewed.access_token),401);
  await page.context().close();
  const fresh=await login(email);assert.match(fresh.ticket||'',/^[a-f0-9]{64}$/);
  const current=await fresh.page.evaluate(async ticket=>{
   const r=await fetch('/api/admin/auth/sso/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});
   return{status:r.status,body:await r.json()};
  },fresh.ticket);
  assert.equal(current.status,200);
  // Disable the configured connection and verify already-issued credentials
  // cannot continue or revive when the same connection is later restored.
  await engine.saveSso(ctx,{...input,id:connection,enabled:false});
  const status=await fresh.page.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,current.body.access_token);
  assert.equal(status,401);
  await engine.saveSso(ctx,{...input,id:connection,enabled:true});
  assert.equal(await fresh.page.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,current.body.access_token),401);
  await fresh.page.context().close();
  stage='JIT disabled and explicit authorization';
  const disabled=await login(jitEmail);assert.equal(disabled.ticket,null);await disabled.page.context().close();
  assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[jitId])).length,0);
  await assert.rejects(engine.saveSso(ctx,{...input,id:connection,jitProvisioning:true,defaultRole:'admin'}),/operator trust/);
  await engine.saveSso(ctx,{...input,id:connection,jitProvisioning:true,defaultRole:'viewer'});
  const unknown=await login(otherEmail);assert.equal(unknown.ticket,null);await unknown.page.context().close();
  await pg.execute("INSERT INTO users(id,email,name,status,role,mfa_enabled) VALUES($1,$2,'Existing account','active','viewer',false)",[existingId,collisionEmail]);
  const collision=await login(collisionEmail);assert.equal(collision.ticket,null);await collision.page.context().close();
  assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[collisionId])).length,0);
  assert.equal((await pg.query('SELECT id FROM organization_members WHERE user_id=$1',[existingId])).length,0);
  stage='JIT concurrent first login and viewer role';
  const jitLogins=await Promise.all([login(jitEmail),login(jitEmail)]);
  for(const item of jitLogins){
   assert.match(item.ticket||'',/^[a-f0-9]{64}$/);
   const result=await item.page.evaluate(async ticket=>{
    const r=await fetch('/api/admin/auth/sso/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});
    return{status:r.status,body:await r.json()};
   },item.ticket);
   assert.equal(result.status,200);assert.equal(result.body.user.id,jitId);assert.equal(result.body.user.role,'viewer');
   await item.page.context().close();
  }
  const rows=await pg.query<{role:string;password_hash:string|null;member_role:string}>('SELECT u.role,u.password_hash,m.role AS member_role FROM users u JOIN organization_members m ON m.user_id=u.id WHERE u.id=$1 AND m.organization_id=$2',[jitId,org]);
  assert.equal(rows.length,1);assert.equal(rows[0].role,'viewer');assert.equal(rows[0].member_role,'viewer');assert.equal(rows[0].password_hash,null);
  stage='privileged SSO MFA setup';
  const factor=generateTotpSecret().secret;
  await pg.execute("INSERT INTO users(id,email,name,status,role,mfa_enabled) VALUES($1,$2,'Privileged member','active','viewer',false)",[privilegedId,privilegedEmail]);
  await pg.execute("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES($1,$2,$3,'admin')",['mem_priv_'+suffix,org,privilegedId]);
  const unenrolled=await login(privilegedEmail);assert.equal(unenrolled.ticket,null);await unenrolled.page.context().close();
  await pg.execute("UPDATE users SET mfa_enabled=true,mfa_secret_encrypted=$2 WHERE id=$1",[privilegedId,encryptSecret(factor)]);
  async function exchangePrivileged(code?:string){
   const attempt=await login(privilegedEmail);assert.match(attempt.ticket||'',/^[a-f0-9]{64}$/);
   const result=await attempt.page.evaluate(async ({ticket,code})=>{
    const r=await fetch('/api/admin/auth/sso/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket,totp_code:code})});
    return {status:r.status,body:await r.json()};
   },{ticket:attempt.ticket,code});
   return{...result,page:attempt.page,ticket:attempt.ticket};
  }
  const missing=await exchangePrivileged();assert.equal(missing.status,401);assert.equal(missing.body.error.code,'MFA_REQUIRED');assert.equal(missing.body.access_token,undefined);await missing.page.context().close();
  const invalid=await exchangePrivileged('not-a-totp');assert.equal(invalid.status,401);assert.equal(invalid.body.access_token,undefined);await invalid.page.context().close();
  stage='privileged TOTP, scope and revocation';
  const proof=generateTotpCode(factor);
  const privileged=await exchangePrivileged(proof);assert.equal(privileged.status,200);assert.equal(privileged.body.user.id,privilegedId);assert.equal(privileged.body.user.role,'viewer');
  const privilegedToken=privileged.body.access_token;
  const probe=(pathname:string)=>privileged.page.evaluate(async ({pathname,token})=>(await fetch(pathname,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:'{}'})).status,{pathname,token:privilegedToken});
  assert.equal(await probe('/api/organizations/'+org+'/e02-mfa-probe'),200);
  assert.equal(await probe('/api/organizations/org_denied/e02-mfa-probe'),403);
  assert.equal(await probe('/api/e02-unscoped-probe'),403);
  const replay=await exchangePrivileged(proof);assert.equal(replay.status,401);assert.equal(replay.body.error.code,'INVALID_MFA_CODE');await replay.page.context().close();
  await pg.execute("UPDATE users SET mfa_secret_encrypted=$2 WHERE id=$1",[privilegedId,encryptSecret(generateTotpSecret().secret)]);
  assert.equal(await privileged.page.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,privilegedToken),401);
  await privileged.page.context().close();
  stage='mandatory SSO preflight and recovery';
  const secondFactor=generateTotpSecret().secret;
  await pg.execute("UPDATE users SET mfa_secret_encrypted=$2 WHERE id=$1",[privilegedId,encryptSecret(secondFactor)]);
  const active=await exchangePrivileged(generateTotpCode(secondFactor,1));assert.equal(active.status,200);
  const recoveryPage=await (await browser.newContext({ignoreHTTPSErrors:false})).newPage();await recoveryPage.goto(origin);
  const recoveryLogin=await recoveryPage.evaluate(async ({email,password,totp_code})=>{
   const r=await fetch('/api/admin/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,totp_code})});return{status:r.status,body:await r.json()};
  },{email:recoveryEmail,password:recoveryPassword,totp_code:generateTotpCode(recoveryFactor)});
  assert.equal(recoveryLogin.status,200);assert.ok(recoveryLogin.body.session_id);
  const recoveryCtx={...ctx,sessionId:recoveryLogin.body.session_id};
  await assert.rejects(engine.setPolicy(ctx,'enforce_sso',true),/recovery owner session/);
  await assert.rejects(engine.setPolicy({organizationId:org,userId:privilegedId,role:'admin',sessionId:active.body.session_id},'enforce_sso',true),/recovery owner session/);
  const viewerPassword=crypto.randomBytes(32).toString('hex')+'!Aa1';
  await pg.execute("UPDATE users SET password_hash=$2 WHERE id=$1",[userId,await hashPasswordAsync(viewerPassword)]);
  const passwordLogin=()=>recoveryPage.evaluate(async ({email,password})=>{
   const r=await fetch('/api/admin/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});return{status:r.status,body:await r.json()};
  },{email,password:viewerPassword});
  const beforePolicy=await passwordLogin();assert.equal(beforePolicy.status,200);
  await engine.setPolicy(recoveryCtx,'enforce_sso',true);
  assert.equal(await independentMandatorySsoBlocked(),false);
  const denied=await passwordLogin();assert.equal(denied.status,403);assert.equal(denied.body.error.code,'SSO_REQUIRED');
  assert.equal(await recoveryPage.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,beforePolicy.body.access_token),401);
  const ssoDuringPolicy=await login(email);assert.match(ssoDuringPolicy.ticket||'',/^[a-f0-9]{64}$/);
  const requiredLogin=await ssoDuringPolicy.page.evaluate(async ticket=>{
   const r=await fetch('/api/admin/auth/sso/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});return{status:r.status,body:await r.json()};
  },ssoDuringPolicy.ticket);
  assert.equal(requiredLogin.status,200);await ssoDuringPolicy.page.context().close();
  await assert.rejects(engine.setPolicy({organizationId:org,userId:privilegedId,role:'admin',sessionId:active.body.session_id},'enforce_sso',false),/recovery owner session/);
  await engine.saveSso(ctx,{...input,id:connection,enabled:false,jitProvisioning:true});
  assert.equal(await independentMandatorySsoBlocked(),false);
  const recoveryProbe=await recoveryPage.evaluate(async ({path,token})=>(await fetch(path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:'{}'})).status,{path:'/api/organizations/'+org+'/e02-mfa-probe',token:recoveryLogin.body.access_token});
  assert.equal(recoveryProbe,200);
  await engine.setPolicy(recoveryCtx,'enforce_sso',false);
  assert.equal((await passwordLogin()).status,200);
  await recoveryPage.context().close();await active.page.context().close();
  console.log('E02-Y privileged MFA and mandatory SSO assertions completed before native SAML.');
  stage='native SAML trust and signed assertions';
  await engine.saveSso(ctx,{...input,id:connection,enabled:true,jitProvisioning:true});
  const certResponse=await requestLocalOidc(pinned,trust.jwksUri);assert.equal(certResponse.status,200);
  const signingKeys=(await certResponse.json() as any).keys;
  const certificate=signingKeys.find((k:any)=>k.use==='sig'&&k.alg==='RS256'&&Array.isArray(k.x5c))?.x5c[0];
  assert.ok(typeof certificate==='string'&&/^[A-Za-z0-9+/=]+$/.test(certificate));
  const idpCert='-----BEGIN CERTIFICATE-----\n'+certificate.match(/.{1,64}/g)!.join('\n')+'\n-----END CERTIFICATE-----';
  process.env.BRISABASE_LOCAL_OIDC_TRUST=JSON.stringify({...trust,saml:{entryPoint:issuer+'/protocol/saml',idpIssuer:issuer,spEntityId,idpCert},identities:trust.identities.map(i=>({...i,samlSubject:i.subject}))});
  let previousAssertion='';
  async function samlLogin(address:string,mode:'valid'|'tampered'|'replay'='valid'){
   const context=await browser!.newContext({ignoreHTTPSErrors:false});
   const page=await context.newPage();
   await page.route(samlCallback,async route=>{
    const req=route.request();
    const headers=await req.allHeaders();
    const originStatus=headers.origin===kcOrigin?'expected':headers.origin==='null'?'null':headers.origin?'other':'absent';
    const data=new URLSearchParams(req.postData()||''),encoded=data.get('SAMLResponse')||'';
    console.log('E02-Y4 SAML browser callback: mode='+mode+' origin='+originStatus+' cookie='+(Boolean(headers.cookie?.includes('brisabase_local_saml=')))+' assertion='+Boolean(encoded));
    if(mode==='tampered'){
     const xml=Buffer.from(encoded,'base64').toString('utf8');
     assert.ok(xml.includes(subject),'signed subject fixture');
     data.set('SAMLResponse',Buffer.from(xml.replace(subject,otherSubject)).toString('base64'));
    }else if(mode==='replay'){assert.ok(previousAssertion);data.set('SAMLResponse',previousAssertion);}
    else if(address===email)previousAssertion=encoded;
    if(mode==='valid')await route.continue();else await route.continue({postData:data.toString()});
   });
   await page.goto(origin+'/enterprise/v1/sso/'+connection+'/saml/start');
   assert.equal(new URL(page.url()).origin,kcOrigin);
   await page.locator('#username').fill(address);await page.locator('#password').fill(loginPassword);
   await Promise.all([page.waitForURL(url=>url.origin===origin,{timeout:30000}),page.locator('#kc-login').click()]);
   return{page,ticket:new URL(page.url()).searchParams.get('sso_ticket')};
  }
  stage='native SAML tampered signature denial';const badSaml=await samlLogin(email,'tampered');assert.equal(badSaml.ticket,null);await badSaml.page.context().close();
  stage='native SAML unauthorized identity denial';const unknownSaml=await samlLogin(otherEmail);assert.equal(unknownSaml.ticket,null);await unknownSaml.page.context().close();
  stage='native SAML valid browser callback';const validSaml=await samlLogin(email);
  assert.match(validSaml.ticket||'',/^[a-f0-9]{64}$/,'Expected signed SAML callback to issue ticket; consult stage-only diagnostic.');
  const samlSession=await validSaml.page.evaluate(async ticket=>{
   const r=await fetch('/api/admin/auth/sso/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});return{status:r.status,body:await r.json()};
  },validSaml.ticket);
  assert.equal(samlSession.status,200);assert.equal(samlSession.body.user.id,userId);
  const samlMethod=(await pg.query<{auth_method:string}>('SELECT auth_method FROM admin_sessions WHERE id=$1',[samlSession.body.session_id]))[0]?.auth_method;
  assert.match(samlMethod||'',/^sso:local_saml:/);
  stage='native SAML replay denial';const replaySaml=await samlLogin(email,'replay');assert.equal(replaySaml.ticket,null);await replaySaml.page.context().close();
  await engine.saveSso(ctx,{...input,id:connection,enabled:false,jitProvisioning:true});
  assert.equal(await validSaml.page.evaluate(async token=>(await fetch('/api/admin/auth/me',{headers:{authorization:'Bearer '+token}})).status,samlSession.body.access_token),401);
  await validSaml.page.context().close();
  console.log('E02-Y native SAML: real Keycloak signed response and assertion, operator-pinned certificate, browser state, audience and request correlation, tamper and replay denial, mapped identity, session revocation: PASS');
  console.log('E02-Y mandatory local SSO: real MFA owner recovery, active privileged SSO preflight, password and existing session denial, normal SSO, restart guard with disabled IdP connection, recovery and policy removal: PASS');
  console.log('E02-Y privileged local OIDC: enrollment required, TOTP required, one-time factor proof, scoped admin authorization, cross-tenant and unscoped write denial, factor rotation revocation: PASS');
  console.log('E02-X restricted JIT: explicit subject, disabled denial, no email takeover, concurrent viewer creation, no password or privilege escalation: PASS');
  console.log('E02-W Keycloak real self-hosted IdP: HTTPS, real browser login, signed OIDC, PKCE/nonce, unknown identity denied, one-time ticket, refresh, privilege and connection revocation: PASS');
 }finally{
  try{await browser?.close();if(containerStarted){try{docker(['rm','-f',container]);}catch{/* --rm may already have removed it */}}}
  finally{
   try{if(pg&&initialized){if(connection)await pg.execute('DELETE FROM enterprise_sso_connections WHERE id=$1',[connection]);if(domainId)await pg.execute('DELETE FROM enterprise_domains WHERE id=$1',[domainId]);await pg.execute('DELETE FROM organizations WHERE id=$1',[org]);await pg.execute('DELETE FROM users WHERE id=ANY($1::varchar[])',[[userId,jitId,collisionId,existingId,privilegedId,recoveryId]]);}}
   finally{try{await redis?.close();await pg?.close();}finally{try{if(roleCreated){await owner.query('DROP OWNED BY '+role);await owner.query('DROP ROLE '+role);}}finally{try{if(ownerConnected)await owner.end();}finally{if(appServer)await close(appServer);rmSync(directory,{recursive:true,force:true});}}}}
  }
 }
}
main().catch(error=>{console.error('E02-W real Keycloak qualification failed at '+stage+':',error instanceof Error?error.message:'unknown error');process.exitCode=1;});
