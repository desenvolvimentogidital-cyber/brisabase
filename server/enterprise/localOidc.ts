import crypto from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import net from 'node:net';
import { config } from '../config';
import { postgres } from '../db/postgres';
import { assertExternalProviderAllowed } from '../security/externalProviderPolicy';

type Binding={subject:string;userId:string;email:string;provision?:boolean;privileged?:boolean};
type Trust={organizationId:string;domain:string;issuer:string;authorizationEndpoint:string;tokenEndpoint:string;userinfoEndpoint:string;jwksUri:string;clientId:string;ip:string;caPem:string;identities:Binding[];version:string};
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
  return{subject,userId,email,...(row.provision===true?{provision:true}:{}),...(row.privileged===true?{privileged:true}:{})};
 });
 for(const field of ['subject','userId','email'] as const)if(new Set(identities.map(i=>i[field])).size!==identities.length)return invalid();
 const trust={organizationId,domain,issuer:bounded(data.issuer),authorizationEndpoint:urls[0].href,tokenEndpoint:urls[1].href,userinfoEndpoint:urls[2].href,jwksUri:urls[3].href,clientId,ip,caPem,identities};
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
export function localMethod(trust:Trust,row:{id:string;updated_at:string},factor?:string):string{
 if(!/^sso_[a-z0-9]{1,32}$/.test(row.id))throw new Error('Invalid local SSO connection ID.');
 const version=crypto.createHash('sha256').update(trust.version+':'+new Date(row.updated_at).toISOString()+(factor?':mfa:'+factor:'')).digest('hex').slice(0,12);
 return 'sso:local_oidc:'+row.id+':'+version+(factor?':mfa':'');
}
export function isLocalSso(method:unknown):boolean{return typeof method==='string'&&method.startsWith('sso:local_oidc:');}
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
export async function localProofMethod(trust:Trust,row:{id:string;updated_at:string},userId:string):Promise<string>{
 const binding=trust.identities.find(i=>i.userId===userId);
 if(!binding)throw new Error('Local OIDC identity is denied.');
 if(!binding.privileged)return localMethod(trust,row);
 const factor=(await postgres.query<{mfa_secret_encrypted:string}>(`SELECT mfa_secret_encrypted FROM users WHERE id=$1 AND mfa_enabled=true AND status='active'`,[userId]))[0]?.mfa_secret_encrypted;
 if(!factor)throw new Error('Local OIDC MFA enrollment is required.');
 return localMethod(trust,row,factor);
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
 const match=/^sso:local_oidc:(sso_[a-z0-9]{1,32}):[a-f0-9]{12}(?::mfa)?$/.exec(method);if(!match)return false;
 const row=(await postgres.query<any>(`SELECT s.*,d.domain FROM enterprise_sso_connections s
 JOIN enterprise_domains d ON d.id=s.domain_id AND d.organization_id=s.organization_id AND d.status='verified'
 WHERE s.id=$1 AND s.organization_id=$2 AND s.enabled=true`,[match[1],organizationId]))[0];
 if(!row)return false;
 try{assertLocalConnection(trust,row);}catch{return false;}
 const identity=trust.identities.find(i=>i.userId===userId);
 if(!identity||await localActor(trust,identity.subject,identity.email)!==userId)return false;
 try{return await localProofMethod(trust,row,userId)===method;}catch{return false;}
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
