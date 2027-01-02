import crypto from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import net from 'node:net';
import { config } from '../config';
import { postgres } from '../db/postgres';
import { assertExternalProviderAllowed } from '../security/externalProviderPolicy';

type Binding={subject:string;userId:string;email:string;provision?:boolean;privileged?:boolean;samlSubject?:string};
export type LocalTrust={organizationId:string;domain:string;issuer:string;authorizationEndpoint:string;tokenEndpoint:string;userinfoEndpoint:string;jwksUri:string;clientId:string;ip:string;caPem:string;identities:Binding[];recoveryUserId?:string;saml?:{entryPoint:string;idpIssuer:string;spEntityId:string;idpCert:string};version:string};
type Trust=LocalTrust;
function invalid():never{throw new Error('Invalid operator local OIDC trust configuration.');}
function bounded(value:unknown,max=1000):string{if(typeof value!=='string'||!value||value.length>max)return invalid();return value;}
function endpoint(value:unknown):URL{
 const url=new URL(bounded(value));
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||net.isIP(url.hostname)||!url.hostname)return invalid();
 return url;
}
function internalIPv4(ip:string):boolean{
 if(net.isIP(ip)!==4)return false;
 const [a,b]=ip.split('.').map(Number);return a===127||a===10||a===172&&b>=16&&b<=31||a===192&&b===168;
}
export function parseLocalOidcTrust(raw:string):Trust{
 if(!raw||raw.length>131072)return invalid();
 const data=JSON.parse(raw);
 if(!data||typeof data!=='object'||Array.isArray(data))return invalid();
 const organizationId=bounded(data.organizationId,64),domain=bounded(data.domain,253),clientId=bounded(data.clientId,255),ip=bounded(data.ip,15),caPem=bounded(data.caPem,65536);
 if(!/^[A-Za-z0-9_-]+$/.test(organizationId)||!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(domain)||!internalIPv4(ip))return invalid();
 const issuer=endpoint(data.issuer);
 const urls=[data.authorizationEndpoint,data.tokenEndpoint,data.userinfoEndpoint,data.jwksUri].map(endpoint);
 if(urls.some(u=>u.origin!==issuer.origin)||new Set(urls.map(u=>u.href)).size!==4)return invalid();
 const discovery=endpoint(issuer.href.replace(/\/$/,'')+'/.well-known/openid-configuration');
 if(urls.some(u=>u.href===discovery.href))return invalid();
 tls.createSecureContext({ca:caPem});
 if(!Array.isArray(data.identities)||data.identities.length<1||data.identities.length>1000)return invalid();
 const identities:Binding[]=data.identities.map((entry:unknown)=>{
  if(!entry||typeof entry!=='object')return invalid();
  const row=entry as Record<string,unknown>,subject=bounded(row.subject,255),userId=bounded(row.userId,64),email=bounded(row.email,254);
  if(!/^[A-Za-z0-9_-]+$/.test(userId)||email!==email.toLowerCase()||!/^[^\s@]+@[^\s@]+$/.test(email)||email.split('@')[1]!==domain)return invalid();
  if(row.provision!==undefined&&typeof row.provision!=='boolean')return invalid();
  if(row.privileged!==undefined&&typeof row.privileged!=='boolean')return invalid();
  if(row.privileged===true&&row.provision===true)return invalid();
  const samlSubject=row.samlSubject===undefined?undefined:bounded(row.samlSubject,255);
  return{subject,userId,email,...(row.provision===true?{provision:true}:{}),...(row.privileged===true?{privileged:true}:{}),...(samlSubject?{samlSubject}:{})};
 });
 for(const field of ['subject','userId','email'] as const)if(new Set(identities.map(i=>i[field])).size!==identities.length)return invalid();
 const recoveryUserId=data.recoveryUserId===undefined?undefined:bounded(data.recoveryUserId,64);
 if(recoveryUserId&&(!/^[A-Za-z0-9_-]+$/.test(recoveryUserId)||identities.some(i=>i.userId===recoveryUserId)))return invalid();
 const mapped=identities.filter(i=>i.samlSubject!==undefined).map(i=>i.samlSubject);
 if(new Set(mapped).size!==mapped.length)return invalid();
 let saml:Trust['saml'];
 if(data.saml!==undefined){
  if(!data.saml||typeof data.saml!=='object'||Array.isArray(data.saml)||!mapped.length)return invalid();
  const entryPoint=endpoint(data.saml.entryPoint),idpIssuer=bounded(data.saml.idpIssuer),spEntityId=endpoint(data.saml.spEntityId),idpCert=bounded(data.saml.idpCert,32768);
  if(entryPoint.origin!==issuer.origin||idpIssuer!==data.issuer)return invalid();
  const cert=new crypto.X509Certificate(idpCert);
  if(cert.publicKey.asymmetricKeyType!=='rsa'||(cert.publicKey.asymmetricKeyDetails?.modulusLength||0)<2048)return invalid();
  saml={entryPoint:entryPoint.href,idpIssuer,spEntityId:spEntityId.href,idpCert};
 }else if(mapped.length)return invalid();
 const trust={organizationId,domain,...(recoveryUserId?{recoveryUserId}:{}),...(saml?{saml}:{}),issuer:bounded(data.issuer),authorizationEndpoint:urls[0].href,tokenEndpoint:urls[1].href,userinfoEndpoint:urls[2].href,jwksUri:urls[3].href,clientId,ip,caPem,identities};
 return{...trust,version:crypto.createHash('sha256').update(JSON.stringify(trust)).digest('hex')};
}
export function localOidcTrust():Trust|null{
 if(config.externalProviderProfile!=='independent')return null;
 const raw=process.env.BRISABASE_LOCAL_OIDC_TRUST;
 return raw?parseLocalOidcTrust(raw):null;
}
export function assertSsoAvailable():Trust|null{
 const trust=localOidcTrust();if(!trust)assertExternalProviderAllowed(config.externalProviderProfile,'enterprise-sso');return trust;
}
export function assertLocalConnection(trust:Trust,row:any):void{
 if(row.protocol!=='oidc'||row.organization_id!==trust.organizationId||row.domain!==trust.domain||row.issuer!==trust.issuer||row.client_id!==trust.clientId||
 row.authorization_endpoint!==trust.authorizationEndpoint||row.token_endpoint!==trust.tokenEndpoint||row.userinfo_endpoint!==trust.userinfoEndpoint||row.enforced||(row.jit_provisioning&&(!trust.identities.some(i=>i.provision===true)||row.default_role!=='viewer')))throw new Error('Local OIDC connection does not match operator trust.');
}
export function localMethod(trust:Trust,row:{id:string;updated_at:string},factor?:string,protocol:'oidc'|'saml'='oidc'):string{
 if(!/^sso_[a-z0-9]{1,32}$/.test(row.id))throw new Error('Invalid local SSO connection ID.');
 const version=crypto.createHash('sha256').update(trust.version+':'+new Date(row.updated_at).toISOString()+(factor?':mfa:'+factor:'')).digest('hex').slice(0,12);
 return 'sso:local_'+protocol+':'+row.id+':'+version+(factor?':mfa':'');
}
export function isLocalSso(method:unknown):boolean{return typeof method==='string'&&(method.startsWith('sso:local_oidc:')||method.startsWith('sso:local_saml:'));}
export function isPrivilegedLocalSso(method:unknown):boolean{return isLocalSso(method)&&String(method).endsWith(':mfa');}
export async function localActor(trust:Trust,subject:string,email:string):Promise<string|null>{
 const binding=trust.identities.find(i=>i.subject===subject&&i.email===email);
 if(!binding)return null;
 const row=(await postgres.query<{id:string}>(`SELECT u.id FROM users u JOIN organization_members m ON m.user_id=u.id
  WHERE u.id=$1 AND u.email=$2 AND u.status='active' AND u.role='viewer'
  AND m.organization_id=$3 AND (($4::boolean=false AND m.role='viewer' AND u.mfa_enabled=false) OR ($4::boolean=true AND m.role='admin' AND u.mfa_enabled=true AND u.mfa_secret_encrypted IS NOT NULL))
  AND NOT EXISTS(SELECT 1 FROM organization_members other WHERE other.user_id=u.id AND other.organization_id<>$3)
  AND NOT EXISTS(SELECT 1 FROM organizations o WHERE o.owner_id=u.id)
  AND ($4::boolean=true OR NOT EXISTS(SELECT 1 FROM enterprise_policies p WHERE p.organization_id=$3 AND p.key='require_admin_mfa' AND (p.value='true'::jsonb OR p.value->'enabled'='true'::jsonb)))`,[binding.userId,binding.email,trust.organizationId,binding.privileged===true]))[0];
 return row?.id||null;
}
/** Bind privileged session version to the enrolled factor ciphertext.
 * A replaced or removed factor invalidates already-issued credentials. */
