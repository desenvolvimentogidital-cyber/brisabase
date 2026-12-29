// Experimental host-side policy. Not imported by the public API or worker protocol.
// Only an operator-approved, already-local, immutable image may be started.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmdirSync, lstatSync, realpathSync, openSync, closeSync, writeFileSync, fsyncSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { hostCapacity, classifyInventory, assertDiskReserve, liveMemoryHeadroom, assertEssentialContainers } from './cloud-host-policy.mjs';

const immutable=/^(?:sha256:[a-f0-9]{64}|[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64})$/;
const containerId=/^[a-f0-9]{64}$/;
const managedLabel='io.brisabase.executor.qualification';
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:30000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const inspect=id=>JSON.parse(docker(['inspect','--type','container',id]))[0];
function checkedInteger(value,min,max){if(!Number.isInteger(value)||value<min||value>max)throw new Error('Invalid resource limit.');return value;}
// Validate actual kernel limits, not the daemon's optional capability flags.
export function assertEffectiveCgroups(values,spec){
  const cpu=checkedInteger(spec.cpuMillis,100,1000),mem=checkedInteger(spec.memoryMiB,128,1024);
  const parts=typeof values?.['cpu.max']==='string'?values['cpu.max'].split(/\s+/):[];
  const [quota,period]=parts.map(Number);
  if(parts.length!==2||!Number.isSafeInteger(quota)||quota<=0||!Number.isSafeInteger(period)||period<=0||quota*1000!==period*cpu||values['memory.max']!==String(mem*1048576)||values['memory.swap.max']!=='0'||values['pids.max']!=='64')throw new Error('Effective cgroup limits do not match the requested policy.');
}
export function candidateArgs(spec,approved,group,network='none'){
  if(!spec||Object.keys(spec).some(k=>!['image','cpuMillis','memoryMiB'].includes(k)))throw new Error('Unsupported specification.');
  if(typeof spec.image!=='string'||!immutable.test(spec.image)||!approved.has(spec.image))throw new Error('Image not approved.');
  if(!/^[a-f0-9-]{36}$/.test(group))throw new Error('Invalid qualification group.');
  if(network!=='none'&&!containerId.test(network))throw new Error('Invalid qualification network.');
  const cpu=checkedInteger(spec.cpuMillis,100,1000),mem=checkedInteger(spec.memoryMiB,128,1024);
  return ['create','--name','bb-qual-'+randomUUID(),'--label',managedLabel+'='+group,
    '--pull','never','--network',network,'--read-only','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m',
    '--user','10001:10001','--cap-drop','ALL','--security-opt','no-new-privileges:true',
    '--cpus',String(cpu/1000),'--memory',mem+'m','--memory-swap',mem+'m','--pids-limit','64',
    '--log-driver','local','--log-opt','max-size=5m','--log-opt','max-file=2','--restart','no',spec.image];
}
// One operator-owned host policy shared by all qualification groups. This
// accounts for ALL containers with the qualification label, including stopped
// ones, not arbitrary system workloads. Production host reserve is separate.
export class QualificationHost {
  #approved; #lockPath; #capacity; #networks; #disk; #identity; #essentials; #policy;
  constructor({approved,lockPath,policy,networks={},diskPolicy=null,identityFixture=null,essentialContainers=[]}){
    // Network selection is an operator-owned CI fixture, never a job field.
    this.#networks=new Map(Object.entries(networks));
    if(this.#networks.size&&(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'))throw new Error('Network qualification requires disposable CI.');
    // Strict, fixed mount layout for the integrated disposable release test.
    // No tenant-supplied mount, env, entrypoint or Docker socket.
    if(identityFixture){
      if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Identity fixture requires disposable CI.');
      const {root,group,leaseId,workloadImage,gatewayImage}=identityFixture;
      if(Object.keys(identityFixture).sort().join(',')!=='gatewayImage,group,leaseId,root,workloadImage'||! /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(leaseId)||!this.#networks.has(group)||workloadImage===gatewayImage||![workloadImage,gatewayImage].every(x=>/^sha256:[a-f0-9]{64}$/.test(x)&&approved.includes(x))||typeof root!=='string'||!/^\/[a-zA-Z0-9_./-]+$/.test(root)||realpathSync(root)!==root)throw new Error('Invalid identity fixture.');
      const stat=lstatSync(root);
      if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o077)!==0)throw new Error('Identity fixture root must be private.');
      this.#identity=Object.freeze({root,group,leaseId,workloadImage,gatewayImage});
    }
    this.#approved=new Set(approved);
    this.#lockPath=lockPath;
    if(diskPolicy){
      if(Object.keys(diskPolicy).sort().join(',')!=='minFreeMiB,path')throw new Error('Invalid operator disk policy.');
      this.#disk=Object.freeze({...diskPolicy});
      assertDiskReserve(this.#disk.path,this.#disk.minFreeMiB);
    }
    const info=JSON.parse(docker(['info','--format','{{json .}}']));
    // CgroupVersion is mandatory. Optional Docker info capability flags are
    // not proof of enforcement and their field spelling varies by API.
    if(this.#identity&&String(info.CgroupVersion)!=='2')throw new Error('Integrated release requires cgroup v2.');
    this.#capacity=hostCapacity(info,policy);
    this.#policy=Object.freeze({...policy});
    if(!Array.isArray(essentialContainers)||essentialContainers.length>32||essentialContainers.some(x=>typeof x!=='string'||!containerId.test(x))||new Set(essentialContainers).size!==essentialContainers.length)throw new Error('Invalid essential service IDs.');
    if(essentialContainers.length&&(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'))throw new Error('Essential service qualification requires disposable CI.');
    this.#essentials=Object.freeze([...essentialContainers]);
    if(this.#essentials.length)assertEssentialContainers(this.#essentials.map(inspect),this.#policy);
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
    let id,checkpoint=false;
    const checkpointFile=join(this.#lockPath,'completed-start.json');
    const clearCheckpoint=()=>{if(checkpoint){unlinkSync(checkpointFile);checkpoint=false;}};
    try{
      const network=this.#networks.get(group)||'none';
      if(network!=='none'){
        if(!containerId.test(network))throw new Error('Invalid qualification network.');
        const n=JSON.parse(docker(['network','inspect',network]))[0];
        if(n.Id!==network||n.Driver!=='bridge'||n.Internal!==true||n.Labels?.[managedLabel]!==group)throw new Error('Network is not an internal scoped qualification bridge.');
      }
      const args=candidateArgs(spec,this.#approved,group,network);
      if(this.#identity&&this.#identity.group===group){
        const f=this.#identity;
        const dirs=spec.image===f.workloadImage?[['service','/identity']]:spec.image===f.gatewayImage?[['gateway','/client'],['operator','/operator']]:[];
        if(!dirs.length)throw new Error('Image not approved for identity fixture.');
        const mounts=[];
        for(const [sub,dst] of dirs){
          const source=join(f.root,sub);
          if(realpathSync(source)!==source||!lstatSync(source).isDirectory())throw new Error('Invalid identity mount directory.');
          mounts.push('--mount','type=bind,src='+source+',dst='+dst+',readonly');
        }
        args.splice(args.length-1,0,'--label','io.brisabase.executor.lease='+f.leaseId,...mounts);
      }
      const image=JSON.parse(docker(['image','inspect',spec.image]))[0];
      if(Object.keys(image.Config?.Volumes||{}).length)throw new Error('Image declares writable volumes.');
      if(!image.Config?.Healthcheck?.Test?.length||image.Config.Healthcheck.Test[0]==='NONE')throw new Error('Image has no health check.');
      if(this.#disk)assertDiskReserve(this.#disk.path,this.#disk.minFreeMiB);
      const used=this.usage();
      if(this.#identity||this.#essentials.length){
        // Same local Linux runner only. Conservative admission uses actual
        // MemAvailable plus all managed reservation maxima; not a VPS SLA.
        liveMemoryHeadroom(this.#policy.reserveMemoryMiB,used.memoryMiB+spec.memoryMiB);
        assertEssentialContainers(this.#essentials.map(inspect),this.#policy);
      }
      if(used.count+1>this.#capacity.count||used.cpuMillis+spec.cpuMillis>this.#capacity.cpuMillis||used.memoryMiB+spec.memoryMiB>this.#capacity.memoryMiB)throw new Error('Host qualification capacity exceeded.');
      id=docker(args);
      if(!containerId.test(id))throw new Error('Invalid container ID.');
      docker(['start',id]);
      if(this.#identity&&this.#identity.group===group){
        // This checkpoint exists only after synchronous create/start returned.
        // No mutating Docker command may occur while the checkpoint exists.
        // A missing/incomplete checkpoint deliberately requires manual review.
        const fd=openSync(checkpointFile,'wx',0o600);checkpoint=true;
        try{writeFileSync(fd,JSON.stringify({version:1,group,lease:this.#identity.leaseId,pid:process.pid,boot:readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim(),container:id})+'\n');fsyncSync(fd);}finally{closeSync(fd);}
        if(process.env.BRISABASE_TEST_KILL_AFTER_DOCKER_START==='true')process.kill(process.pid,'SIGKILL');
      }
      for(let i=0;i<20;i++){
        const state=inspect(id).State;
        if(state.Health?.Status==='healthy'&&state.Running){
          if(this.#identity&&this.#identity.group===group){
            // The integrated fixture images are explicitly approved Node images.
            // No tenant-controlled command or path; unreadable limits fail closed.
            const values=JSON.parse(docker(['exec',id,'node','-e',"const fs=require('fs');console.log(JSON.stringify(Object.fromEntries(['cpu.max','memory.max','memory.swap.max','pids.max'].map(n=>[n,fs.readFileSync('/sys/fs/cgroup/'+n,'utf8').trim()]))))"]));
            assertEffectiveCgroups(values,spec);
            console.log('Integrated candidate effective cgroup limits: PASS');
          }
          return id;
        }
        if(!state.Running||state.Health?.Status==='unhealthy')throw new Error('Candidate failed health check.');
        await delay(1000);
      }
      throw new Error('Candidate health check timed out.');
    }catch(error){
      clearCheckpoint();
      if(id&&containerId.test(id))this.#remove(group,id);
      throw error;
    }finally{clearCheckpoint();rmdirSync(this.#lockPath);}
  }
}
