// Real Docker networks and HTTP release recovery. No Docker ports published.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {QualificationHost} from './cloud-executor-qualification.mjs';
import {LocalReleaseRouter} from './cloud-local-release-router.mjs';
import {dockerHttpEndpoint} from './cloud-docker-http-endpoint.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024}).trim();
const group=randomUUID(),foreignGroup=randomUUID(),dir=mkdtempSync(join(tmpdir(),'bb-docker-route-'));
const networks=[],tags=[],servers=[];let scoped,foreign;
const label='io.brisabase.executor.qualification';
const listen=async server=>{servers.push(server);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});return server.address().port;};
try{
  for(const g of [group,foreignGroup]){
    const id=docker(['network','create','--driver','bridge','--internal','--label',label+'='+g,'bb-net-'+g]);networks.push(id);
  }
  const base='node@sha256:752ea8a2f758c34002a0461bd9f1cee4f9a3c36d48494586f60ffce1fc708e0e';
  docker(['pull',base]);
  const ids=[];
  for(const version of ['a','b']){
    const tag='bb-route:'+group+'-'+version;tags.push(tag);
    const code="require('node:http').createServer((req,res)=>{res.writeHead(200);res.end(req.url==='/health'?'ok':'version-"+version+"')}).listen(8080,'0.0.0.0')";
    const health="fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))";
    writeFileSync(join(dir,'Dockerfile'),['FROM '+base,'HEALTHCHECK --interval=1s --timeout=2s --retries=3 CMD '+JSON.stringify(['node','-e',health]),'CMD '+JSON.stringify(['node','-e',code]),''].join('\n'));
    docker(['build','--network','none','--tag',tag,dir]);ids.push(docker(['image','inspect','--format','{{.Id}}',tag]));
  }
  const options={approved:ids,lockPath:join(dir,'lock'),policy:{count:4,cpuMillis:1000,memoryMiB:512,reserveCpuMillis:500,reserveMemoryMiB:512},networks:{[group]:networks[0],[foreignGroup]:networks[1]}};
  const host=new QualificationHost(options);
  scoped=host.forGroup(group);foreign=host.forGroup(foreignGroup);
  const spec=image=>({image,cpuMillis:250,memoryMiB:128});
  const a=await scoped.start(spec(ids[0])),b=await scoped.start(spec(ids[1]));
  const gateway=await scoped.start(spec(ids[0])),other=await foreign.start(spec(ids[0]));
  for(const c of [...scoped.inventory(),...foreign.inventory()]){
    assert.equal(Object.keys(c.HostConfig.PortBindings||{}).length,0);
    assert.equal(Object.keys(c.NetworkSettings.Networks).length,1);
  }
  const opts={group,networkId:networks[0],gatewayId:gateway};
  const pa=await listen(dockerHttpEndpoint({...opts,targetId:a}));
  const pb=await listen(dockerHttpEndpoint({...opts,targetId:b}));
  const denied=await listen(dockerHttpEndpoint({...opts,targetId:other}));
  assert.equal((await fetch('http://127.0.0.1:'+denied+'/health')).status,503);
  const aIp=Object.values(scoped.inventory().find(c=>c.Id===a).NetworkSettings.Networks)[0].IPAddress;
  // Actual cross-bridge request must fail, independent of adapter's scope check.
  const foreignProbe="fetch('http://'+process.argv[1]+':8080/health',{signal:AbortSignal.timeout(1200)}).then(()=>process.exit(1)).catch(()=>process.exit(0))";
  docker(['exec',other,'node','-e',foreignProbe,aIp]);
  const routeOptions={releases:{a:pa,b:pb},stateFile:join(dir,'route.json')};
  const router=new LocalReleaseRouter(routeOptions);
  const url='http://127.0.0.1:'+await listen(router.listener());
  await router.promote('a',0);assert.equal(await(await fetch(url)).text(),'version-a');
  await router.promote('b',1);assert.equal(await(await fetch(url)).text(),'version-b');
  docker(['stop','--time','1',b]);
  // Simulate restarting routing controller after the active container stops.
  const restored=new LocalReleaseRouter(routeOptions);
  const restoredUrl='http://127.0.0.1:'+await listen(restored.listener());
  assert.equal(await(await fetch(restoredUrl)).text(),'version-a');
  assert.deepEqual(restored.snapshot(),{active:'a',previous:null,generation:3});
  await assert.rejects(()=>restored.promote('b',3),/health check/);
  assert.equal(await(await fetch(restoredUrl)).text(),'version-a');
  docker(['stop','--time','1',a]);
  assert.equal((await fetch(restoredUrl)).status,503);
  console.log('Real Docker internal networks, cross-group denial, HTTP version switch, restart recovery and fail-closed routing: PASS');
}finally{
  await Promise.all(servers.map(s=>new Promise(resolve=>{s.close(resolve);s.closeAllConnections();})));
  for(const controller of [scoped,foreign])if(controller)for(const c of controller.inventory())controller.remove(c.Id);
  for(const n of networks)try{docker(['network','rm',n]);}catch{}
  for(const tag of tags)try{docker(['image','rm',tag]);}catch{}
  rmSync(dir,{recursive:true,force:true});
}