export async function localProofMethod(trust:Trust,row:{id:string;updated_at:string},userId:string,protocol:'oidc'|'saml'='oidc'):Promise<string>{
 const binding=trust.identities.find(i=>i.userId===userId);
 if(!binding||(protocol==='saml'&&(!trust.saml||!binding.samlSubject)))throw new Error('Local SSO identity is denied.');
 if(!binding.privileged)return localMethod(trust,row,undefined,protocol);
 const factor=(await postgres.query<{mfa_secret_encrypted:string}>(`SELECT mfa_secret_encrypted FROM users WHERE id=$1 AND mfa_enabled=true AND status='active'`,[userId]))[0]?.mfa_secret_encrypted;
 if(!factor)throw new Error('Local OIDC MFA enrollment is required.');
 return localMethod(trust,row,factor,protocol);
}
/** JIT is explicitly authorized per stable subject and never attaches a
 * pre-existing account or changes a role. Connection/domain locks serialize
 * provisioning with disable and configuration changes. */
export async function provisionLocalViewer(trust:Trust,connection:{id:string;updated_at:string},subject:string,email:string,name:string):Promise<string|null>{
 const binding=trust.identities.find(i=>i.subject===subject&&i.email===email&&i.provision===true);
 if(!binding)return null;
 await postgres.transaction(async client=>{
  const live=(await client.query<any>(`SELECT s.*,d.domain FROM enterprise_sso_connections s
   JOIN enterprise_domains d ON d.id=s.domain_id AND d.organization_id=s.organization_id
   WHERE s.id=$1 AND s.organization_id=$2 AND s.enabled=true AND d.status='verified' FOR UPDATE OF s,d`,[connection.id,trust.organizationId])).rows[0];
  if(!live||!live.jit_provisioning||new Date(live.updated_at).toISOString()!==new Date(connection.updated_at).toISOString())return;
  assertLocalConnection(trust,live);
  const blocked=(await client.query("SELECT 1 FROM enterprise_policies WHERE organization_id=$1 AND key='require_admin_mfa' AND (value='true'::jsonb OR value->'enabled'='true'::jsonb)",[trust.organizationId])).rowCount;
  if(blocked)return;
  const created=(await client.query<{id:string}>(`INSERT INTO users(id,email,name,status,role,mfa_enabled)
   VALUES($1,$2,$3,'active','viewer',false) ON CONFLICT DO NOTHING RETURNING id`,[binding.userId,binding.email,(name||binding.email).slice(0,255)])).rows[0];
  if(!created)return;
  await client.query("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES($1,$2,$3,'viewer')",['mem_'+crypto.randomBytes(16).toString('hex'),trust.organizationId,created.id]);
 });
 return localActor(trust,subject,email);
}
/** Local credentials remain bound to current trust, live connection and nonprivileged account. */
export async function localSessionValid(userId:string,organizationId:string|undefined,method:string):Promise<boolean>{
 const trust=localOidcTrust();if(!trust||organizationId!==trust.organizationId)return false;
 const match=/^sso:local_(oidc|saml):(sso_[a-z0-9]{1,32}):[a-f0-9]{12}(?::mfa)?$/.exec(method);if(!match)return false;
 const row=(await postgres.query<any>(`SELECT s.*,d.domain FROM enterprise_sso_connections s
 JOIN enterprise_domains d ON d.id=s.domain_id AND d.organization_id=s.organization_id AND d.status='verified'
 WHERE s.id=$1 AND s.organization_id=$2 AND s.enabled=true`,[match[2],organizationId]))[0];
 if(!row)return false;
 try{assertLocalConnection(trust,row);}catch{return false;}
 const identity=trust.identities.find(i=>i.userId===userId);
 if(!identity||await localActor(trust,identity.subject,identity.email)!==userId)return false;
 try{return await localProofMethod(trust,row,userId,match[1] as 'oidc'|'saml')===method;}catch{return false;}
}
type RecoveryActor={id:string;status:string;role:string;password_hash?:string;mfa_enabled:boolean;mfa_secret_encrypted?:string};
const RECOVERY_PREFIX='password:local_recovery:';
export function isLocalRecovery(method:unknown):boolean{return typeof method==='string'&&method.startsWith(RECOVERY_PREFIX);}
export function localRecoveryMethod(user:RecoveryActor):string|null{
 const trust=localOidcTrust();
 if(!trust?.recoveryUserId||user.id!==trust.recoveryUserId||user.status!=='active'||user.role!=='owner'||!user.password_hash||!user.mfa_enabled||!user.mfa_secret_encrypted)return null;
 return RECOVERY_PREFIX+crypto.createHash('sha256').update(trust.version+':'+user.mfa_secret_encrypted).digest('hex').slice(0,24);
}
async function recoveryActor(trust:Trust):Promise<RecoveryActor|null>{
 if(!trust.recoveryUserId)return null;
 return (await postgres.query<RecoveryActor>(`SELECT u.id,u.status,u.role,u.password_hash,u.mfa_enabled,u.mfa_secret_encrypted
 FROM users u JOIN organizations o ON o.owner_id=u.id WHERE o.id=$1 AND u.id=$2`,[trust.organizationId,trust.recoveryUserId]))[0]||null;
}
export async function localRecoveryValid(userId:string,method:string):Promise<boolean>{
 const trust=localOidcTrust();if(!trust?.recoveryUserId||userId!==trust.recoveryUserId)return false;
 const actor=await recoveryActor(trust);
 return Boolean(actor&&localRecoveryMethod(actor)===method);
}
function validLocalMandatoryShape(trust:Trust|null,org:string,value:any):boolean{
 return Boolean(trust?.recoveryUserId&&org===trust.organizationId&&value?.enabled===true&&value?.mode==='local_oidc'&&value?.recoveryUserId===trust.recoveryUserId);
}
const mandatoryValuePredicate="(value = 'true'::jsonb OR COALESCE(value->'enabled','false'::jsonb) NOT IN ('false'::jsonb,'null'::jsonb,'0'::jsonb,'\"\"'::jsonb))";
/** A mandatory local organization blocks password sessions for its members
 * globally, including unscoped routes. Owner recovery is the sole exception.
 * Denial is fail-closed if a persisted policy no longer matches trust. */
