import {test,expect} from '@playwright/test';
import crypto from 'node:crypto';
import {ensureReleaseScope} from './helpers/releaseAdmin';

test('E02-T Chromium WebAuthn registration, sign-in, one-time challenge and logout',async({page,context})=>{
 test.skip(process.env.BRISABASE_E02_BROWSER_PASSKEY!=='true','Disposable local release stack only.');
 const api=new URL(process.env.ADMIN_UI_URL||'');expect(api.protocol).toBe('http:');expect(api.hostname).toBe('127.0.0.1');
 const browserOrigin='http://localhost:'+api.port;
 const {session,scope}=await ensureReleaseScope(api.origin);
 const control={authorization:'Bearer '+session.access_token,'x-organization-id':scope.organizationId,'x-project-id':scope.projectId,'x-environment-id':scope.environmentId,'content-type':'application/json'};
 const users='/api/projects/'+scope.projectId+'/environments/'+scope.environmentId+'/auth/users';
 const email='browser-passkey-'+crypto.randomBytes(6).toString('hex')+'@fixture.invalid';
 const password='DisposableBrowserPasskey123!';
 const request=(path:string,init:RequestInit={})=>fetch(new URL(path,api),{...init,redirect:'error',signal:AbortSignal.timeout(10000)});
 const post=(path:string,data:unknown,token?:string)=>request(path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
 const body=async(r:Response,status:number)=>{expect(r.status,new URL(r.url).pathname).toBe(status);return r.json() as Promise<any>;};
 const cdp=await context.newCDPSession(page);
 let authenticatorId:string|undefined,userId:string|undefined;
 try{
  await cdp.send('WebAuthn.enable');
  const virtual=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  authenticatorId=virtual.authenticatorId;
  // Serve a minimal browser client at the configured localhost RP origin.
  // The real API, challenge persistence and cryptographic verification remain
  // on the disposable BrisaBase server; only the HTML harness is local.
  await page.route(browserOrigin+'/e02-passkey-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>WebAuthn fixture</title>'}));
  await page.goto(browserOrigin+'/e02-passkey-fixture');
  expect(await page.evaluate(()=>window.isSecureContext)).toBe(true);
  const user=await body(await request(users,{method:'POST',headers:control,body:JSON.stringify({email,password,role:'user',provider:'email'})}),201);userId=user.id;
  const login=await body(await post('/api/auth/login',{email,password,project_id:scope.projectId,environment_id:scope.environmentId}),200);
  const registration=await body(await post('/api/auth/passkeys/register/options',{},login.session.access_token),200);
  expect(registration.public_key.rp.id).toBe('localhost');
  const credential=await page.evaluate(async options=>{
   const decode=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
   const encode=(value:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const publicKey={...options,challenge:decode(options.challenge),user:{...options.user,id:decode(options.user.id)},excludeCredentials:(options.excludeCredentials||[]).map((c:any)=>({...c,id:decode(c.id)}))};
   const result=await navigator.credentials.create({publicKey}) as PublicKeyCredential|null;
   if(!result)throw Error('Browser did not return a credential');
   const response=result.response as AuthenticatorAttestationResponse;
   return {id:result.id,rawId:encode(result.rawId),response:{clientDataJSON:encode(response.clientDataJSON),attestationObject:encode(response.attestationObject),transports:response.getTransports()}};
  },registration.public_key);
  const registered=await body(await post('/api/auth/passkeys/register/verify',{flow_id:registration.flow_id,credential,device_name:'Chromium virtual platform authenticator'}),201);
  expect(registered.passkey.id).toBeTruthy();
  const options=await body(await post('/api/auth/passkeys/authenticate/options',{email,project_id:scope.projectId,environment_id:scope.environmentId}),200);
  const assertion=await page.evaluate(async options=>{
   const decode=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
   const encode=(value:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const publicKey={...options,challenge:decode(options.challenge),allowCredentials:(options.allowCredentials||[]).map((c:any)=>({...c,id:decode(c.id)}))};
   const result=await navigator.credentials.get({publicKey}) as PublicKeyCredential|null;
   if(!result)throw Error('Browser did not return an assertion');
   const response=result.response as AuthenticatorAssertionResponse;
   return {id:result.id,rawId:encode(result.rawId),response:{clientDataJSON:encode(response.clientDataJSON),authenticatorData:encode(response.authenticatorData),signature:encode(response.signature),userHandle:response.userHandle?encode(response.userHandle):null}};
  },options.public_key);
  const proof={flow_id:options.flow_id,credential:assertion};
  const signed=await body(await post('/api/auth/passkeys/authenticate/verify',proof),200);
  expect(signed.user.id).toBe(user.id);
  expect((await post('/api/auth/passkeys/authenticate/verify',proof)).status).toBe(400);
  expect((await post('/api/auth/logout-all',{},signed.session.access_token)).status).toBe(200);
  expect((await request('/api/auth/user',{headers:{authorization:'Bearer '+signed.session.access_token}})).status).toBe(401);
  expect((await post('/api/auth/refresh',{refresh_token:signed.session.refresh_token})).status).toBe(401);
 }finally{
  try{if(userId)expect((await request(users+'/'+userId,{method:'DELETE',headers:control})).status).toBe(204);}
  finally{if(authenticatorId)await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId});await cdp.detach();}
 }
});
