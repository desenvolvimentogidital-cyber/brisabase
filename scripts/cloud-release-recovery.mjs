// Operator-only recovery of disposable release qualifications. Never imported
// by the API. No global prune, no arbitrary path, no ambiguous lock breaking.
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdirSync,lstatSync,realpathSync,readFileSync,writeFileSync,openSync,closeSync,fsyncSync,rmdirSync,rmSync,unlinkSync,linkSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
export const leaseLabel='io.brisabase.executor.lease';
const groupLabel='io.brisabase.executor.qualification',uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:10000,maxBuffer:1024*1024,stdio:['ignore','pipe','ignore']}).trim();
function guard(){if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true'||process.platform!=='linux')throw new Error('Disposable Linux CI only.');}
function privateDir(path){
  const s=lstatSync(path);
  if(realpathSync(path)!==path||!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw new Error('Private operator directory required.');
}
function rootFor(lockPath,group){
  if(!uuid.test(group))throw new Error('Invalid release group.');
  const parent=dirname(resolve(lockPath));privateDir(parent);
  return join(parent,'release-'+group);
}
function persist(file,data){
  const fd=openSync(file,'wx',0o600);
  try{writeFileSync(fd,JSON.stringify(data)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  const d=openSync(dirname(file),'r');try{fsyncSync(d);}finally{closeSync(d);}
}
function emptyInventory(group){
  return !docker(['ps','-aq','--filter','label='+groupLabel+'='+group])&&!docker(['network','ls','-q','--filter','label='+groupLabel+'='+group]);
}
function receiptPath(root,group,lease){return join(dirname(root),'recovered-'+group+'-'+lease+'.json');}
function readReceipt(file,group,lease){
  const st=lstatSync(file);
  if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>4096)throw new Error('Invalid recovery receipt.');
  const value=JSON.parse(readFileSync(file,'utf8'));
  if(!value||Object.keys(value).sort().join(',')!=='containers,group,lease,networks,recoveredAt'||value.group!==group||value.lease!==lease||!Number.isInteger(value.containers)||value.containers<0||value.containers>2||!Number.isInteger(value.networks)||value.networks<0||value.networks>1||typeof value.recoveredAt!=='string'||!Number.isFinite(Date.parse(value.recoveredAt)))throw new Error('Invalid recovery receipt identity.');
  return value;
}
function durableReceipt(file,data){
  // Publish complete contents atomically without overwriting an existing receipt.
  const temp=file+'.'+randomUUID()+'.tmp';
  try{
    persist(temp,data);
    linkSync(temp,file);
    const d=openSync(dirname(file),'r');try{fsyncSync(d);}finally{closeSync(d);}
  }finally{try{unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')throw e;}}
}
function removeJournal(root){
  rmSync(root,{recursive:true,force:true});
  const d=openSync(dirname(root),'r');try{fsyncSync(d);}finally{closeSync(d);}
}
export function recordReleaseCleanup(lockPath,group,lease){
  guard();
  if(!uuid.test(lease))throw new Error('Explicit lease required.');
  const root=rootFor(lockPath,group);privateDir(root);
  const st=lstatSync(join(root,'journal.json'));
  if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>4096)throw new Error('Invalid cleanup journal.');
  const j=JSON.parse(readFileSync(join(root,'journal.json'),'utf8'));
  if(!j||j.version!==1||j.group!==group||j.lease!==lease||j.pid!==process.pid||j.boot!==readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim())throw new Error('Cleanup journal identity mismatch.');
  if(!emptyInventory(group))throw new Error('Release cleanup not confirmed.');
  durableReceipt(receiptPath(root,group,lease),{group,lease,containers:0,networks:0,recoveredAt:new Date().toISOString()});
  removeJournal(root);
}
export function beginReleaseJournal(lockPath,group,lease){
  guard();
  if(!uuid.test(lease))throw new Error('Invalid release lease.');
  const root=rootFor(lockPath,group);
  // Exclusive path prevents a retry from adopting unknown leftover resources.
  mkdirSync(root,{mode:0o700});
  persist(join(root,'journal.json'),{version:1,group,lease,pid:process.pid,boot:readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim()});
  return root;
}
export function recoverRelease(lockPath,group,expectedLease){
  guard();
  if(!uuid.test(expectedLease))throw new Error('Explicit lease required.');
  const root=rootFor(lockPath,group);
  const receipt=receiptPath(root,group,expectedLease);
  try{privateDir(root);}catch(e){
    if(e.code!=='ENOENT')throw e;
    const previous=readReceipt(receipt,group,expectedLease);
    if(!emptyInventory(group))throw new Error('Recovery receipt does not match empty inventory.');
    return {containers:previous.containers,networks:previous.networks};
  }
  const journalFile=join(root,'journal.json'),st=lstatSync(journalFile);
  if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>4096)throw new Error('Invalid release journal.');
  const journal=JSON.parse(readFileSync(journalFile,'utf8'));
  if(!journal||Object.keys(journal).sort().join(',')!=='boot,group,lease,pid,version'||journal.version!==1||journal.group!==group||journal.lease!==expectedLease||!Number.isSafeInteger(journal.pid)||journal.pid<2||journal.boot!==readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim())throw new Error('Journal identity mismatch; manual review required.');
  try{process.kill(journal.pid,0);throw new Error('Original worker may still be active.');}catch(e){if(e.code!=='ESRCH')throw e;}
  // Serialize recovery attempts before examining or retiring a dead lock.
  // A normal executor cannot enter while the original lock exists. If it
  // wins the race after retirement, mkdir fails and no cleanup is attempted.
  const recoveryLock=lockPath+'.recovery';
  mkdirSync(recoveryLock,{mode:0o700});
  try{
    try{mkdirSync(lockPath,{mode:0o700});}
    catch(error){
      if(error.code!=='EEXIST')throw error;
      privateDir(lockPath);
      const checkpoint=join(lockPath,'completed-start.json'),st=lstatSync(checkpoint);
      if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>4096)throw new Error('Ambiguous host lock; manual review required.');
      const cp=JSON.parse(readFileSync(checkpoint,'utf8'));
      if(!cp||Object.keys(cp).sort().join(',')!=='boot,container,group,lease,pid,version'||cp.version!==1||cp.group!==group||cp.lease!==expectedLease||cp.pid!==journal.pid||cp.boot!==journal.boot||! /^[a-f0-9]{64}$/.test(cp.container))throw new Error('Ambiguous host lock; manual review required.');
      const c=JSON.parse(docker(['inspect','--type','container',cp.container]))[0];
      if(c.Id!==cp.container||c.Config.Labels?.[groupLabel]!==group||c.Config.Labels?.[leaseLabel]!==expectedLease)throw new Error('Checkpoint ownership mismatch.');
      // Only a checkpoint recorded AFTER Docker start completed is eligible.
      // No inference from PID death alone; unfinished commands stay blocked.
      unlinkSync(checkpoint);rmdirSync(lockPath);
      mkdirSync(lockPath,{mode:0o700});
    }
  }finally{rmdirSync(recoveryLock);}
  try{
    // A crash after receipt publication but before journal removal may leave
    // both files. Only a valid receipt and empty inventory permit cleanup.
    let previous;
    try{previous=readReceipt(receipt,group,expectedLease);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(previous){
      if(!emptyInventory(group))throw new Error('Recovery receipt does not match empty inventory.');
      removeJournal(root);
      return {containers:previous.containers,networks:previous.networks};
    }
    const ids=docker(['ps','-aq','--no-trunc','--filter','label='+groupLabel+'='+group]).split('\n').filter(Boolean);
    const nets=docker(['network','ls','-q','--no-trunc','--filter','label='+groupLabel+'='+group]).split('\n').filter(Boolean);
    const containers=ids.map(id=>JSON.parse(docker(['inspect','--type','container',id]))[0]);
    const networks=nets.map(id=>JSON.parse(docker(['network','inspect',id]))[0]);
    // Preflight ALL resources before deleting anything.
    if(containers.length>2||networks.length>1||containers.some(c=>c.Config.Labels?.[groupLabel]!==group||c.Config.Labels?.[leaseLabel]!==expectedLease||Object.keys(c.HostConfig.PortBindings||{}).length!==0)||networks.some(n=>n.Labels?.[groupLabel]!==group||n.Labels?.[leaseLabel]!==expectedLease||n.Name!=='bb-release-'+group||n.Driver!=='bridge'||n.Internal!==true))throw new Error('Ambiguous resource ownership; recovery refused.');
    const netIds=new Set(networks.map(n=>n.Id)),containerIds=new Set(containers.map(c=>c.Id));
    if(containers.some(c=>Object.values(c.NetworkSettings.Networks||{}).some(n=>!netIds.has(n.NetworkID)))||networks.some(n=>Object.keys(n.Containers||{}).some(id=>!containerIds.has(id))))throw new Error('Foreign network membership; recovery refused.');
    for(const c of containers)docker(['rm','-f',c.Id]);
    for(const n of networks)docker(['network','rm',n.Id]);
    if(docker(['ps','-aq','--filter','label='+groupLabel+'='+group])||docker(['network','ls','-q','--filter','label='+groupLabel+'='+group]))throw new Error('Recovery cleanup not confirmed.');
    // Retain only non-secret evidence in the operator directory.
    durableReceipt(receipt,{group,lease:expectedLease,containers:ids.length,networks:nets.length,recoveredAt:new Date().toISOString()});
    removeJournal(root);
    return {containers:ids.length,networks:nets.length};
  }finally{rmdirSync(lockPath);}
}