export async function localMandatorySessionAllowed(userId:string,organizationId:string|undefined,method:string):Promise<boolean>{
 if(config.externalProviderProfile!=='independent')return true;
 const rows=await postgres.query<{organization_id:string;value:any}>(`SELECT p.organization_id,p.value FROM enterprise_policies p
 JOIN organizations o ON o.id=p.organization_id
 WHERE p.key='enforce_sso' AND ${mandatoryValuePredicate}
 AND (o.owner_id=$1 OR EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=$1))`,[userId]);
 if(!rows.length)return true;
 const trust=localOidcTrust();
 if(rows.length!==1||!validLocalMandatoryShape(trust,rows[0].organization_id,rows[0].value))return false;
 if(isLocalRecovery(method))return localRecoveryValid(userId,method);
 return isLocalSso(method)&&organizationId===rows[0].organization_id&&await localSessionValid(userId,organizationId,method);
}
/** Refuse legacy or malformed mandatory policies at startup. A valid local
 * policy permits startup during IdP outage so MFA owner recovery stays usable. */
export async function independentMandatorySsoBlocked():Promise<boolean>{
 const forced=(await postgres.query<{blocked:boolean}>("SELECT EXISTS(SELECT 1 FROM enterprise_sso_connections WHERE enabled=true AND enforced=true) AS blocked"))[0];
 if(forced?.blocked!==false)return true;
 const rows=await postgres.query<{organization_id:string;value:any}>(`SELECT organization_id,value FROM enterprise_policies WHERE key='enforce_sso' AND ${mandatoryValuePredicate}`);
 if(!rows.length)return false;
 const trust=localOidcTrust();
 if(rows.length!==1||!validLocalMandatoryShape(trust,rows[0].organization_id,rows[0].value)||!trust)return true;
 const actor=await recoveryActor(trust);
 return !actor||!localRecoveryMethod(actor);
}
/** Activation and deactivation require a real password+MFA recovery session.
 * Activation additionally requires a current privileged SSO session, and every
 * existing non-owner member to have a live operator-approved identity. */
