// Disposable CI qualification controller. Operator-only local API, no public control
// endpoint. Docker identity validation is periodic, not cryptographic peer identity.
import {execFileSync} from 'node:child_process';
import {mkdirSync,rmdirSync,readFileSync,writeFileSync,openSync,closeSync,fsyncSync,renameSync,unlinkSync,appendFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isIPv4} from 'node:net';
const id=/^[a-f0-9]{64}$/,name=/^[a-z0-9][a-z0-9-]{0,62}$/,label='io.brisabase.executor.qualification';
function atomic(file,state){
  const tmp=file+'.'+randomUUID()+'.tmp';let fd;
  try{fd=openSync(tmp,'wx',0o644);writeFileSync(fd,JSON.stringify(state)+'\n');fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(tmp,file);const d=openSync(dirname(file),'r');try{fsyncSync(d);}finally{closeSync(d);}}
  finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}
}
export class QualificationRouteController{
  #file;#lock;#audit;#targets;#group;#network;#timer;#closed=false;#ttl;#probe;
  constructor({stateFile,auditFile,group,networkId,releases,ttlMs=6000,authenticatedProbe=null}){
    if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
    if(!/^[a-f0-9-]{36}$/.test(group)||!id.test(networkId)||!Number.isInteger(ttlMs)||ttlMs<2000||ttlMs>15000)throw new Error('Invalid controller policy.');
    this.#group=group;this.#network=networkId;this.#ttl=ttlMs;
    if(authenticatedProbe!==null&&typeof authenticatedProbe!=='function')throw new Error('Invalid authenticated probe.');
    this.#probe=authenticatedProbe;
    this.#targets=new Map();
    for(const [key,t] of Object.entries(releases||{})){
      if(!name.test(key)||!t||!id.test(t.containerId)||!/^sha256:[a-f0-9]{64}$/.test(t.image)||!isIPv4(t.host)||t.port!==(this.#probe?8443:8080))throw new Error('Invalid operator release identity.');
      this.#targets.set(key,Object.freeze({...t}));
    }
    if(!this.#targets.size||this.#targets.size>16)throw new Error('Invalid operator release count.');
    this.#file=resolve(stateFile);this.#audit=resolve(auditFile);this.#lock=this.#file+'.lock';
    if(this.#audit===this.#file)throw new Error('Invalid audit destination.');
    // A stale lock after a crash deliberately blocks a second writer.
    mkdirSync(this.#lock,{mode:0o700});
    try{this.snapshot();}catch(e){rmdirSync(this.#lock);throw e;}
  }
  #assertOpen(){if(this.#closed)throw new Error('Controller closed.');}
  snapshot(){
    this.#assertOpen();
    let s;try{s=JSON.parse(readFileSync(this.#file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;s={active:null,previous:null,generation:0,expiresAt:0};}
    if(!s||Object.keys(s).sort().join(',')!=='active,expiresAt,generation,previous'||!Number.isSafeInteger(s.generation)||s.generation<0||!Number.isSafeInteger(s.expiresAt)||s.expiresAt<0||[s.active,s.previous].some(k=>k!==null&&!this.#targets.has(k))||(s.active===null&&s.previous!==null)||(s.active!==null&&s.active===s.previous))throw new Error('Invalid persisted controller state.');
    return s;
  }
  #healthy(key){
    const t=this.#targets.get(key);if(!t)return false;
    try{
      const inspect=JSON.parse(execFileSync('docker',['inspect','--type','container',t.containerId],{encoding:'utf8',timeout:1500,maxBuffer:1024*1024,stdio:['ignore','pipe','ignore']}))[0];
      const networks=Object.values(inspect.NetworkSettings?.Networks||{});
      const matched=inspect.Id===t.containerId&&inspect.Image===t.image&&inspect.Config.Labels?.[label]===this.#group&&inspect.State.Running===true&&inspect.State.Health?.Status==='healthy'&&networks.length===1&&networks[0].NetworkID===this.#network&&networks[0].IPAddress===t.host;
      return matched&&(!this.#probe||this.#probe(key,t)===true);
    }catch{return false;}
  }
  #publish(s,active,previous,reason){
    const changed=s.active!==active||s.previous!==previous;
    const next={active,previous,generation:s.generation+(changed?1:0),expiresAt:active===null?0:Date.now()+this.#ttl};
    // Journal intent before exposing a changed pointer; journal is not a
    // transactional durable audit service, and lease expiry bounds stale state.
    if(changed)appendFileSync(this.#audit,JSON.stringify({event:'route-intent',reason,from:s.active,to:active,generation:next.generation,at:new Date().toISOString()})+'\n',{mode:0o600});
    atomic(this.#file,next);return next;
  }
  promote(key,expectedGeneration){
    const s=this.snapshot();if(s.generation!==expectedGeneration)throw new Error('Generation conflict.');
    if(!this.#healthy(key))throw new Error('Candidate identity or health rejected.');
    return this.#publish(s,key,key===s.active?s.previous:s.active,'promote');
  }
  reconcile(){
    const s=this.snapshot();
    if(s.active&&this.#healthy(s.active))return this.#publish(s,s.active,s.previous,'renew');
    if(s.previous&&this.#healthy(s.previous))return this.#publish(s,s.previous,null,'automatic-rollback');
    return this.#publish(s,null,null,'no-healthy-release');
  }
  start(intervalMs=1000){
    this.#assertOpen();if(this.#timer||!Number.isInteger(intervalMs)||intervalMs<500||intervalMs>=this.#ttl)throw new Error('Invalid reconciliation interval.');
    this.reconcile();this.#timer=setInterval(()=>{try{this.reconcile();}catch{/* Do not renew; gateway lease expires. */}},intervalMs);
  }
  close(){
    if(this.#closed)return;clearInterval(this.#timer);this.#closed=true;rmdirSync(this.#lock);
  }
}
