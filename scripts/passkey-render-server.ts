import express from 'express';
import path from 'node:path';
import {rateLimit} from 'express-rate-limit';
import {config} from '../server/config';
import {postgres} from '../server/db/postgres';
import {redisClient} from '../server/redis';
import {realAuthRepository} from '../server/auth/realAuthRepository';
import {hashPasswordAsync} from '../server/auth/cryptoUtils';
import {realAuthRouter} from '../server/routes/realAuth';

const project='prj_android_lab',environment='env_android_lab',email='android@fixture.invalid';
const version=process.env.RENDER_GIT_COMMIT||'';
const origin=new URL(process.env.RENDER_EXTERNAL_URL||'');
const password=process.env.LAB_TEST_PASSWORD||'';
if(process.env.BRISABASE_DISPOSABLE_LAB!=='true'||process.env.RENDER!=='true'||config.testMode||origin.protocol!=='https:'||origin.hostname!==process.env.RENDER_EXTERNAL_HOSTNAME||!origin.hostname.endsWith('.onrender.com')||!/^[a-f0-9]{40}$/.test(version)||password.length<24)throw Error('Invalid isolated lab configuration');
for(const value of [config.databaseUrl,config.redisUrl])if(new URL(value).hostname!=='127.0.0.1')throw Error('Lab datastore must be isolated on loopback');
const routes=new Set([
 'POST /api/auth/login','POST /api/auth/logout','POST /api/auth/logout-all','POST /api/auth/refresh',
 'GET /api/auth/user','GET /api/auth/passkeys','POST /api/auth/passkeys/register/options','POST /api/auth/passkeys/register/verify',
 'POST /api/auth/passkeys/authenticate/options','POST /api/auth/passkeys/authenticate/verify'
]);
async function main(){
 await postgres.initialize();await redisClient.connect();
 await postgres.execute("INSERT INTO users(id,email,name,status,role) VALUES('usr_android_lab_owner','owner@fixture.invalid','No login','inactive','viewer')");
 await postgres.execute("INSERT INTO organizations(id,name,slug,owner_id) VALUES('org_android_lab','Android Lab','android-lab','usr_android_lab_owner')");
 await postgres.execute("INSERT INTO projects(id,organization_id,name,slug) VALUES($1,'org_android_lab','Android Lab','android-lab')",[project]);
 await postgres.execute("INSERT INTO project_environments(id,project_id,name,slug,type) VALUES($1,$2,'Test','test','development')",[environment,project]);
 await realAuthRepository.updateSettings(project,environment,{passkeys_enabled:true,allow_signups:false,require_mfa:false,require_email_verification:true,anonymous_auth_enabled:false,magic_link_enabled:false,email_otp_enabled:false,phone_otp_enabled:false});
 const user=await realAuthRepository.createUser({project_id:project,environment_id:environment,email,email_verified:true,display_name:'Android test',password_hash:await hashPasswordAsync(password),role:'user',status:'active',provider:'email',user_metadata:{},app_metadata:{}});
 await realAuthRepository.createIdentity({user_id:user.id,project_id:project,environment_id:environment,provider:'email',provider_user_id:user.id,provider_email:email});
 delete process.env.LAB_TEST_PASSWORD;
 const app=express();app.disable('x-powered-by');app.set('trust proxy',1);
 app.get('/healthz',async(_req,res)=>{try{await postgres.query('SELECT 1');await redisClient.get('lab:health');res.json({status:'ready',release:version,scope:'disposable-passkey-lab'});}catch{res.status(503).json({status:'unavailable'});}});
 app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=86400','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
  if(req.hostname!==origin.hostname||!req.secure)return res.status(403).end();
  next();
 });
 app.use(rateLimit({windowMs:60000,limit:120,standardHeaders:true,legacyHeaders:false}));
 const dist=path.join(process.cwd(),'dist','client');
 app.get('/',(_req,res)=>res.redirect(302,'/passkey-lab.html'));
 app.get('/passkey-lab.html',(_req,res)=>res.sendFile(path.join(dist,'passkey-lab.html')));
 app.get('/lab-config',(_req,res)=>res.json({project,environment,email,release:version}));
 app.use('/assets',express.static(path.join(dist,'assets'),{index:false,dotfiles:'deny',fallthrough:false}));
 app.use(express.json({limit:'128kb'}));
 app.use((req,res,next)=>{
  const key=req.method+' '+req.path;
  if(!routes.has(key)&&!(req.method==='DELETE'&&/^\/api\/auth\/passkeys\/[A-Za-z0-9_-]{1,96}$/.test(req.path)))return res.status(404).json({error:{code:'NOT_FOUND'}});
  if(req.method!=='GET'&&req.get('origin')!==origin.origin)return res.status(403).json({error:{code:'ORIGIN_DENIED'}});
  if(req.get('x-project-id')!==project||req.get('x-environment-id')!==environment)return res.status(403).json({error:{code:'SCOPE_DENIED'}});
  if(req.body?.project_id!==undefined&&req.body.project_id!==project||req.body?.environment_id!==undefined&&req.body.environment_id!==environment||req.body?.email!==undefined&&req.body.email!==email)return res.status(403).json({error:{code:'SCOPE_DENIED'}});
  next();
 });
 app.use(realAuthRouter);
 app.use((_req,res)=>res.status(404).json({error:{code:'NOT_FOUND'}}));
 app.listen(config.port,'0.0.0.0',()=>console.log('Disposable Passkey lab ready; release '+version));
}
main().catch(error=>{console.error('Passkey lab startup failed:',error instanceof Error?error.message:'unknown error');process.exit(1);});