export async function prepareLocalMandatoryPolicy(trust:Trust,ctx:{organizationId:string;userId:string;role:string;sessionId?:string},enabled:boolean):Promise<any>{
 if(!trust.recoveryUserId||ctx.organizationId!==trust.organizationId||ctx.userId!==trust.recoveryUserId||ctx.role!=='owner'||!ctx.sessionId)throw new Error('Local mandatory SSO requires the designated recovery owner session.');
 const session=(await postgres.query<{auth_method:string}>(`SELECT auth_method FROM admin_sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>now()`,[ctx.sessionId,ctx.userId]))[0];
 if(!session||!isLocalRecovery(session.auth_method)||!await localRecoveryValid(ctx.userId,session.auth_method))throw new Error('Local mandatory SSO requires password and MFA recovery proof.');
 if(!enabled)return false;
 const members=await postgres.query<{id:string}>(`SELECT user_id AS id FROM organization_members WHERE organization_id=$1 AND user_id<>$2`,[ctx.organizationId,ctx.userId]);
 for(const member of members){
  const identity=trust.identities.find(i=>i.userId===member.id);
  if(!identity||await localActor(trust,identity.subject,identity.email)!==member.id)throw new Error('Every non-owner member must have an approved local SSO identity before enforcement.');
 }
 const candidates=await postgres.query<{user_id:string;auth_method:string}>(`SELECT user_id,auth_method FROM admin_sessions WHERE organization_id=$1 AND revoked_at IS NULL AND expires_at>now() AND last_seen_at>now()-interval '15 minutes' AND auth_method LIKE 'sso:local_oidc:%:mfa' LIMIT 100`,[ctx.organizationId]);
 let ready=false;
 for(const candidate of candidates){if(await localSessionValid(candidate.user_id,ctx.organizationId,candidate.auth_method)){ready=true;break;}}
 if(!ready)throw new Error('A recent valid privileged local SSO session is required before enforcement.');
 return{enabled:true,mode:'local_oidc',recoveryUserId:trust.recoveryUserId};
}
/** No DNS lookup, no redirect, no proxy, fixed operator IP, verified TLS name
 * and CA. Only exact discovery/token/userinfo/JWKS URLs are callable. */
