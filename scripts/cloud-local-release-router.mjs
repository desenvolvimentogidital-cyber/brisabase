// Experimental local release router. No public listener, Docker access or tenant-supplied URL.
// Only GET/HEAD fixture traffic; not a production reverse proxy.
import { createServer, request } from 'node:http';
import { openSync, closeSync, fsyncSync, writeFileSync, renameSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
const releaseId=/^[a-z0-9][a-z0-9-]{0,62}$/;
function checkId(id){if(typeof id!=='string'||!releaseId.test(id))throw new Error('Invalid release ID.');}
function requestLocal(port,path,method='GET'){
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path,method,agent:false,headers:{accept:'text/plain'},timeout:2000},res=>{
      const chunks=[];let total=0;
      res.on('data',chunk=>{total+=chunk.length;if(total>65536){res.destroy(new Error('Response limit exceeded.'));return;}chunks.push(chunk);});
      res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks)}));
    });
    req.on('timeout',()=>req.destroy(new Error('Upstream timeout.')));
    req.on('error',reject);req.end();
  });
}
function commitFile(path,state){
  const tmp=path+'.'+randomUUID()+'.tmp';let fd;
  try{
    fd=openSync(tmp,'wx',0o600);writeFileSync(fd,JSON.stringify(state)+'\n');fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(tmp,path);
    const dir=openSync(dirname(path),'r');try{fsyncSync(dir);}finally{closeSync(dir);}
  }finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}
}
export class LocalReleaseRouter{
  #ports;#file;#state;#serial=Promise.resolve();
  constructor({releases,stateFile}){
    if(!releases||typeof releases!=='object'||Array.isArray(releases))throw new Error('Invalid operator release map.');
    this.#ports=new Map();
    for(const [id,port] of Object.entries(releases)){
      checkId(id);if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid loopback port.');
      if([...this.#ports.values()].includes(port))throw new Error('Release ports must be distinct.');
      this.#ports.set(id,port);
    }
    this.#file=stateFile;
    try{this.#state=JSON.parse(readFileSync(stateFile,'utf8'));}
    catch(e){if(e.code!=='ENOENT')throw e;this.#state={active:null,previous:null,generation:0};}
    const s=this.#state;
    if(!s||Object.keys(s).sort().join(',')!=='active,generation,previous'||!Number.isSafeInteger(s.generation)||s.generation<0||[s.active,s.previous].some(id=>id!==null&&!this.#ports.has(id))||(s.active===null&&s.previous!==null)||(s.active!==null&&s.active===s.previous))throw new Error('Invalid persisted release state.');
  }
  snapshot(){return {...this.#state};}
  #exclusive(fn){const task=this.#serial.then(fn);this.#serial=task.catch(()=>undefined);return task;}
  async #healthy(id){
    if(!this.#ports.has(id))return false;
    try{return (await requestLocal(this.#ports.get(id),'/health')).status===200;}catch{return false;}
  }
  #commit(active,previous){
    const state={active,previous,generation:this.#state.generation+1};
    commitFile(this.#file,state);this.#state=state;return this.snapshot();
  }
  promote(id,expectedGeneration){
    return this.#exclusive(async()=>{
      checkId(id);if(!this.#ports.has(id))throw new Error('Release not approved.');
      if(this.#state.generation!==expectedGeneration)throw new Error('Release generation conflict.');
      if(!await this.#healthy(id))throw new Error('Candidate health check failed.');
      if(id===this.#state.active)return this.snapshot();
      return this.#commit(id,this.#state.active);
    });
  }
  rollback(expectedGeneration){
    return this.#exclusive(async()=>{
      if(this.#state.generation!==expectedGeneration)throw new Error('Release generation conflict.');
      const {previous}=this.#state;
      if(!previous||!await this.#healthy(previous))throw new Error('No healthy rollback target.');
      return this.#commit(previous,null);
    });
  }
  recover(){
    return this.#exclusive(async()=>{
      const {active,previous}=this.#state;
      if(active&&await this.#healthy(active))return this.snapshot();
      if(previous&&await this.#healthy(previous))return this.#commit(previous,null);
      // Fail closed: no unapproved target, no automatic route change to unknown release.
      return null;
    });
  }
  listener(){
    return createServer(async(req,res)=>{
      // Only a bounded safe fixture path is supported. No credential forwarding,
      // arbitrary hosts, CONNECT, upgrade, request body or redirect following.
      if(!['GET','HEAD'].includes(req.method)||req.url!=='/'){
        res.writeHead(400,{'content-type':'text/plain'});res.end('Unsupported qualification request');return;
      }
      try{
        const state=await this.recover();
        if(!state?.active){res.writeHead(503,{'content-type':'text/plain'});res.end('No healthy release');return;}
        const upstream=await requestLocal(this.#ports.get(state.active),'/',req.method);
        if(upstream.status!==200)throw new Error('Unhealthy upstream response.');
        res.writeHead(200,{'content-type':'text/plain','cache-control':'no-store','x-release-id':state.active});
        res.end(req.method==='HEAD'?undefined:upstream.body);
      }catch{res.writeHead(503,{'content-type':'text/plain'});res.end('Release unavailable');}
    });
  }
}
