import crypto from 'node:crypto';

type JsonObject=Record<string,unknown>;
type OidcRequest=(url:string,init?:RequestInit)=>Promise<Response>;
type OidcConnection={issuer:string;authorization_endpoint:string;token_endpoint:string;userinfo_endpoint:string;client_id:string};
function invalid(message:string):never{throw new Error('Invalid OIDC '+message);}
function object(value:unknown):JsonObject{
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid('JSON object');
  return value as JsonObject;
}
function string(value:unknown,max=4096):string{
  if(typeof value!=='string'||!value||value.length>max)return invalid('string');
  return value;
}
function decode(value:string):Buffer{
  if(!/^[A-Za-z0-9_-]+$/.test(value))return invalid('token encoding');
  const bytes=Buffer.from(value,'base64url');
  if(bytes.toString('base64url')!==value)return invalid('token encoding');
  return bytes;
}
function part(value:string):JsonObject{return object(JSON.parse(decode(value).toString('utf8')));}
function sameOriginEndpoint(value:unknown,issuer:URL):string{
  const url=new URL(string(value));
  if(url.origin!==issuer.origin||url.username||url.password||url.hash)return invalid('endpoint origin');
  return url.toString();
}
async function json(request:OidcRequest,url:string,init?:RequestInit):Promise<JsonObject>{
  const response=await request(url,init);
  if(!response.ok)return invalid('provider response');
  // The caller owns network policy. Bound the decoded response regardless of
  // Content-Length or chunked encoding; cancel oversized upstream bodies.
  const reader=response.body?.getReader();if(!reader)return invalid('empty response');
  let size=0;const chunks:Uint8Array[]=[];
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return invalid('response size');}chunks.push(value);}
  }finally{reader.releaseLock();}
  return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}
/** OIDC authorization-code proof. Production passes its HTTPS/SSRF-checked
 * transport; local tests supply a loopback-only transport without changing
 * server configuration or the independent profile guard. RS256 only. */
export async function exchangeOidcIdentity(connection:OidcConnection,input:{code:string;verifier:string;nonce:string;redirectUri:string;clientSecret:string},request:OidcRequest):Promise<{sub:string;email:string;name:string}>{
  const issuerText=string(connection.issuer);
  const issuer=new URL(issuerText);
  if(issuer.username||issuer.password||issuer.search||issuer.hash)return invalid('issuer');
  const clientId=string(connection.client_id,255),nonce=string(input.nonce,256);
  const discovery=await json(request,issuerText.replace(/\/$/,'')+'/.well-known/openid-configuration');
  if(discovery.issuer!==issuerText)return invalid('issuer discovery');
  const authorization=sameOriginEndpoint(discovery.authorization_endpoint,issuer);
  const tokenEndpoint=sameOriginEndpoint(discovery.token_endpoint,issuer);
  const userinfo=sameOriginEndpoint(discovery.userinfo_endpoint,issuer);
  const jwks=sameOriginEndpoint(discovery.jwks_uri,issuer);
  if(authorization!==new URL(connection.authorization_endpoint).toString()||tokenEndpoint!==new URL(connection.token_endpoint).toString()||userinfo!==new URL(connection.userinfo_endpoint).toString())return invalid('discovery endpoint mismatch');
  const token=await json(request,tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'authorization_code',code:string(input.code,8192),redirect_uri:input.redirectUri,client_id:clientId,client_secret:input.clientSecret,code_verifier:string(input.verifier,128)})});
  const accessToken=string(token.access_token,16384);
  const raw=string(token.id_token,32768),parts=raw.split('.');
  if(parts.length!==3)return invalid('ID token format');
  const header=part(parts[0]),claims=part(parts[1]);
  if(header.alg!=='RS256'||typeof header.kid!=='string'||!header.kid||header.kid.length>256||header.crit!==undefined||header.jku!==undefined||header.x5u!==undefined)return invalid('ID token algorithm or key');
  const keys=(await json(request,jwks)).keys;
  if(!Array.isArray(keys)||keys.length>100)return invalid('JWKS');
  const matching=keys.filter((key:unknown)=>key&&typeof key==='object'&&(key as JsonObject).kid===header.kid);
  if(matching.length!==1)return invalid('signing key');
  const key=object(matching[0]);
  if(key.kty!=='RSA'||(key.alg!==undefined&&key.alg!=='RS256')||(key.use!==undefined&&key.use!=='sig')||(key.key_ops!==undefined&&(!Array.isArray(key.key_ops)||!key.key_ops.includes('verify')))||key.d!==undefined)return invalid('RSA key use');
  const publicKey=crypto.createPublicKey({format:'jwk',key:{kty:'RSA',n:string(key.n,2048),e:string(key.e,32)}});
  const bits=publicKey.asymmetricKeyDetails?.modulusLength||0;
  if(bits<2048||bits>8192||!crypto.verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),publicKey,decode(parts[2])))return invalid('ID token signature');
  const now=Math.floor(Date.now()/1000);
  const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(claims.iss!==issuerText||!aud.length||aud.some(a=>typeof a!=='string')||!aud.includes(clientId)||(aud.length>1&&claims.azp!==clientId)||(claims.azp!==undefined&&claims.azp!==clientId)||claims.nonce!==nonce)return invalid('ID token issuer, audience or nonce');
  if(typeof claims.exp!=='number'||!Number.isSafeInteger(claims.exp)||claims.exp<=now||typeof claims.iat!=='number'||!Number.isSafeInteger(claims.iat)||claims.iat>now+60||claims.iat<now-600||(claims.nbf!==undefined&&(typeof claims.nbf!=='number'||!Number.isSafeInteger(claims.nbf)||claims.nbf>now)))return invalid('ID token time');
  const sub=string(claims.sub,255);
  if(claims.at_hash!==undefined){
    const expected=crypto.createHash('sha256').update(accessToken).digest().subarray(0,16).toString('base64url');
    if(claims.at_hash!==expected)return invalid('access token hash');
  }
  const profile=await json(request,userinfo,{headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'}});
  if(profile.sub!==sub||profile.email_verified!==true)return invalid('verified UserInfo subject');
  const email=string(profile.email,254).trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return invalid('email');
  return {sub,email,name:typeof profile.name==='string'?profile.name.slice(0,255):email};
}
