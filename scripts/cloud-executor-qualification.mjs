// Experimental host-side policy. Not imported by the public API or worker protocol.
// Only an operator-approved, already-local, immutable image may be started.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { hostCapacity, classifyInventory } from './cloud-host-policy.mjs';

const immutable=/^(?:sha256:[a-f0-9]{64}|[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64})$/;
const containerId=/^[a-f0-9]{64}$/;
const managedLabel='io.brisabase.executor.qualification';
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:30000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const inspect=id=>JSON.parse(docker(['inspect','--type','container',id]))[0];
function checkedInteger(value,min,max){if(!Number.isInteger(value)||value<min||value>max)throw new Error('Invalid resource limit.');return value;}
export function candidateArgs(spec,approved,group){
  if(!spec||Object.keys(spec).some(k=>!['image','cpuMillis','memoryMiB'].includes(k)))throw new Error('Unsupported specification.');
  if(typeof spec.image!=='string'||!immutable.test(spec.image)||!approved.has(spec.image))throw new Error('Image not approved.');
  if(!/^[a-f0-9-]{36}$/.test(group))throw new Error('Invalid qualification group.');
  const cpu=checkedInteger(spec.cpuMillis,100,1000),mem=checkedInteger(spec.memoryMiB,128,1024);
  return ['create','--name','bb-qual-'+randomUUID(),'--label',managedLabel+'='+group,
    '--pull','never','--network','none','--read-only','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m',
    '--user','10001:10001','--cap-drop','ALL','--security-opt','no-new-privileges:true',
    '--cpus',String(cpu/1000),'--memory',mem+'m','--memory-swap',mem+'m','--pids-limit','64',
    '--log-driver','local','--log-opt','max-size=5m','--log-opt','max-file=2','--restart','no',spec.image];
}
// One operator-owned host policy shared by all qualification groups. This
// accounts for ALL containers with the qualification label, including stopped
// ones, not arbitrary system workloads. Production host reserve is separate.
export class QualificationHost {
  #approved; #lockPath; #capacity;
  constructor({approved,lockPath,policy}){
    this.#approved=new Set(approved);
    this.#lockPath=lockPath;
    this.#capacity=hostCapacity(JSON.parse(docker(['info','--format','{{json .}}'])),policy);
  }
  #all(){
    const raw=docker(['ps','-aq','--no-trunc','--filter','label='+managedLabel]);
    return raw?raw.split('\n').map(inspect):[];
  }
  #inventory(group){return this.#all().filter(c=>c.Config.Labels?.[managedLabel]===group);}
  usage(){
    const existing=this.#all();
    let cpuMillis=0,memoryMiB=0;
    for(const c of existing){
      const cpu=c.HostConfig.NanoCpus/1000000,mem=c.HostConfig.Memory/1048576;
      // Fail closed on a malformed or unbounded managed container.
      cpuMillis+=checkedInteger(cpu,100,1000);
      memoryMiB+=checkedInteger(mem,128,1024);
    }
    return {count:existing.length,cpuMillis,memoryMiB};
  }
  #remove(group,id){
    if(!containerId.test(id)||inspect(id).Config.Labels?.[managedLabel]!==group)throw new Error('Refusing to remove an unmanaged container.');
    docker(['rm','-f',id]);
  }
  #lock(){
    try{mkdirSync(this.#lockPath,{mode:0o700});}
    catch(e){if(e.code==='EEXIST')throw new Error('Host qualification lock is busy.');throw e;}
  }
  forGroup(group){
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(group))throw new Error('Invalid qualification group.');
    return Object.freeze({
      inventory:()=>this.#inventory(group),
      reconcile:()=>{this.#lock();try{return classifyInventory(this.#inventory(group),group);}finally{rmdirSync(this.#lockPath);}},
      start:spec=>this.#start(group,spec),
      remove:id=>{this.#lock();try{this.#remove(group,id);}finally{rmdirSync(this.#lockPath);}}
    });
  }
  async #start(group,spec){
    // Shared lock spans accounting, create, healthcheck and failure cleanup.
    // A stale lock fails closed. No automatic deletion or bypass.
    this.#lock();
    let id;
    try{
      const args=candidateArgs(spec,this.#approved,group);
      const image=JSON.parse(docker(['image','inspect',spec.image]))[0];
      if(Object.keys(image.Config?.Volumes||{}).length)throw new Error('Image declares writable volumes.');
      if(!image.Config?.Healthcheck?.Test?.length||image.Config.Healthcheck.Test[0]==='NONE')throw new Error('Image has no health check.');
      const used=this.usage();
      if(used.count+1>this.#capacity.count||used.cpuMillis+spec.cpuMillis>this.#capacity.cpuMillis||used.memoryMiB+spec.memoryMiB>this.#capacity.memoryMiB)throw new Error('Host qualification capacity exceeded.');
      id=docker(args);
      if(!containerId.test(id))throw new Error('Invalid container ID.');
      docker(['start',id]);
      for(let i=0;i<20;i++){
        const state=inspect(id).State;
        if(state.Health?.Status==='healthy'&&state.Running)return id;
        if(!state.Running||state.Health?.Status==='unhealthy')throw new Error('Candidate failed health check.');
        await delay(1000);
      }
      throw new Error('Candidate health check timed out.');
    }catch(error){
      if(id&&containerId.test(id))this.#remove(group,id);
      throw error;
    }finally{rmdirSync(this.#lockPath);}
  }
}
