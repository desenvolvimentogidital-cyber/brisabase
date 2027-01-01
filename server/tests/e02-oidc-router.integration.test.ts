import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer,Server} from 'node:http';
import express from 'express';
import {Client} from 'pg';

// This harness runs only in the disposable legacy release job. No production
// environment option changes the default HTTPS transport or independent guard.
if(process.env.BRISABASE_E02_DISPOSABLE_OIDC!=='true')throw Error('Disposable OIDC qualification only.');
const api=new URL(process.env.BRISABASE_API_URL||'');
assert.equal(api.protocol,'http:');assert.equal(api.hostname,'127.0.0.1');
const pgPort=Number(process.env.BRISABASE_POSTGRES_PORT),redisPort=Number(process.env.BRISABASE_REDIS_PORT);
for(const port of [pgPort,redisPort])assert.ok(Number.isInteger(port)&&port>1024&&port<=65535);
const suffix=crypto.randomBytes(6).toString('hex'),org='org_local_1',domain='oidc-'+suffix+'.invalid',domainId='dom_'+suffix,connection='sso_'+suffix,email='member@'+domain;
const clientId='fixture-'+suffix,secret=crypto.randomBytes(32).toString('hex');
const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...keys.publicKey.export({format:'jwk'}),kid:'local-key',alg:'RS256',use:'sig'};
const codes=new Map<string,{nonce:string;challenge:string;redirect:string}>();
const tokens=new Set<string>();
let issuer='',callback='',mode='valid',exchanges=0;
const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
const digest=(value:string)=>crypto.createHash('sha256').update(value).digest('base64url');
const idp=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url||'/',issuer);
  let value:unknown;
  if(url.pathname==='/.well-known/openid-configuration')value={issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',userinfo_endpoint:issuer+'/userinfo',jwks_uri:issuer+'/jwks'};
  else if(url.pathname==='/authorize'){
   assert.equal(url.searchParams.get('client_id'),clientId);assert.equal(url.searchParams.get('redirect_uri'),callback);
   assert.equal(url.searchParams.get('response_type'),'code');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
   assert.ok(url.searchParams.get('scope')?.split(' ').includes('openid'));
   const nonce=url.searchParams.get('nonce'),challenge=url.searchParams.get('code_challenge'),state=url.searchParams.get('state');
   assert.match(nonce||'',/^[a-f0-9]{64}$/);assert.match(challenge||'',/^[A-Za-z0-9_-]{43}$/);assert.match(state||'',/^[a-f0-9]{64}$/);
   const code=crypto.randomBytes(24).toString('hex');codes.set(code,{nonce:nonce!,challenge:challenge!,redirect:callback});
   const redirect=new URL(callback);redirect.searchParams.set('state',state!);redirect.searchParams.set('code',code);
   res.writeHead(302,{location:redirect.toString()}).end();return;
  }else if(url.pathname==='/token'){
   assert.equal(req.method,'POST');const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
   const form=new URLSearchParams(Buffer.concat(chunks).toString());const code=form.get('code')||'',record=codes.get(code);codes.delete(code);
   assert.ok(record);assert.equal(form.get('grant_type'),'authorization_code');assert.equal(form.get('client_id'),clientId);assert.equal(form.get('client_secret'),secret);assert.equal(form.get('redirect_uri'),record.redirect);
   assert.equal(digest(form.get('code_verifier')||''),record.challenge);
   exchanges++;
   const access=crypto.randomBytes(24).toString('hex');tokens.add(access);
   const now=Math.floor(Date.now()/1000),head=encode({alg:'RS256',kid:jwk.kid}),body=encode({iss:issuer,sub:'local-'+suffix,aud:clientId,nonce:mode==='nonce'?'invalid':record.nonce,iat:now,exp:now+120,at_hash:crypto.createHash('sha256').update(access).digest().subarray(0,16).toString('base64url')});
   value={access_token:access,id_token:head+'.'+body+'.'+crypto.sign('RSA-SHA256',Buffer.from(head+'.'+body),keys.privateKey).toString('base64url')};
  }else if(url.pathname==='/jwks')value={keys:[jwk]};
  else if(url.pathname==='/userinfo'){
   assert.ok(tokens.has(String(req.headers.authorization||'').replace(/^Bearer /,'')));
   value={sub:'local-'+suffix,email,email_verified:mode!=='unverified',name:'Disposable OIDC member'};
  }else{res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(value));
 }catch{res.writeHead(400).end(JSON.stringify({error:'invalid_fixture_request'}));}
});
const routerServer=createServer();
async function listen(server:Server){await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const addr=server.address();assert.ok(addr&&typeof addr!=='string');return 'http://127.0.0.1:'+addr.port;}
async function close(server:Server){if(server.listening)await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
const request=(url:string|URL,init:RequestInit={})=>fetch(url,{...init,redirect:'manual',signal:AbortSignal.timeout(15000)});
const post=(path:string,body:unknown,token?:string)=>request(new URL(path,api),{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
async function expect(r:Response,status:number){assert.equal(r.status,status,'Unexpected HTTP status: '+new URL(r.url).pathname);return r;}
async function main(){
 let pg:typeof import('../db/postgres').postgres|undefined,redis:typeof import('../redis').redisClient|undefined;
 const role='e02_oidc_'+suffix,password=crypto.randomBytes(32).toString('hex');
 const owner=new Client({connectionString:'postgresql://brisabase:brisabase@127.0.0.1:'+pgPort+'/brisabase'});
 let ownerConnected=false,roleCreated=false,initialized=false;
 try{
  issuer=await listen(idp);const routerOrigin=await listen(routerServer);
  callback=routerOrigin+'/enterprise/v1/sso/'+connection+'/callback';
  // Provision a disposable restricted login through the fixture owner only.
  // The engine itself receives no owner or migration credentials.
  await owner.connect();ownerConnected=true;
  await owner.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+password+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS");roleCreated=true;
  await owner.query('GRANT CONNECT ON DATABASE brisabase TO '+role);
  await owner.query('GRANT USAGE ON SCHEMA public TO '+role);
  await owner.query('GRANT SELECT ON public.brisabase_schema_migrations TO '+role);
  await owner.query('GRANT SELECT,INSERT,UPDATE,DELETE ON public.enterprise_domains,public.enterprise_sso_connections,public.users,public.organization_members TO '+role);
  process.env.DATABASE_URL='postgresql://'+role+':'+password+'@127.0.0.1:'+pgPort+'/brisabase';
  delete process.env.DATABASE_MIGRATION_URL;
  process.env.BRISABASE_EXTERNAL_MIGRATIONS='true';process.env.DATABASE_SSL='false';
  process.env.REDIS_URL='redis://127.0.0.1:'+redisPort;
  process.env.AUTH_ENCRYPTION_KEY='brisabase-local-auth-encryption-with-at-least-thirty-two-bytes';
  process.env.APP_URL=api.origin;process.env.API_URL=routerOrigin;
  const {config}=await import('../config');assert.equal(config.externalProviderProfile,'legacy');assert.equal(config.testMode,true);
  pg=(await import('../db/postgres')).postgres;redis=(await import('../redis')).redisClient;
  await pg.initialize();initialized=true;
  assert.equal((await pg.query<{current_user:string}>('SELECT current_user'))[0].current_user,role);
  await assert.rejects(pg.execute('UPDATE public.brisabase_schema_migrations SET checksum=checksum WHERE false'),/permission denied/i);
  await redis.connect();assert.equal((await redis.healthCheck()).connected,true);
  const {encryptSecret}=await import('../auth/cryptoUtils');
  const {EnterpriseEngine}=await import('../enterprise/enterpriseEngine');
  const {createEnterprisePublicRouter}=await import('../routes/enterprise');
  class LocalEngine extends EnterpriseEngine{
   protected override async requestOidc(url:string,init?:RequestInit):Promise<Response>{assert.equal(new URL(url).origin,issuer);return fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(5000)});}
  }
  const app=express();app.use(express.json());app.use(createEnterprisePublicRouter(new LocalEngine()));routerServer.on('request',app);
  await pg.execute("INSERT INTO enterprise_domains(id,organization_id,domain,verification_token,status,verified_at) VALUES($1,$2,$3,$4,'verified',now())",[domainId,org,domain,suffix]);
  await pg.execute("INSERT INTO enterprise_sso_connections(id,organization_id,domain_id,name,protocol,issuer,authorization_endpoint,token_endpoint,userinfo_endpoint,client_id,client_secret_encrypted,enabled,jit_provisioning,default_role) VALUES($1,$2,$3,'Disposable OIDC fixture','oidc',$4,$5,$6,$7,$8,$9,true,true,'viewer')",[connection,org,domainId,issuer,issuer+'/authorize',issuer+'/token',issuer+'/userinfo',clientId,encryptSecret(secret)]);
  async function flow(){
   const start=await expect(await request(routerOrigin+'/enterprise/v1/sso/'+connection+'/start'),302);
   assert.equal(start.headers.get('cache-control'),'no-store');
   const authorize=new URL(start.headers.get('location')||'');assert.equal(authorize.origin,issuer);
   const auth=await expect(await request(authorize),302);const redirect=new URL(auth.headers.get('location')||'');assert.equal(redirect.origin,routerOrigin);
   return redirect;
  }
  mode='nonce';await expect(await request(await flow()),400);
  mode='unverified';await expect(await request(await flow()),400);
  mode='valid';
  const stale=await flow();await pg.execute('UPDATE enterprise_sso_connections SET updated_at=now() WHERE id=$1',[connection]);
  const before=exchanges;await expect(await request(stale),400);assert.equal(exchanges,before);
  const redirect=await flow(),beforeRace=exchanges;
  const results=await Promise.all([request(redirect),request(redirect)]);
  assert.deepEqual(results.map(r=>r.status).sort((a,b)=>a-b),[302,400]);assert.equal(exchanges,beforeRace+1);
  const success=results.find(r=>r.status===302)!;assert.equal(success.headers.get('referrer-policy'),'no-referrer');
  const target=new URL(success.headers.get('location')||'');assert.equal(target.origin,api.origin);
  const ticket=target.searchParams.get('sso_ticket');assert.match(ticket||'',/^[a-f0-9]{64}$/);
  const issued=await Promise.all([post('/api/admin/auth/sso/exchange',{ticket}),post('/api/admin/auth/sso/exchange',{ticket})]);
  assert.deepEqual(issued.map(r=>r.status).sort((a,b)=>a-b),[200,401]);
  const session=await issued.find(r=>r.status===200)!.json() as any;assert.equal(session.user.email,email);assert.equal(session.organization_id,org);
  await expect(await request(new URL('/api/admin/auth/me',api),{headers:{authorization:'Bearer '+session.access_token}}),200);
  const refreshed=await (await expect(await post('/api/admin/auth/refresh',{refresh_token:session.refresh_token}),200)).json() as any;
  await expect(await post('/api/admin/auth/logout-all',{},refreshed.access_token),200);
  await expect(await request(new URL('/api/admin/auth/me',api),{headers:{authorization:'Bearer '+refreshed.access_token}}),401);
  await expect(await post('/api/admin/auth/refresh',{refresh_token:refreshed.refresh_token}),401);
  console.log('E02-S real OIDC router + loopback IdP + PostgreSQL/Redis + running admin exchange: PKCE, nonce, verified identity, version, concurrent callback/ticket, refresh and revoke: PASS');
 }finally{
  try{if(pg&&initialized){await pg.execute('DELETE FROM enterprise_sso_connections WHERE id=$1 AND organization_id=$2',[connection,org]);await pg.execute('DELETE FROM enterprise_domains WHERE id=$1 AND organization_id=$2',[domainId,org]);await pg.execute('DELETE FROM users WHERE email=$1',[email]);}}
  finally{
   try{await redis?.close();await pg?.close();}
   finally{
    try{
     if(roleCreated){await owner.query('DROP OWNED BY '+role);await owner.query('DROP ROLE '+role);}
    }finally{
     try{if(ownerConnected)await owner.end();}
     finally{await close(routerServer);await close(idp);}
    }
   }
  }
 }
}
main().catch(error=>{console.error('E02-S OIDC qualification failed:',error instanceof Error?error.message:String(error));process.exitCode=1;});
