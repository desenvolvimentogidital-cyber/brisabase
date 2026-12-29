// Actual Docker smoke on a disposable GitHub-hosted Linux runner only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QualificationHost, candidateArgs, assertEffectiveCgroups } from './cloud-executor-qualification.mjs';
import { hostCapacity, classifyInventory, assertDiskReserve, assertMemoryHeadroom, assertEssentialContainers } from './cloud-host-policy.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI runner only.');
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024}).trim();
const group=randomUUID(),dir=mkdtempSync(join(tmpdir(),'bb-executor-')),tags=[],ids=[];
let executor,other,essential;
try{
  docker(['pull','node:22.18.0-bookworm-slim']);
  const base=JSON.parse(docker(['image','inspect','node:22.18.0-bookworm-slim']))[0].RepoDigests.find(x=>x.includes('@sha256:'));
  assert.ok(base,'Fixture base must resolve to an immutable digest.');
  console.log('Fixture base:',base);
  for(const healthy of [true,false]){
    const tag='bb-qualification:'+group+(healthy?'-good':'-bad');
    tags.push(tag);
    writeFileSync(join(dir,'Dockerfile'),['FROM '+base,'HEALTHCHECK --interval=1s --timeout=2s --retries=2 CMD ["node","-e","process.exit('+(healthy?0:1)+')"]','CMD ["node","-e","setInterval(()=>{},1000)"]',''].join('\n'));
    docker(['build','--network','none','--tag',tag,dir]);
    const id=docker(['image','inspect','--format','{{.Id}}',tag]);assert.match(id,/^sha256:[a-f0-9]{64}$/);ids.push(id);
  }
  const hostOptions={approved:ids,lockPath:join(dir,'lock'),policy:{count:2,cpuMillis:500,memoryMiB:256,reserveCpuMillis:500,reserveMemoryMiB:512}};
  const synthetic={OSType:'linux',NCPU:2,MemTotal:2048*1048576};
  assert.deepEqual(hostCapacity(synthetic,hostOptions.policy),{count:2,cpuMillis:500,memoryMiB:256});
  assert.throws(()=>hostCapacity(synthetic,{...hostOptions.policy,cpuMillis:1600}),/essential service reserve/);
  assert.throws(()=>hostCapacity(synthetic,{...hostOptions.policy,memoryMiB:1600}),/essential service reserve/);
  assert.throws(()=>hostCapacity(synthetic,{...hostOptions.policy,reserveCpuMillis:0}),/Invalid/);
  assert.throws(()=>hostCapacity({...synthetic,OSType:'windows'},hostOptions.policy),/Linux/);
  assert.throws(()=>classifyInventory([{Id:'bad'}],group),/Invalid scoped inventory/);
  assert.equal(assertDiskReserve(dir,128),true);
  assert.throws(()=>assertDiskReserve(dir,1048576),/Insufficient filesystem reserve/);
  assert.throws(()=>assertDiskReserve(dir,0),/Invalid operator disk policy/);
  const host=new QualificationHost({...hostOptions,diskPolicy:{path:dir,minFreeMiB:128}});
  // Independent instances simulate separate agents using one host policy.
  const otherHost=new QualificationHost(hostOptions);
  executor=host.forGroup(group);
  other=otherHost.forGroup(randomUUID());
  const spec={image:ids[0],cpuMillis:250,memoryMiB:128};
  assert.throws(()=>candidateArgs({...spec,image:'node:latest'},new Set(ids),group),/approved/);
  assert.throws(()=>candidateArgs({...spec,privileged:true},new Set(ids),group),/Unsupported/);
  assert.throws(()=>candidateArgs({...spec,memoryMiB:0},new Set(ids),group),/limit/);
  const old=await executor.start(spec);
  const c=executor.inventory().find(x=>x.Id===old);
  assert.ok(c.State.Running);assert.equal(c.State.Health.Status,'healthy');
  assert.equal(c.Config.User,'10001:10001');
  assert.equal(c.HostConfig.NetworkMode,'none');assert.equal(c.HostConfig.ReadonlyRootfs,true);
  assert.equal(c.HostConfig.Privileged,false);assert.equal(c.HostConfig.Memory,134217728);
  assert.equal(c.HostConfig.MemorySwap,134217728);assert.equal(c.HostConfig.NanoCpus,250000000);
  assert.equal(c.HostConfig.PidsLimit,64);assert.ok(c.HostConfig.CapDrop.includes('ALL'));
  assert.ok(c.HostConfig.SecurityOpt.some(x=>x.startsWith('no-new-privileges')));
  assert.equal(Object.keys(c.HostConfig.PortBindings||{}).length,0);assert.equal((c.HostConfig.Binds||[]).length,0);
  assert.equal(docker(['exec',old,'node','-e','console.log(process.getuid())']),'10001');
  docker(['exec',old,'node','-e',"const fs=require('fs');try{fs.writeFileSync('/blocked','x');process.exit(1)}catch(e){if(!['EROFS','EACCES'].includes(e.code))throw e}"]);
  const cgroups=JSON.parse(docker(['exec',old,'node','-e',"const fs=require('fs');console.log(JSON.stringify(Object.fromEntries(['cpu.max','memory.max','memory.swap.max','pids.max'].map(n=>[n,fs.readFileSync('/sys/fs/cgroup/'+n,'utf8').trim()]))))"]));
  const [quota,period]=cgroups['cpu.max'].split(' ').map(Number);
  assert.ok(Number.isFinite(quota)&&Number.isFinite(period)&&period>0&&quota/period===0.25);
  assert.equal(cgroups['memory.max'],'134217728');assert.equal(cgroups['memory.swap.max'],'0');assert.equal(cgroups['pids.max'],'64');
  assertEffectiveCgroups(cgroups,spec);
  for(const [key,value] of [['cpu.max','max 100000'],['memory.max','max'],['memory.swap.max','max'],['pids.max','max']]){
    assert.throws(()=>assertEffectiveCgroups({...cgroups,[key]:value},spec),/Effective cgroup limits/);
  }
  assert.throws(()=>assertEffectiveCgroups(null,spec),/Effective cgroup limits/);
  console.log('Linux cgroup v2 actual CPU, memory, swap and PID limits: PASS');
  console.log('Non-root, resource limits, read-only root, no published ports or host binds: PASS');
  await assert.rejects(()=>executor.start({...spec,image:ids[1]}),/health check/);
  assert.equal(executor.inventory().length,1);
  assert.equal(executor.inventory()[0].Id,old);assert.equal(executor.inventory()[0].State.Health.Status,'healthy');
  console.log('Unhealthy candidate removed, previous healthy container preserved: PASS');
  assert.equal(other.inventory().length,0);
  assert.throws(()=>other.remove(old),/unmanaged/);
  assert.equal(executor.inventory()[0].Id,old);
  assert.deepEqual(executor.reconcile(),{healthy:[old],unhealthy:[],stopped:[],starting:[]});
  const pendingNext=other.start(spec);
  // First start holds the shared filesystem lock through readiness.
  await assert.rejects(()=>executor.start(spec),/lock is busy/);
  const next=await pendingNext;
  assert.notEqual(next,old);
  assert.deepEqual(host.usage(),{count:2,cpuMillis:500,memoryMiB:256});
  assert.deepEqual(otherHost.usage(),host.usage());
  assert.equal(executor.inventory().length,1);
  assert.equal(other.inventory().length,1);
  await assert.rejects(()=>executor.start(spec),/capacity exceeded/);
  await assert.rejects(()=>other.start(spec),/capacity exceeded/);
  docker(['stop',next]);
  assert.deepEqual(other.reconcile(),{healthy:[],unhealthy:[],stopped:[next],starting:[]});
  assert.deepEqual(executor.reconcile(),{healthy:[old],unhealthy:[],stopped:[],starting:[]});
  // Recreate the controller: state is recovered from Docker, not process memory.
  const restarted=new QualificationHost(hostOptions);
  assert.deepEqual(restarted.usage(),host.usage());
  // Stopped containers still consume a reservation until explicitly removed.
  assert.equal(host.usage().count,2);
  await assert.rejects(()=>executor.start(spec),/capacity exceeded/);
  other.remove(next);
  assert.deepEqual(host.usage(),{count:1,cpuMillis:250,memoryMiB:128});
  const replacement=await executor.start(spec);
  assert.notEqual(replacement,old);
  executor.remove(replacement);executor.remove(old);
  assert.deepEqual(host.usage(),{count:0,cpuMillis:0,memoryMiB:0});
  console.log('Shared host qualification capacity, cross-group isolation, concurrent lock, stopped reservations and cleanup: PASS');
  console.log('Docker host resource bounds, essential service reserve and read-only reconciliation: PASS');
  assert.equal(assertMemoryHeadroom('MemAvailable: 2097152 kB',512,256),2048);
  assert.throws(()=>assertMemoryHeadroom('MemAvailable: 524288 kB',512,128),/headroom/);
  assert.throws(()=>assertMemoryHeadroom('MemFree: 2097152 kB',512,128),/headroom/);
  essential=docker(['run','-d','--network','none','--cpus','0.25','--memory','128m','--memory-swap','128m','--pids-limit','64',ids[0]]);
  const essentialState=JSON.parse(docker(['inspect',essential]))[0];
  assert.deepEqual(assertEssentialContainers([essentialState],hostOptions.policy),{cpuMillis:250,memoryMiB:128});
  assert.throws(()=>assertEssentialContainers([{...essentialState,HostConfig:{...essentialState.HostConfig,Memory:0}}],hostOptions.policy),/Invalid host resource/);
  assert.throws(()=>assertEssentialContainers([{...essentialState,HostConfig:{...essentialState.HostConfig,NanoCpus:750000000}}],hostOptions.policy),/exceed reserved/);
  const reserved=new QualificationHost({...hostOptions,essentialContainers:[essential]});
  const admitted=reserved.forGroup(group);
  const admittedId=await admitted.start(spec);
  admitted.remove(admittedId);
  docker(['stop',essential]);
  await assert.rejects(()=>admitted.start(spec),/Essential service unavailable/);
  assert.equal(admitted.inventory().length,0);
  assert.equal(JSON.parse(docker(['inspect',essential]))[0].Id,essential);
  console.log('Live memory headroom, bounded essential service reserve and blocked admission after essential service stops: PASS');
}finally{
  if(other)for(const c of other.inventory())other.remove(c.Id);
  if(executor)for(const c of executor.inventory())executor.remove(c.Id);
  if(essential)try{docker(['rm','-f',essential]);}catch{}
  for(const tag of tags){try{docker(['image','rm',tag]);}catch{}}
  rmSync(dir,{recursive:true,force:true});
}
