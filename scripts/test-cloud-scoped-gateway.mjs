// Actual Docker HTTP streaming data plane, no published host ports and no socket mount.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,copyFileSync,mkdirSync,chmodSync,renameSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {QualificationHost} from './cloud-executor-qualification.mjs';
import {createScopedGateway} from './cloud-scoped-gateway.mjs';
import {QualificationRouteController} from './cloud-route-controller.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:120000,maxBuffer:12*1024*1024}).trim();
const group=randomUUID(),dir=mkdtempSync(join(tmpdir(),'bb-stream-gateway-')),tags=[],networks=[];
const label='io.brisabase.executor.qualification';
const base='node@sha256:752ea8a2f758c34002a0461bd9f1cee4f9a3c36d48494586f60ffce1fc708e0e';
let scoped,gatewayId,controller;
try{
  chmodSync(dir,0o755);
  const build=join(dir,'build'),operator=join(dir,'operator');mkdirSync(build);mkdirSync(operator,{mode:0o755});
  const network=docker(['network','create','--driver','bridge','--internal','--label',label+'='+group,'bb-stream-'+group]);networks.push(network);
  docker(['pull',base]);
  const images=[];
  for(const version of ['a','b']){
    const tag='bb-stream:'+group+'-'+version;tags.push(tag);
    const code="const http=require('node:http');http.createServer(async(req,res)=>{if(req.url==='/health'){res.end('ok');return}if(req.url==='/slow'){return}if(req.url==='/missing'){res.writeHead(404);res.end('missing');return}if(req.url==='/echo'){let n=0;for await(const c of req)n+=c.length;res.setHeader('x-method',req.method);res.end(JSON.stringify({bytes:n,auth:req.headers.authorization||null,forwarded:req.headers['x-forwarded-for']||null,forbidden:req.headers['x-drop']||null}));return}if(req.url==='/stream'){res.write('x'.repeat(65536));setTimeout(()=>res.end('y'.repeat(65536)),30);return}res.end('version-"+version+"')}).listen(8080,'0.0.0.0')";
    const health="fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))";
    writeFileSync(join(build,'Dockerfile'),['FROM '+base,'HEALTHCHECK --interval=1s --timeout=2s --retries=3 CMD '+JSON.stringify(['node','-e',health]),'CMD '+JSON.stringify(['node','-e',code]),''].join('\n'));
    docker(['build','--network','none','--tag',tag,build]);images.push(docker(['image','inspect','--format','{{.Id}}',tag]));
  }
  const host=new QualificationHost({approved:images,lockPath:join(dir,'lock'),policy:{count:2,cpuMillis:500,memoryMiB:256,reserveCpuMillis:750,reserveMemoryMiB:768},networks:{[group]:network}});
  scoped=host.forGroup(group);
  const a=await scoped.start({image:images[0],cpuMillis:250,memoryMiB:128});
  const b=await scoped.start({image:images[1],cpuMillis:250,memoryMiB:128});
  const ip=id=>Object.values(scoped.inventory().find(c=>c.Id===id).NetworkSettings.Networks)[0].IPAddress;
  const releases={a:{host:ip(a),port:8080},b:{host:ip(b),port:8080},refused:{host:ip(a),port:8081}};
  assert.throws(()=>createScopedGateway({releases:{bad:{host:'169.254.169.254',port:8080}},stateFile:'unused'}),/Invalid fixed/);
  writeFileSync(join(operator,'releases.json'),JSON.stringify(releases),{mode:0o644});
  const setRoute=(active,previous,generation)=>{const tmp=join(operator,'route.tmp');writeFileSync(tmp,JSON.stringify({active,previous,generation,expiresAt:Date.now()+29000}),{mode:0o644});renameSync(tmp,join(operator,'route.json'));};
  setRoute('a',null,1);
  copyFileSync('scripts/cloud-scoped-gateway.mjs',join(build,'cloud-scoped-gateway.mjs'));
  copyFileSync('scripts/cloud-scoped-gateway-fixture.mjs',join(build,'cloud-scoped-gateway-fixture.mjs'));
  const gatewayTag='bb-stream:'+group+'-gateway';tags.push(gatewayTag);
  writeFileSync(join(build,'Dockerfile'),['FROM '+base,'WORKDIR /app','COPY cloud-scoped-gateway*.mjs ./','USER 10001:10001','CMD ["node","cloud-scoped-gateway-fixture.mjs"]',''].join('\n'));
  docker(['build','--network','none','--tag',gatewayTag,build]);
  const gatewayImage=docker(['image','inspect','--format','{{.Id}}',gatewayTag]);
  gatewayId=docker(['create','--network',network,'--pull','never','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--cpus','0.25','--memory','128m','--memory-swap','128m','--pids-limit','64','--mount','type=bind,src='+operator+',dst=/operator,readonly','--env','BRISABASE_DISPOSABLE_GATEWAY=true',gatewayImage]);
  docker(['start',gatewayId]);
  const inspect=JSON.parse(docker(['inspect',gatewayId]))[0];
  assert.equal(inspect.Config.User,'10001:10001');
  assert.equal(Object.keys(inspect.HostConfig.PortBindings||{}).length,0);
  assert.equal(inspect.Mounts.length,1);assert.equal(inspect.Mounts[0].RW,false);assert.equal(inspect.Mounts[0].Destination,'/operator');
  const probe="const [path,method,size]=process.argv.slice(1);const http=require('node:http');const q=http.request({host:'127.0.0.1',port:8080,path,method,headers:{authorization:'Bearer fixture-only','x-forwarded-for':'spoofed',connection:'x-drop','x-drop':'bad',...(Number(size)?{'content-length':size}:{})}},r=>{const parts=[];r.on('data',c=>parts.push(c));r.on('end',()=>console.log(JSON.stringify({status:r.statusCode,headers:r.headers,body:Buffer.concat(parts).toString('base64')})))});q.on('error',()=>process.exit(1));if(Number(size))q.write(Buffer.alloc(Number(size),120));q.end()";
  const call=(path='/',method='GET',size=0)=>{const r=JSON.parse(docker(['exec',gatewayId,'node','-e',probe,path,method,String(size)]));return {...r,body:Buffer.from(r.body,'base64').toString()};};
  let ready=false;
  for(let i=0;i<20;i++){try{if(call().status===200){ready=true;break;}}catch{}await delay(500);}
  assert.ok(ready,'gateway must become ready');
  assert.equal(call().body,'version-a');
  const echo=call('/echo','POST',256*1024);assert.equal(echo.status,200);assert.equal(echo.headers['x-method'],'POST');
  assert.deepEqual(JSON.parse(echo.body),{bytes:262144,auth:'Bearer fixture-only',forwarded:null,forbidden:null});
  assert.equal(call('/stream').body.length,131072);
  assert.equal(call('/missing').status,404);
  assert.equal(call('/echo','POST',2*1024*1024+1).status,413);
  assert.equal(call('http://169.254.169.254/').status,400);
  // Deterministically exercise both classes of failure: a live IP with a
  // closed port must refuse; a live HTTP server that never replies must time out.
  setRoute('refused','a',2);
  const refused=call();assert.equal(refused.status,502);
  assert.equal(refused.body,'Gateway request unavailable');
  setRoute('a',null,3);
  const slow=call('/slow');assert.equal(slow.status,504);
  assert.equal(slow.body,'Gateway request unavailable');
  assert.equal(call().body,'version-a');
  setRoute('b','a',4);assert.equal(call().body,'version-b');
  docker(['stop','--time','1',b]);
  const unavailable=call();
  // Stopping Docker may produce ECONNREFUSED, a reset, or a dropped packet
  // until connect deadline, depending on bridge/ARP state.
  assert.ok([502,504].includes(unavailable.status),'Stopped upstream must return a bounded gateway error');
  assert.equal(unavailable.body,'Gateway request unavailable');
  const stoppedState=JSON.parse(readFileSync(join(operator,'route.json'),'utf8'));
  assert.equal(stoppedState.active,'b');assert.equal(stoppedState.previous,'a');assert.equal(stoppedState.generation,4);
  console.log('Connection refusal 502, response timeout 504, stopped upstream fail-closed and no implicit replay: PASS');
  // Controller alone rolls back; data plane does not replay a request.
  setRoute('a',null,5);assert.equal(call().body,'version-a');
  docker(['restart',gatewayId]);
  for(let i=0;i<20;i++){try{if(call().status===200)break;}catch{}await delay(500);}
  assert.equal(call().body,'version-a');
  setRoute('unknown',null,6);assert.equal(call().status,503);
  console.log('Docker gateway direct HTTP, streaming, POST, fixed routes, header filtering, limits, restart and rollback pointer: PASS');
  // Withdraw all traffic before restoring/re-enrolling a release. Docker may
  // legitimately allocate a different address when a container restarts.
  setRoute(null,null,7);
  assert.equal(call().status,503);
  docker(['start',b]);
  for(let i=0;i<20;i++){if(scoped.reconcile().healthy.includes(b))break;await delay(500);}
  assert.ok(scoped.reconcile().healthy.includes(b));
  const routeFile=join(operator,'route.json');
  const currentA=ip(a),currentB=ip(b);
  assert.ok(currentA&&currentB&&currentA!==currentB);
  const refreshed={a:{host:currentA,port:8080},b:{host:currentB,port:8080}};
  const identities={a:{...refreshed.a,containerId:a,image:images[0]},b:{...refreshed.b,containerId:b,image:images[1]}};
  const policy={stateFile:routeFile,auditFile:join(dir,'route-audit.jsonl'),group,networkId:network,releases:identities,ttlMs:6000};
  // Always test the negative case, including when Docker retained the old IP.
  // Point b's ID at a's address; controller must refuse the mismatched tuple.
  const staleHost=releases.b.host!==currentB?releases.b.host:currentA;
  controller=new QualificationRouteController({...policy,releases:{...identities,b:{...identities.b,host:staleHost}}});
  assert.throws(()=>controller.promote('b',7),/identity or health rejected/);
  assert.equal(controller.snapshot().active,null);
  assert.equal(call().status,503);
  controller.close();controller=null;
  // Re-enrollment is an explicit operator action in this disposable fixture,
  // not automatic acceptance of any IP. Reload the fixed gateway map with the
  // route withdrawn, then let the controller validate identity before promotion.
  const mapTmp=join(operator,'releases.tmp');
  writeFileSync(mapTmp,JSON.stringify(refreshed),{mode:0o644});
  renameSync(mapTmp,join(operator,'releases.json'));
  docker(['restart',gatewayId]);
  let withdrawn=false;
  for(let i=0;i<20;i++){try{if(call().status===503){withdrawn=true;break;}}catch{}await delay(500);}
  assert.ok(withdrawn,'Reloaded gateway must start with no active route');
  console.log('Restart IP reassignment, stale identity rejection and explicit operator re-enrollment: PASS');
  controller=new QualificationRouteController(policy);
  assert.throws(()=>new QualificationRouteController(policy),/EEXIST/);
  assert.equal(controller.promote('a',7).active,'a');
  assert.equal(call().body,'version-a');
  assert.throws(()=>controller.promote('b',7),/Generation conflict/);
  controller.promote('b',8);assert.equal(call().body,'version-b');
  controller.start(1000);
  docker(['stop','--time','1',b]);
  for(let i=0;i<20&&controller.snapshot().active!=='a';i++)await delay(500);
  assert.equal(controller.snapshot().active,'a');
  assert.equal(call().body,'version-a');
  assert.match(readFileSync(policy.auditFile,'utf8'),/automatic-rollback/);
  controller.close();controller=null;
  await delay(6500);
  assert.equal(call().status,503,'Gateway must reject expired controller lease');
  controller=new QualificationRouteController(policy);
  controller.reconcile();assert.equal(call().body,'version-a');
  docker(['stop','--time','1',a]);
  controller.reconcile();assert.equal(call().status,503);
  console.log('Exclusive operator controller, Docker identity checks, automatic rollback, expiring route lease and restart recovery: PASS');
}finally{
  if(controller)controller.close();
  if(gatewayId)try{docker(['rm','-f',gatewayId]);}catch{}
  if(scoped)for(const c of scoped.inventory())scoped.remove(c.Id);
  for(const n of networks)try{docker(['network','rm',n]);}catch{}
  for(const tag of tags)try{docker(['image','rm',tag]);}catch{}
  rmSync(dir,{recursive:true,force:true});
}