export async function requestLocalOidc(trust:Trust,value:string,init:RequestInit={}):Promise<Response>{
 const url=endpoint(value);
 const discovery=new URL(trust.issuer.replace(/\/$/,'')+'/.well-known/openid-configuration').href;
 if(![discovery,trust.tokenEndpoint,trust.userinfoEndpoint,trust.jwksUri].includes(url.href))throw new Error('Local OIDC endpoint denied.');
 const method=init.method||'GET';
 if(method!==(url.href===trust.tokenEndpoint?'POST':'GET'))throw new Error('Local OIDC method denied.');
 const headers=new Headers(init.headers);const outgoing:Record<string,string>={host:url.host,accept:'application/json'};
 for(const key of ['content-type','authorization','accept']){const value=headers.get(key);if(value)outgoing[key]=value;}
 let body:string|undefined;
 if(method==='POST'){if(!(init.body instanceof URLSearchParams))throw new Error('Invalid local OIDC body.');body=init.body.toString();if(Buffer.byteLength(body)>65536)throw new Error('Local OIDC request too large.');outgoing['content-length']=String(Buffer.byteLength(body));}
 return new Promise<Response>((resolve,reject)=>{
  const request=https.request({hostname:trust.ip,port:Number(url.port||443),servername:url.hostname,path:url.pathname,method,headers:outgoing,ca:trust.caPem,rejectUnauthorized:true,checkServerIdentity:(_hostname,cert)=>tls.checkServerIdentity(url.hostname,cert),agent:false,signal:AbortSignal.timeout(15000)},response=>{
   const status=response.statusCode||500;if(status>=300&&status<400){response.destroy();reject(new Error('Local OIDC redirect denied.'));return;}
   const chunks:Buffer[]=[];let size=0;
   response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>262144){response.destroy(new Error('Local OIDC response too large.'));return;}chunks.push(chunk);});
   response.on('error',reject);response.on('aborted',()=>reject(new Error('Local OIDC response aborted.')));
   response.on('end',()=>resolve(new Response([204,205,304].includes(status)?null:new Uint8Array(Buffer.concat(chunks)),{status,headers:{'content-type':'application/json'}})));
  });
  request.on('error',reject);request.end(body);
 });
}
