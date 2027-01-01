import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {WebSocket} from 'ws';

// Only the fixed, disposable release stack may opt into this fixture.
assert.equal(process.env.BRISABASE_CLOUD09_DISPOSABLE,'true');
const base=String(process.env.BRISABASE_API_URL||'');
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const projectId=process.env.BRISABASE_E2E_PROJECT_ID||'proj_local_1';
const environmentId=process.env.BRISABASE_E2E_ENVIRONMENT_ID||'env_proj_local_1_development';
assert.equal(projectId,'proj_local_1');assert.equal(environmentId,'env_proj_local_1_development');
const apiKey=process.env.BRISABASE_E2E_SERVICE_KEY||'bb_srv_local_development_only';
const service={'apikey':apiKey,'x-project-id':projectId,'x-environment-id':environmentId,'x-brisabase-service-bypass':'true','content-type':'application/json'};
const run=randomUUID().replace(/-/g,'').slice(0,12),table='mixed_'+run,bucket='mixed-'+run,slug='mixed-'+run;
const rounds=12,budget=5000;
const samples:Record<string,number[]>={},failures:string[]=[];
// Only controlled labels and HTTP status numbers enter release artifacts.
class FixtureFailure extends Error {}
function requireProof(condition:boolean,label:string):asserts condition{if(!condition)throw new FixtureFailure(label);}
async function call(path:string,status:number,headers:Record<string,string>,method='GET',body?:string,asText=false){
 const res=await fetch(base+path,{method,headers,body,signal:AbortSignal.timeout(20000)});
 const raw=await res.text();
 if(res.status!==status)throw new FixtureFailure('HTTP '+method+' expected '+status+', got '+res.status);
 return asText?raw:raw?JSON.parse(raw):null;
}
const json=(path:string,status:number,headers:Record<string,string>,method='GET',body?:unknown)=>call(path,status,headers,method,body===undefined?undefined:JSON.stringify(body));
async function measure(name:string,fn:()=>Promise<void>){
 const started=performance.now();
 try{await fn();}catch(e){failures.push(name+' round '+((samples[name]?.length??0)+1)+': '+(e instanceof FixtureFailure?e.message:e instanceof Error?e.name:'error'));}
 finally{(samples[name]??=[]).push(performance.now()-started);}
}
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
 const login=await json('/api/admin/auth/login',200,{'content-type':'application/json'},'POST',{email:'owner@brisabase.local',password:'SuperSecretSmokePassword123!'});
 const control={'authorization':'Bearer '+login.access_token,'x-organization-id':'org_local_1','x-project-id':projectId,'x-environment-id':environmentId,'content-type':'application/json'};
 await json('/api/database/tables',201,control,'POST',{name:table,columns:[{name:'id',type:'text',isPrimaryKey:true,isNullable:false},{name:'value',type:'text',isNullable:false}]});
 await json('/api/security/policies',201,control,'POST',{name:'Mixed '+run,resourceType:'table',resource:table,operation:'*',condition:'true'});
 await json('/api/storage/buckets',201,control,'POST',{name:bucket,versioningEnabled:false});
 const fn=await json('/api/functions',201,control,'POST',{name:'Mixed '+run,slug,access:'service',code:'export default async (req, ctx) => ({status:200,body:{value:req.body?.value}});'});
 await json('/api/functions/'+fn.id+'/deploy',200,control,'POST',{});
 // A one-argument handler receives context, not HTTP request. Prove the
 // documented two-argument invocation contract before measuring concurrency.
 const probe=await json('/functions/v1/'+slug,200,service,'POST',{value:'preflight-'+run});
 requireProof(probe?.value==='preflight-'+run,'Functions HTTP payload preflight mismatch');
 const site=await json('/api/hosting/sites',201,control,'POST',{name:'Mixed '+run,slug});
 const html='<!doctype html><html><body>Mixed '+run+'</body></html>';
 const deployed=await json('/api/hosting/sites/'+site.id+'/deployments',201,control,'POST',{files:[{path:'index.html',contentBase64:Buffer.from(html).toString('base64'),mimeType:'text/html'}]});
 assert.equal(deployed.status,'active');
 // Public signup is exercised by the preceding Auth gates and shares a
 // five-attempt IP budget across the disposable stack. Provision only this
 // isolated fixture through the scoped, authenticated management API; never
 // reset the public limiter or bypass login/MFA. The data-plane login and
 // identity checks below remain real.
 const email='mixed-'+run+'@brisabase.local',password='Mixed-'+randomUUID()+'-Aa1!';
 const created=await json('/api/projects/'+projectId+'/environments/'+environmentId+'/auth/users',201,control,'POST',{email,password,role:'user',provider:'email'});
 assert.ok(created?.id,'Scoped fixture account must be created');
 const signup=await json('/api/auth/login',200,{'content-type':'application/json'},'POST',{email,password,project_id:projectId,environment_id:environmentId});
 assert.ok(signup.session?.access_token&&signup.user?.id===created.id,'Data-plane login must return the provisioned identity');
 const userHeaders={'authorization':'Bearer '+signup.session.access_token};
 const socket=new WebSocket(base.replace(/^http/,'ws')+'/realtime/v1/websocket',{handshakeTimeout:10000});
 const frames:any[]=[];
 socket.on('message',raw=>{try{if(frames.length<1000)frames.push(JSON.parse(raw.toString()));}catch{/* invalid frame cannot satisfy assertion */}});
 socket.on('error',()=>undefined);
 const waitFrame=async(predicate:(f:any)=>boolean)=>{
  const deadline=Date.now()+12000;
  while(Date.now()<deadline){const index=frames.findIndex(predicate);if(index>=0)return frames.splice(index,1)[0];if(socket.readyState===WebSocket.CLOSED)throw new Error('Realtime disconnected');await pause(25);}
  throw new Error('Realtime timeout');
 };
 try{
  await new Promise<void>((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
  socket.send(JSON.stringify({type:'connect',apiKey,projectId,environmentId}));
  await waitFrame(m=>m.type==='connected'&&m.payload?.connectionId);
  socket.send(JSON.stringify({type:'subscribe',channel:slug,schema:'public',table,event:'INSERT'}));
  await waitFrame(m=>m.type==='subscribed'&&m.channel===slug);
  const started=performance.now();
  for(let i=0;i<rounds;i++){
   const key='row-'+i,value=run+'-'+i;
   // All six independent lanes begin together; REST writes also require live CDC.
   await Promise.all([
    measure('auth',async()=>{const user=await json('/api/auth/user',200,userHeaders);requireProof(user?.id===signup.user.id,'Auth identity mismatch');}),
    measure('rest_realtime',async()=>{await json('/rest/v1/'+table,201,service,'POST',{id:key,value});const event=await waitFrame(m=>m.type==='event'&&m.table===table&&m.payload?.event==='INSERT'&&m.payload?.new?.id===key);requireProof(event.payload.new.value===value,'Realtime event payload mismatch');const rows=await json('/rest/v1/'+table+'?select=id,value&id=eq.'+key,200,service);requireProof(Array.isArray(rows)&&rows.length===1&&rows[0]?.id===key&&rows[0]?.value===value,'REST row mismatch');}),
    measure('storage',async()=>{const path='/storage/v1/object/'+bucket+'/'+key+'.txt';await call(path,201,{...service,'content-type':'text/plain'},'POST',value);requireProof(await call(path,200,service,'GET',undefined,true)===value,'Storage roundtrip mismatch');}),
    measure('functions',async()=>{const result=await json('/functions/v1/'+slug,200,service,'POST',{value});requireProof(result?.value===value,'Functions HTTP payload mismatch');}),
    measure('hosting',async()=>{requireProof(await call('/hosting/v1/'+projectId+'/'+environmentId+'/'+slug+'/index.html',200,{},'GET',undefined,true)===html,'Hosting content mismatch');}),
    measure('console',async()=>{const result=await json('/api/observability/console-summary?range=24h',200,control);requireProof(Number.isInteger(result?.registeredUsers)&&result.registeredUsers>=1&&result.sampleCount<=10000&&Array.isArray(result.health),'Console summary mismatch');})
   ]);
  }
  const lanes=Object.fromEntries(Object.entries(samples).map(([name,values])=>{values.sort((a,b)=>a-b);return [name,{count:values.length,p95Ms:Number(values[Math.ceil(values.length*.95)-1].toFixed(1))}];}));
  let reconciled=false;
  try{const all=await json('/rest/v1/'+table+'?select=id,value&limit=100',200,service);requireProof(Array.isArray(all)&&all.length===rounds,'Final REST row count mismatch');for(let i=0;i<rounds;i++)requireProof(all.some((r:any)=>r.id==='row-'+i&&r.value===run+'-'+i),'Final REST row mismatch');reconciled=true;}catch(e){failures.push('reconciliation: '+(e instanceof FixtureFailure?e.message:e instanceof Error?e.name:'error'));}
  const passed=reconciled&&failures.length===0&&Object.values(lanes).length===6&&Object.values(lanes).every(x=>x.count===rounds&&x.p95Ms<=budget);
  const evidence={gate:'cloud09-mixed',rounds,concurrentLanes:6,logicalOperations:rounds*6,p95BudgetMs:budget,lanes,failures,reconciled,durationMs:Math.round(performance.now()-started),passed,scope:'disposable single host; lane latency includes sequential read/write/CDC steps; not capacity or SLA'};
  mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/cloud09-mixed.json',JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence));
  assert.ok(passed,'Mixed workload certification failed');
 }finally{socket.terminate();}
 // The fixed gate destroys this whole stack; do not remove unrelated fixtures.
}
main().catch(e=>{console.error('Cloud 09 mixed gate failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
