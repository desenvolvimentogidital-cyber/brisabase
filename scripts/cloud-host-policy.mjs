// Qualification only. Explicit operator budgets, never tenant supplied.
// Docker daemon totals are upper bounds, not a measurement of free resources.
import {statfsSync,readFileSync} from 'node:fs';
export function assertDiskReserve(path,minFreeMiB){
  if(typeof path!=='string'||!path.startsWith('/')||!Number.isSafeInteger(minFreeMiB)||minFreeMiB<128||minFreeMiB>1048576)throw new Error('Invalid operator disk policy.');
  const fs=statfsSync(path,{bigint:true});
  if(fs.bavail<0n||fs.bsize<=0n||fs.bavail*fs.bsize<BigInt(minFreeMiB)*1048576n)throw new Error('Insufficient filesystem reserve.');
  return true;
}
function integer(value,min,max=Number.MAX_SAFE_INTEGER){
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error('Invalid host resource policy.');
  return value;
}
export function hostCapacity(info,policy){
  if(!info||info.OSType!=='linux')throw new Error('Linux Docker host required.');
  const cpu=integer(info.NCPU,1,1024)*1000;
  const memory=Math.floor(integer(info.MemTotal,1)/1048576);
  if(!policy||Object.keys(policy).some(k=>!['count','cpuMillis','memoryMiB','reserveCpuMillis','reserveMemoryMiB'].includes(k)))throw new Error('Invalid host policy fields.');
  const reserveCpu=integer(policy.reserveCpuMillis,500,cpu);
  const reserveMemory=integer(policy.reserveMemoryMiB,512,memory);
  const requestedCpu=integer(policy.cpuMillis,100,16000);
  const requestedMemory=integer(policy.memoryMiB,128,32768);
  const count=integer(policy.count,1,16);
  if(requestedCpu>cpu-reserveCpu||requestedMemory>memory-reserveMemory)throw new Error('Host budget would consume essential service reserve.');
  return Object.freeze({count,cpuMillis:requestedCpu,memoryMiB:requestedMemory});
}
export function classifyInventory(containers,group){
  if(!Array.isArray(containers))throw new Error('Invalid inventory.');
  const result={healthy:[],unhealthy:[],stopped:[],starting:[]};
  const seen=new Set();
  for(const c of containers){
    if(!c||typeof c.Id!=='string'||!/^[a-f0-9]{64}$/.test(c.Id)||seen.has(c.Id)||c.Config?.Labels?.['io.brisabase.executor.qualification']!==group||typeof c.State?.Running!=='boolean')throw new Error('Invalid scoped inventory.');
    seen.add(c.Id);
    const health=c.State.Health?.Status;
    if(!c.State.Running)result.stopped.push(c.Id);
    else if(health==='healthy')result.healthy.push(c.Id);
    else if(health==='starting')result.starting.push(c.Id);
    else result.unhealthy.push(c.Id);
  }
  return result;
}

export function assertMemoryHeadroom(meminfo,reserveMiB,additionalMiB){
  const match=typeof meminfo==='string'&&/^MemAvailable:\s+([0-9]+)\s+kB$/m.exec(meminfo);
  const available=match?Number(match[1]):NaN;
  if(!Number.isSafeInteger(available)||available<0||!Number.isSafeInteger(reserveMiB)||reserveMiB<512||!Number.isSafeInteger(additionalMiB)||additionalMiB<0||available<(reserveMiB+additionalMiB)*1024)throw new Error('Insufficient live host memory headroom.');
  return Math.floor(available/1024);
}
export function liveMemoryHeadroom(reserveMiB,additionalMiB){
  return assertMemoryHeadroom(readFileSync('/proc/meminfo','utf8'),reserveMiB,additionalMiB);
}
export function assertEssentialContainers(containers,policy){
  if(!Array.isArray(containers)||containers.length>32)throw new Error('Invalid essential service inventory.');
  const seen=new Set();let cpuMillis=0,memoryMiB=0;
  for(const c of containers){
    if(!c||!/^[a-f0-9]{64}$/.test(c.Id)||seen.has(c.Id)||c.State?.Running!==true||c.Config?.Labels?.['io.brisabase.executor.qualification']||c.HostConfig?.Privileged!==false)throw new Error('Essential service unavailable or invalid.');
    seen.add(c.Id);
    cpuMillis+=integer(c.HostConfig.NanoCpus/1000000,1,1024000);
    memoryMiB+=integer(c.HostConfig.Memory/1048576,1);
  }
  if(cpuMillis>policy.reserveCpuMillis||memoryMiB>policy.reserveMemoryMiB)throw new Error('Essential service limits exceed reserved capacity.');
  return {cpuMillis,memoryMiB};
}
