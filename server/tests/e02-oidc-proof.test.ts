import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer} from 'node:http';
import {exchangeOidcIdentity} from '../enterprise/oidcProof';

const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const other=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...keys.publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
const nonce=crypto.randomBytes(32).toString('hex');
const verifier=crypto.randomBytes(48).toString('hex');
const access='local-fixture-access',clientId='local-fixture-client';
let issuer='',mode='valid',tokenRequests=0;
const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
function token(){
  const now=Math.floor(Date.now()/1000);
  const header={alg:mode==='algorithm'?'HS256':'RS256',kid:'fixture-key'};
  const payload={iss:mode==='issuer'?issuer+'/wrong':issuer,sub:'fixture-subject',aud:mode==='audience'?'wrong-client':clientId,nonce:mode==='nonce'?'wrong':nonce,iat:now,exp:mode==='expired'?now-1:now+120,at_hash:mode==='hash'?'wrong':crypto.createHash('sha256').update(access).digest().subarray(0,16).toString('base64url')};
  const unsigned=encode(header)+'.'+encode(payload);
  return unsigned+'.'+crypto.sign('RSA-SHA256',Buffer.from(unsigned),mode==='signature'?other.privateKey:keys.privateKey).toString('base64url');
}
const server=createServer(async(req,res)=>{
  try{
    let value:unknown;
    if(req.url==='/.well-known/openid-configuration')value={issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:mode==='endpoint'?issuer+'/different':issuer+'/token',userinfo_endpoint:issuer+'/userinfo',jwks_uri:mode==='foreign'?'http://192.0.2.1/jwks':issuer+'/jwks'};
    else if(req.url==='/token'){
      tokenRequests++;
      assert.equal(req.method,'POST');
      const buffers:Buffer[]=[];for await(const b of req)buffers.push(Buffer.from(b));
      const form=new URLSearchParams(Buffer.concat(buffers).toString());
      assert.equal(form.get('code'),'one-time-fixture-code');assert.equal(form.get('code_verifier'),verifier);assert.equal(form.get('client_id'),clientId);
      assert.equal(form.get('grant_type'),'authorization_code');assert.equal(form.get('client_secret'),'disposable-secret');
      value={access_token:access,id_token:token()};
    }else if(req.url==='/jwks')value={keys:mode==='duplicate'?[jwk,jwk]:[jwk]};
    else if(req.url==='/userinfo'){
      assert.equal(req.headers.authorization,'Bearer '+access);
      value={sub:mode==='subject'?'other-subject':'fixture-subject',email:'member@fixture.invalid',email_verified:mode!=='unverified',name:'Fixture member'};
    }else{res.writeHead(404).end();return;}
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(value));
  }catch{res.writeHead(500).end();}
});
async function main(){
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const address=server.address();assert.ok(address&&typeof address!=='string');
    issuer='http://127.0.0.1:'+address.port;
    const connection={issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',userinfo_endpoint:issuer+'/userinfo',client_id:clientId};
    const input={code:'one-time-fixture-code',verifier,nonce,redirectUri:'http://127.0.0.1/callback',clientSecret:'disposable-secret'};
    const transport=(url:string,init?:RequestInit)=>{assert.equal(new URL(url).origin,issuer);return fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(5000)});};
    const execute=()=>exchangeOidcIdentity(connection,input,transport);
    assert.deepEqual(await execute(),{sub:'fixture-subject',email:'member@fixture.invalid',name:'Fixture member'});
    for(const negative of ['issuer','audience','nonce','expired','signature','algorithm','hash','subject','unverified','duplicate','endpoint','foreign']){
      mode=negative;
      const before=tokenRequests;
      await assert.rejects(execute,/Invalid OIDC/,'must reject '+negative);
      if(negative==='endpoint'||negative==='foreign')assert.equal(tokenRequests,before,'reject untrusted discovery before sending client secret');
    }
    console.log('E02-R local HTTP OIDC proof: RSA signature, discovery pinning, PKCE exchange, nonce, issuer/audience, expiry, at_hash, UserInfo subject and 12 negative cases: PASS');
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
}
main().catch(error=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1;});
