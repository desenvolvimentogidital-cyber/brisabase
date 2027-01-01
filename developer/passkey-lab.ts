import {BrisaBaseClient,BrisaBaseError,type BrisaBaseSession} from './sdk/client';
import './passkey-lab.css';

const input=(id:string)=>document.getElementById(id) as HTMLInputElement;
const button=(id:string)=>document.getElementById(id) as HTMLButtonElement;
const status=document.getElementById('status')!;
const support=document.getElementById('support')!;
const results=document.getElementById('results')!;
const ids=['login','register','logout','passkey','refresh','finish'] as const;
type Step=typeof ids[number];
type Result={step:Step;result:'pass'|'fail';at:string;code?:string};
const checks:Result[]=[];
let sdk:BrisaBaseClient|undefined,userId='',credentialId='',accountEmail='',stepIndex=0,busy=false;
const secure=globalThis.isSecureContext&&typeof PublicKeyCredential!=='undefined'&&Boolean(navigator.credentials);
support.textContent=secure?'Contexto seguro e WebAuthn disponíveis.':'WebAuthn indisponível. Abra em HTTPS válido no celular; HTTP em rede local não serve.';
function requireCheck(value:unknown,code:string):asserts value{if(!value)throw new Error(code);}
function safeCode(error:unknown):string{
  if(error instanceof BrisaBaseError&&error.code&&/^[A-Z0-9_]{1,80}$/.test(error.code))return error.code;
  if(error instanceof DOMException&&/^[A-Za-z]{1,80}$/.test(error.name))return error.name;
  if(error instanceof Error&&/^[A-Z0-9_]{1,80}$/.test(error.message))return error.message;
  return 'LAB_OPERATION_FAILED';
}
function render(){
  ids.forEach((id,i)=>button(id).disabled=!secure||busy||i!==stepIndex);
  for(const id of ['project','environment','email','mode','release','device'])input(id).disabled=busy||stepIndex!==0;
  input('password').disabled=busy||stepIndex!==0;
  button('report').disabled=busy;
}
function add(step:Step,result:'pass'|'fail',code?:string){
  checks.push({step,result,at:new Date().toISOString(),...(code?{code}:{})});
  const li=document.createElement('li');li.className=result;
  li.textContent=step+': '+(result==='pass'?'APROVADO':'FALHA — '+code);
  results.append(li);
}
async function run(step:Step,operation:()=>Promise<void>){
  if(busy||ids[stepIndex]!==step||!secure)return;
  busy=true;render();status.textContent='Executando '+step+'...';
  try{await operation();add(step,'pass');stepIndex++;status.textContent=stepIndex===ids.length?'Fluxo concluído. Salve o relatório.':'Etapa aprovada. Continue.';}
  catch(error){const code=safeCode(error);add(step,'fail',code);status.textContent='Falha: '+code+'. Consulte o relatório. Não prossiga se o ambiente não for de teste.';}
  finally{busy=false;render();}
}
function current(){if(!sdk)throw new Error('SDK_NOT_INITIALIZED');return sdk;}
function activeSession():BrisaBaseSession{const session=current().getSession();requireCheck(session?.accessToken&&session.refreshToken,'SESSION_MISSING');return session!;}
async function checkRevoked(session:BrisaBaseSession){
  const headers={'x-project-id':input('project').value.trim(),'x-environment-id':input('environment').value.trim()};
  const access=await fetch('/api/auth/user',{headers:{...headers,authorization:'Bearer '+session.accessToken},credentials:'omit',redirect:'error',cache:'no-store'});
  requireCheck(access.status===401,'REVOKED_ACCESS_NOT_DENIED');
  const refresh=await fetch('/api/auth/refresh',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({refresh_token:session.refreshToken}),credentials:'omit',redirect:'error',cache:'no-store'});
  requireCheck(refresh.status===401,'REVOKED_REFRESH_NOT_DENIED');
}
button('login').onclick=()=>void run('login',async()=>{
  const projectId=input('project').value.trim(),environmentId=input('environment').value.trim();
  accountEmail=input('email').value.trim();const password=input('password').value;
  requireCheck(projectId&&environmentId&&accountEmail&&password,'INPUT_REQUIRED');
  requireCheck(/^[a-f0-9]{40}$/i.test(input('release').value.trim()),'RELEASE_SHA_REQUIRED');
  if((input('mode').value==='physical-android'))requireCheck(location.protocol==='https:','PHYSICAL_ANDROID_REQUIRES_HTTPS');
  input('password').value='';
  sdk=new BrisaBaseClient({url:location.origin,projectId,environmentId});
  const result=await sdk.auth.signIn({email:accountEmail,password});
  requireCheck(typeof result?.user?.id==='string','USER_MISSING');
  userId=result.user.id;activeSession();
  const profile=await sdk.auth.getUser() as {id?:string};
  requireCheck(profile.id===userId,'USER_SCOPE_MISMATCH');
});
button('register').onclick=()=>void run('register',async()=>{
  const result=await current().auth.registerPasskey('BrisaBase Lab '+new Date().toISOString()) as {passkey?:{id?:string}};
  requireCheck(typeof result.passkey?.id==='string','PASSKEY_MISSING');
  credentialId=result.passkey.id;
  requireCheck((await current().auth.listPasskeys()).some(p=>p.id===credentialId),'PASSKEY_NOT_LISTED');
});
button('logout').onclick=()=>void run('logout',async()=>{
  const old=activeSession();await current().auth.signOut();requireCheck(!current().getSession(),'SDK_SESSION_NOT_CLEARED');await checkRevoked(old);
});
button('passkey').onclick=()=>void run('passkey',async()=>{
  const result=await current().auth.signInWithPasskey(accountEmail);
  requireCheck(result?.user?.id===userId,'USER_SCOPE_MISMATCH');activeSession();
});
button('refresh').onclick=()=>void run('refresh',async()=>{
  const old=activeSession();await current().auth.refresh();const next=activeSession();
  requireCheck(old.refreshToken!==next.refreshToken,'REFRESH_NOT_ROTATED');
  const profile=await current().auth.getUser() as {id?:string};
  requireCheck(profile.id===userId,'USER_SCOPE_MISMATCH');
});
button('finish').onclick=()=>void run('finish',async()=>{
  requireCheck(credentialId,'LAB_PASSKEY_MISSING');await current().auth.deletePasskey(credentialId);
  requireCheck(!(await current().auth.listPasskeys()).some(p=>p.id===credentialId),'PASSKEY_STILL_LISTED');
  const old=activeSession();await current().auth.signOutAll();requireCheck(!current().getSession(),'SDK_SESSION_NOT_CLEARED');
  await checkRevoked(old);
});
button('report').onclick=()=>{
  const release=input('release').value.trim();
  const report={schema:'brisabase-passkey-lab-v1',release:/^[a-f0-9]{40}$/i.test(release)?release:'unrecorded',mode:input('mode').value==='physical-android'?'operator-declared-android':'virtual',device:input('device').value.slice(0,120),secureContext:secure,complete:stepIndex===ids.length,checks};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='brisabase-passkey-lab.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
render();

// Render-only convenience: the dedicated harness supplies public fixture
// identifiers and the exact running Git SHA. No password is returned.
if(location.hostname.endsWith('.onrender.com'))void fetch('/lab-config',{cache:'no-store',credentials:'omit',redirect:'error'}).then(async res=>{
 if(!res.ok)return;
 const data=await res.json();
 if(stepIndex!==0||busy)return;
 for(const [id,value] of Object.entries({project:data.project,environment:data.environment,email:data.email,release:data.release})){
  if(typeof value==='string')input(id).value=value;
 }
}).catch(()=>undefined);
