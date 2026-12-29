// End-to-end qualification only. The real reservation's immutable image is
// used, but all network, credentials, gateway image and budgets are operator
// owned. No deployment persists after this test. Never imported by public API.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,chmodSync,rmSync,renameSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {X509Certificate,createHash} from 'node:crypto';
import {QualificationHost} from './cloud-executor-qualification.mjs';
import {QualificationRouteController} from './cloud-route-controller.mjs';
import {createDockerMtlsProbe} from './cloud-docker-mtls-probe.mjs';
import {beginReleaseJournal,leaseLabel,recordReleaseCleanup} from './cloud-release-recovery.mjs';
import {sealIdentity,restoreIdentity} from './cloud-identity-custody.mjs';
const label='io.brisabase.executor.qualification';
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:10000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const pin=cert=>createHash('sha256').update(new X509Certificate(cert).raw).digest('hex');
function issue(dir,name,usage){
  mkdirSync(dir,{mode:0o755});
  const args=['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN='+name,'-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage='+usage,'-addext','subjectAltName=DNS:'+name,'-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')];
  execFileSync('openssl',args,{timeout:10000,stdio:'ignore'});
  // Host root is 0700; mounted subdirectories are accessible only to their
  // assigned non-root containers on this disposable runner.
  chmodSync(join(dir,'key.pem'),0o444);chmodSync(join(dir,'cert.pem'),0o444);
  const cert=readFileSync(join(dir,'cert.pem'),'utf8'),key=readFileSync(join(dir,'key.pem'),'utf8');
  return {cert,key,fingerprint:pin(cert)};
}
function publish(dir,name,value){
  const tmp=join(dir,name+'.tmp');writeFileSync(tmp,JSON.stringify(value)+'\n',{mode:0o444,flag:'wx'});renameSync(tmp,join(dir,name));
}
export async function qualifyRelease(job,operator,lockPath,lifecycle=null){
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(job.id)||job.port!==8443||!operator.approved.includes(job.image)||!/^sha256:[a-f0-9]{64}$/.test(operator.gatewayImage)||operator.gatewayImage===job.image)throw new Error('Release qualification policy rejected.');
  let deadline=Date.parse(job.qualification_lease_until);
  const checkLease=()=>{if(!Number.isFinite(deadline)||deadline-Date.now()<10000)throw new Error('Insufficient remaining lease.');};
  checkLease();
  const keyFile=join(dirname(lockPath),'identity-master.key');
  const root=beginReleaseJournal(lockPath,job.id,job.qualification_lease_id);
  let network,group,controller,proof=false;
  try{
    // Refuse ambiguous leftovers rather than treating them as a new release.
    if(docker(['ps','-aq','--filter','label='+label+'='+job.id]))throw new Error('Existing qualification containers require reconciliation.');
    const service=join(root,'service'),client=join(root,'gateway'),config=join(root,'operator');
    mkdirSync(config,{mode:0o755});
    const servername='release-'+job.id+'.internal';
    const sealed=join(root,'custody');mkdirSync(sealed,{mode:0o700});
    function issueAndRestore(dir,name,usage,role){
      const original=issue(dir,name,usage);
      const context={workload:job.id,lease:job.qualification_lease_id,role,generation:1,fingerprint:original.fingerprint};
      const file=join(sealed,role+'.sealed');
      sealIdentity({file,keyFile,context,pair:{cert:original.cert,key:original.key}});
      rmSync(join(dir,'key.pem'));rmSync(join(dir,'cert.pem'));
      const restored=restoreIdentity({file,keyFile,context});
      writeFileSync(join(dir,'key.pem'),restored.key,{mode:0o444,flag:'wx'});
      writeFileSync(join(dir,'cert.pem'),restored.cert,{mode:0o444,flag:'wx'});
      return {...restored,fingerprint:context.fingerprint};
    }
    const s=issueAndRestore(service,servername,'serverAuth','service'),c=issueAndRestore(client,'gateway-'+job.id+'.internal','clientAuth','gateway');
    console.log('Release identities restored from authenticated encrypted custody: PASS');
    writeFileSync(join(service,'client-ca.pem'),c.cert,{mode:0o444});
    publish(service,'allowed-pins.json',[c.fingerprint]);
    publish(client,'identity.json',{generation:1,cert:c.cert,key:c.key});
    publish(config,'client-policy.json',{minGeneration:1,allowedFingerprints:[c.fingerprint]});
    publish(config,'route.json',{active:null,previous:null,generation:0,expiresAt:0});
    network=docker(['network','create','--internal','--driver','bridge','--label',label+'='+job.id,'--label',leaseLabel+'='+job.qualification_lease_id,'bb-release-'+job.id]);
    const host=new QualificationHost({approved:[job.image,operator.gatewayImage],lockPath,policy:operator.policy,diskPolicy:operator.diskPolicy||null,networks:{[job.id]:network},identityFixture:{root,group:job.id,leaseId:job.qualification_lease_id,workloadImage:job.image,gatewayImage:operator.gatewayImage}});
    group=host.forGroup(job.id);
    const candidate=await group.start({image:job.image,cpuMillis:job.cpu_millis,memoryMiB:job.memory_mib});
    checkLease();
    const target=group.inventory().find(x=>x.Id===candidate);
    const ip=Object.values(target.NetworkSettings.Networks)[0].IPAddress;
    publish(config,'releases.json',{release:{host:ip,port:8443,tls:{ca:s.cert,servername,fingerprint:s.fingerprint}}});
    const gateway=await group.start({image:operator.gatewayImage,cpuMillis:250,memoryMiB:128});
    checkLease();
    const probe=createDockerMtlsProbe({group:job.id,networkId:network,gatewayId:gateway,gatewayImage:operator.gatewayImage});
    controller=new QualificationRouteController({stateFile:join(config,'route.json'),auditFile:join(root,'audit.jsonl'),group:job.id,networkId:network,releases:{release:{containerId:candidate,image:job.image,host:ip,port:8443,fingerprint:s.fingerprint}},authenticatedProbe:probe,ttlMs:10000});
    controller.promote('release',0);
    // Fault injection exists only in this CI-only entrypoint. Actual SIGKILL
    // leaves journal and resources for explicit operator recovery.
    if(process.env.BRISABASE_TEST_KILL_RELEASE_AFTER_PROMOTION==='true')process.kill(process.pid,'SIGKILL');
    const call=()=>JSON.parse(docker(['exec',gateway,'node','-e',"fetch('http://127.0.0.1:8080/echo',{method:'POST',body:'qualification',signal:AbortSignal.timeout(5000)}).then(async r=>console.log(JSON.stringify({status:r.status,body:await r.text()}))).catch(()=>process.exit(1))"]));
    const reply=call();
    if(reply.status!==200||reply.body!=='qualification')throw new Error('Authenticated data path failed.');
    const used=host.usage();
    if(used.count<2||used.cpuMillis<job.cpu_millis+250||used.memoryMiB<job.memory_mib+128)throw new Error('Gateway capacity not accounted.');
    if(lifecycle){
      // A session is independent of the earlier completed qualification.
      // Renew only while the database still authorizes the exact worker and
      // lease. On loss of authorization or communication, withdraw and clean.
      const end=Date.now()+60000; // bounded disposable CI session
      while(Date.now()<end){
        let renewal;
        try{renewal=await lifecycle.renew({serviceFingerprint:s.fingerprint,gatewayFingerprint:c.fingerprint});}catch{break;}
        deadline=Date.parse(renewal.lease_until);
        if(!Number.isFinite(deadline)||deadline-Date.now()<12000)break;
        if(controller.reconcile().active!=='release'||call().status!==200)break;
        await delay(2000);
      }
    }
    publish(service,'allowed-pins.json',[]);
    if(controller.reconcile().active!==null||call().status!==503)throw new Error('Revocation did not withdraw route.');
    if(!lifecycle)checkLease();
    proof=true;
  }finally{
    // A failed cleanup must abort the CLI without reporting a successful job.
    if(controller)controller.close();
    if(group)for(const c of group.inventory())group.remove(c.Id);
    if(group&&group.inventory().length)throw new Error('Release cleanup not confirmed.');
    if(network)docker(['network','rm',network]);
    // A transport failure after local cleanup must not strand the SQL session.
    // Persist non-secret proof before destroying the journal and credentials.
    if(lifecycle)recordReleaseCleanup(lockPath,job.id,job.qualification_lease_id);
    else rmSync(root,{recursive:true,force:true});
  }
  if(!proof)throw new Error('Release qualification failed.');
  console.log('Reserved image, generated identity, scoped gateway, mTLS promotion, data path, revocation and cleanup: PASS');
  return true;
}
