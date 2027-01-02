import crypto from 'node:crypto';
import { SAML,ValidateInResponseTo,type CacheProvider } from '@node-saml/node-saml';
import { DOMParser } from '@xmldom/xmldom';
import { config } from '../config';
import { postgres } from '../db/postgres';
import { redisClient } from '../redis';
import { generateRandomToken,hashToken } from '../auth/cryptoUtils';
import { localOidcTrust,assertLocalConnection,localActor,provisionLocalViewer,localProofMethod,localSessionValid,type LocalTrust } from './localOidc';

const TTL=300;
const DS='http://www.w3.org/2000/09/xmldsig#';
const PROTOCOL='urn:oasis:names:tc:SAML:2.0:protocol';
const ASSERTION='urn:oasis:names:tc:SAML:2.0:assertion';
export class LocalSamlRejection extends Error{
 constructor(readonly stage:'trust'|'connection'|'origin'|'state'|'xml'|'signature-or-protocol'|'identity'|'session'){super('Invalid or unauthorized local SAML response.');}
}
function denied(stage:LocalSamlRejection['stage']='trust'):never{throw new LocalSamlRejection(stage);}
export function localSamlOriginAllowed(origin:unknown):boolean{
 if(typeof origin!=='string')return false;
 const trust=localOidcTrust();if(!trust?.saml)return false;
 try{
  const idp=new URL(trust.saml.entryPoint),api=new URL(config.apiUrl);
  return api.protocol==='https:'&&idp.hostname===api.hostname&&origin===idp.origin&&new URL(trust.saml.spEntityId).origin===api.origin;
 }catch{return false;}
}
function samlTrust():LocalTrust & {saml:NonNullable<LocalTrust['saml']>}{
 const trust=localOidcTrust();if(!trust?.saml||!localSamlOriginAllowed(new URL(trust.saml.entryPoint).origin))return denied();
 const cert=new crypto.X509Certificate(trust.saml.idpCert),now=Date.now();
 if(Date.parse(cert.validFrom)>now||Date.parse(cert.validTo)<=now)return denied();
 return trust as LocalTrust & {saml:NonNullable<LocalTrust['saml']>};
}
async function connection(trust:LocalTrust,id:string){
 if(!/^sso_[a-z0-9]{1,32}$/.test(id))return denied('connection');
 const row=(await postgres.query<any>(`SELECT s.*,d.domain FROM enterprise_sso_connections s
 JOIN enterprise_domains d ON d.id=s.domain_id AND d.organization_id=s.organization_id
 WHERE s.id=$1 AND s.organization_id=$2 AND s.enabled=true AND d.status='verified'`,[id,trust.organizationId]))[0];
 if(!row)return denied('connection');assertLocalConnection(trust,row);return row;
}
function cacheProvider(trust:LocalTrust,id:string,state:string):CacheProvider{
 const ns='enterprise:saml:'+hashToken(trust.version+':'+id)+':';
 const requestId='_'+state;
 const requestKey=ns+'request:'+hashToken(requestId);
 const valid=(key:string|null)=>key===requestId;
 const consume=(key:string)=>valid(key)?redisClient.consume<string>(requestKey):Promise.resolve(null);
 return{
  async saveAsync(key,value){if(!valid(key))return denied();await redisClient.set(requestKey,value,TTL);return{value,createdAt:Date.now()};},
  getAsync:key=>valid(key)?redisClient.get<string>(requestKey):Promise.resolve(null),
  removeAsync:key=>key?consume(key):Promise.resolve(null),
  consumeAsync:consume,
  async saveIfAbsentAsync(key,_value,expiresAtMs){
   const ttl=Math.ceil((expiresAtMs-Date.now())/1000);
   if(typeof key!=='string'||key.length>4096||!Number.isSafeInteger(ttl)||ttl<1||ttl>TTL)return false;
   return redisClient.claimOnce(ns+'assertion:'+hashToken(key),ttl);
  }
 };
}
function service(trust:ReturnType<typeof samlTrust>,id:string,state:string){
 const callbackUrl=new URL('/enterprise/v1/sso/'+id+'/saml/callback',config.apiUrl).href;
 return new SAML({
  issuer:trust.saml.spEntityId,idpIssuer:trust.saml.idpIssuer,audience:trust.saml.spEntityId,entryPoint:trust.saml.entryPoint,callbackUrl,idpCert:trust.saml.idpCert,
  wantAuthnResponseSigned:true,wantAssertionsSigned:true,signatureAlgorithm:'sha256',digestAlgorithm:'sha256',
  validateInResponseTo:ValidateInResponseTo.always,rejectReplayedAssertions:true,requestIdExpirationPeriodMs:TTL*1000,maxAssertionAgeMs:TTL*1000,acceptedClockSkewMs:0,
  cacheProvider:cacheProvider(trust,id,state),generateUniqueId:()=>'_'+state,disableRequestedAuthnContext:true,forceAuthn:true
 });
}
/** Additional conservative algorithm/shape restrictions. The maintained
 * Node-SAML library still verifies both signatures and all protocol fields;
 * no identity data is extracted from this preflight parse. */
function checkXml(encoded:unknown,callbackUrl:string,requestId:string):string{
 if(typeof encoded!=='string'||encoded.length<16||encoded.length>262144||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return denied('xml');
 const buffer=Buffer.from(encoded,'base64');if(buffer.toString('base64')!==encoded)return denied('xml');
 const xml=buffer.toString('utf8');if(/<!DOCTYPE|<!ENTITY/i.test(xml))return denied('xml');
 const doc=new DOMParser({errorHandler:{warning:()=>denied('xml'),error:()=>denied('xml'),fatalError:()=>denied('xml')}}).parseFromString(xml,'application/xml');
 const root=doc.documentElement;
 if(root.namespaceURI!==PROTOCOL||root.localName!=='Response'||doc.getElementsByTagNameNS(ASSERTION,'Assertion').length!==1||doc.getElementsByTagNameNS(DS,'Signature').length!==2)return denied('xml');
 for(const [tag,algorithm] of [['SignatureMethod','http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'],['DigestMethod','http://www.w3.org/2001/04/xmlenc#sha256']]){
  const list=doc.getElementsByTagNameNS(DS,tag);if(list.length!==2)return denied('xml');
  for(let i=0;i<list.length;i++)if(list.item(i)?.getAttribute('Algorithm')!==algorithm)return denied('xml');
 }
 // Reject a mismatched destination even when the library only warns.
 // This is a denial-only preflight; the same document must still pass
 // cryptographic validation of both signatures.
 if(root.getAttribute('Destination')!==callbackUrl||root.getAttribute('InResponseTo')!==requestId)return denied('xml');
 const confirmations=doc.getElementsByTagNameNS(ASSERTION,'SubjectConfirmationData');
 if(confirmations.length!==1||confirmations.item(0)?.getAttribute('Recipient')!==callbackUrl||confirmations.item(0)?.getAttribute('InResponseTo')!==requestId)return denied('xml');
 return encoded;
}
export async function startLocalSaml(id:string):Promise<{url:string;state:string}>{
 const trust=samlTrust(),row=await connection(trust,id),state=generateRandomToken(32);
 const url=new URL(await service(trust,id,state).getAuthorizeUrlAsync(state,{}));
 if(url.origin!==new URL(trust.saml.entryPoint).origin||url.pathname!==new URL(trust.saml.entryPoint).pathname)return denied();
 await redisClient.set('enterprise:saml:state:'+hashToken(state),{id,trustVersion:trust.version,connectionVersion:new Date(row.updated_at).toISOString()},TTL);
 return{url:url.href,state};
}
export async function finishLocalSaml(id:string,input:{state:unknown;response:unknown;origin:unknown}):Promise<{ticket:string;redirect:string}>{
 const trust=samlTrust();
 if(!localSamlOriginAllowed(input.origin))return denied('origin');
 if(typeof input.state!=='string'||!/^[a-f0-9]{64}$/.test(input.state))return denied('state');
 const stored=await redisClient.consume<{id:string;trustVersion:string;connectionVersion:string}>('enterprise:saml:state:'+hashToken(input.state));
 const row=await connection(trust,id);
 if(!stored||stored.id!==id||stored.trustVersion!==trust.version||stored.connectionVersion!==new Date(row.updated_at).toISOString())return denied('state');
 const callbackUrl=new URL('/enterprise/v1/sso/'+id+'/saml/callback',config.apiUrl).href;
 const samlResponse=checkXml(input.response,callbackUrl,'_'+input.state);
 const {profile,loggedOut}=await service(trust,id,input.state).validatePostResponseAsync({SAMLResponse:samlResponse}).catch(()=>denied('signature-or-protocol'));
 if(loggedOut||!profile||profile.issuer!==trust.saml.idpIssuer||typeof profile.nameID!=='string'||!profile.nameID)return denied('identity');
 const attrs=profile.attributes;
 if(!attrs||typeof attrs!=='object'||Array.isArray(attrs))return denied('identity');
 const attributes=attrs as Record<string,unknown>;
 if(!Object.hasOwn(attributes,'bb_subject')||!Object.hasOwn(attributes,'email')||typeof attributes.bb_subject!=='string'||typeof attributes.email!=='string')return denied('identity');
 const binding=trust.identities.find(i=>i.samlSubject===attributes.bb_subject&&i.email===attributes.email);
 if(!binding)return denied('identity');
 const userId=await localActor(trust,binding.subject,binding.email)||await provisionLocalViewer(trust,row,binding.subject,binding.email,binding.email);
 if(!userId)return denied('identity');
 const method=await localProofMethod(trust,row,userId,'saml');
 if(!await localSessionValid(userId,trust.organizationId,method))return denied('session');
 const ticket=generateRandomToken(32);
 await redisClient.set('enterprise:sso:ticket:'+hashToken(ticket),{userId,organizationId:trust.organizationId,authMethod:method,connectionId:id,connectionVersion:stored.connectionVersion},120);
 return{ticket,redirect:new URL('/?sso=success',config.appUrl).href};
}
