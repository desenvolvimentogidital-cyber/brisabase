// Disposable real Docker HTTPS test. Fresh private keys are never committed,
// logged, or sent in the image build context. No host ports or Docker socket.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID,X509Certificate,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,chmodSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {createScopedGateway} from './cloud-scoped-gateway.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI only.');
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const docker=args=>run('docker',args);
const dir=mkdtempSync(join(tmpdir(),'bb-tls-')),group=randomUUID(),containers=[],tags=[];
const base='node@sha256:752ea8a2f758c34002a0461bd9f1cee4f9a3c36d48494586f60ffce1fc708e0e';
let network;
try{
  const build=join(dir,'build'),operator=join(dir,'operator');mkdirSync(build);mkdirSync(operator,{mode:0o755});
  network=docker(['network','create','--internal','--driver','bridge','bb-tls-'+group]);
  docker(['pull',base]);
  const common=['--network',network,'--pull','never','--read-only','--user','10001:10001','--cap-drop','ALL','--security-opt','no-new-privileges:true','--cpus','0.25','--memory','128m','--memory-swap','128m','--pids-limit','64','--log-driver','local','--log-opt','max-size=5m','--log-opt','max-file=2'];
  // A separate client identity per fixture. Neither private key is in the
  // gateway's public release map or in an image layer.
  const clientDirs={};
  for(const name of ['gateway','foreign']){
    const secret=join(dir,'client-'+name);mkdirSync(secret,{mode:0o755});
    run('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN='+name+'.internal','-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage=clientAuth','-keyout',join(secret,'key.pem'),'-out',join(secret,'cert.pem')]);
    chmodSync(join(secret,'key.pem'),0o444);chmodSync(join(secret,'cert.pem'),0o444);
    clientDirs[name]=secret;
  }
  const trustedClientCert=readFileSync(join(clientDirs.gateway,'cert.pem'),'utf8');
  const trustedClientPin=createHash('sha256').update(new X509Certificate(trustedClientCert).raw).digest('hex');
  const serverCode="const https=require('node:https'),fs=require('node:fs'),crypto=require('node:crypto');https.createServer({key:fs.readFileSync('/identity/key.pem'),cert:fs.readFileSync('/identity/cert.pem'),ca:fs.readFileSync('/identity/client-ca.pem'),requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2'},async(req,res)=>{const peer=req.socket.getPeerCertificate();if(!req.socket.authorized||!peer.raw||crypto.createHash('sha256').update(peer.raw).digest('hex')!==process.env.CLIENT_PIN){res.writeHead(403);res.end();return}let n=0;for await(const c of req)n+=c.length;console.log('accepted request');res.end(JSON.stringify({version:process.env.RELEASE,bytes:n,method:req.method,auth:req.headers.authorization||null}))}).listen(8443,'0.0.0.0')";
  const peers={};
  for(const version of ['a','b']){
    const secret=join(dir,'identity-'+version);mkdirSync(secret,{mode:0o755});
    const servername='release-'+version+'.internal';
    run('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN='+servername,'-addext','subjectAltName=DNS:'+servername,'-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage=serverAuth','-keyout',join(secret,'key.pem'),'-out',join(secret,'cert.pem')]);
    chmodSync(join(secret,'key.pem'),0o444);chmodSync(join(secret,'cert.pem'),0o444);
    writeFileSync(join(secret,'client-ca.pem'),trustedClientCert,{mode:0o444});
    const ca=readFileSync(join(secret,'cert.pem'),'utf8');
    const fingerprint=createHash('sha256').update(new X509Certificate(ca).raw).digest('hex');
    const id=docker(['create',...common,'--mount','type=bind,src='+secret+',dst=/identity,readonly','--env','RELEASE='+version,'--env','CLIENT_PIN='+trustedClientPin,base,'node','-e',serverCode]);
    containers.push(id);docker(['start',id]);
    const inspect=JSON.parse(docker(['inspect',id]))[0];
    const host=Object.values(inspect.NetworkSettings.Networks)[0].IPAddress;
    peers[version]={id,host,port:8443,tls:{ca,servername,fingerprint}};
  }
  const route=t=>({host:t.host,port:t.port,tls:t.tls});
  const releases={a:route(peers.a),b:route(peers.b),
    wrongpeer:{...route(peers.b),tls:peers.a.tls},
    wrongpin:{...route(peers.a),tls:{...peers.a.tls,fingerprint:'0'.repeat(64)}},
    wrongname:{...route(peers.a),tls:{...peers.a.tls,servername:'release-b.internal'}}};
  assert.throws(()=>createScopedGateway({releases:{a:{host:peers.a.host,port:8443}},stateFile:'unused',requireLease:true,requireTls:true}),/Authenticated TLS required/);
  assert.throws(()=>createScopedGateway({releases,stateFile:'unused',requireLease:true,requireTls:true,requireMtls:true}),/Mutual TLS requires/);
  writeFileSync(join(operator,'releases.json'),JSON.stringify(releases),{mode:0o644});
  let generation=0;
  const select=active=>{const tmp=join(operator,'route.tmp');writeFileSync(tmp,JSON.stringify({active,previous:null,generation:++generation,expiresAt:Date.now()+25000}),{mode:0o644});renameSync(tmp,join(operator,'route.json'));};
  select('a');
  copyFileSync('scripts/cloud-scoped-gateway.mjs',join(build,'cloud-scoped-gateway.mjs'));
  writeFileSync(join(build,'entry.mjs'),"import {createScopedGateway} from './cloud-scoped-gateway.mjs';import {readFileSync} from 'node:fs';createScopedGateway({releases:JSON.parse(readFileSync('/operator/releases.json')),stateFile:'/operator/route.json',requireLease:true,requireTls:true,requireMtls:process.env.CLIENT_MODE!=='none',clientIdentity:process.env.CLIENT_MODE==='none'?null:{cert:readFileSync('/client/cert.pem','utf8'),key:readFileSync('/client/key.pem','utf8')}}).listen(8080,'0.0.0.0');\n");
  writeFileSync(join(build,'Dockerfile'),['FROM '+base,'WORKDIR /app','COPY cloud-scoped-gateway.mjs entry.mjs ./','USER 10001:10001','CMD ["node","entry.mjs"]',''].join('\n'));
  const tag='bb-tls-gateway:'+group;tags.push(tag);docker(['build','--network','none','--tag',tag,build]);
  const image=docker(['image','inspect','--format','{{.Id}}',tag]);
  const startGateway=mode=>{
    const args=['create',...common,'--mount','type=bind,src='+operator+',dst=/operator,readonly','--env','CLIENT_MODE='+mode];
    if(mode!=='none')args.push('--mount','type=bind,src='+clientDirs[mode]+',dst=/client,readonly');
    const id=docker([...args,image]);containers.push(id);docker(['start',id]);return id;
  };
  const gateway=startGateway('gateway');
  const probe="fetch('http://127.0.0.1:8080/echo',{method:'POST',body:'test-body',headers:{authorization:'Bearer fixture-only'},signal:AbortSignal.timeout(20000)}).then(async r=>console.log(JSON.stringify({status:r.status,body:await r.text()}))).catch(()=>process.exit(1))";
  const call=(id=gateway)=>JSON.parse(docker(['exec',id,'node','-e',probe]));
  let ready=false;
  for(let i=0;i<20;i++){try{if(call().status===200){ready=true;break;}}catch{}await delay(500);}
  assert.ok(ready,'TLS gateway readiness');
  assert.deepEqual(JSON.parse(call().body),{version:'a',bytes:9,method:'POST',auth:'Bearer fixture-only'});
  select('b');assert.equal(JSON.parse(call().body).version,'b');
  const count=id=>docker(['logs',id]).split('\n').filter(l=>l==='accepted request').length;
  const beforeA=count(peers.a.id),beforeB=count(peers.b.id);
  for(const invalid of ['wrongpeer','wrongpin','wrongname']){
    select(invalid);assert.equal(call().status,502,invalid+' must fail closed');
  }
  assert.equal(count(peers.a.id),beforeA,'Rejected identity must receive no HTTP request');
  assert.equal(count(peers.b.id),beforeB,'Wrong peer must receive no HTTP request');
  select('a');assert.equal(call().status,200);
  console.log('Docker HTTPS, per-release trust, name and fingerprint verification, wrong peer/pin/name rejected before HTTP and recovery: PASS');
  const beforeMutual=count(peers.a.id);
  for(const mode of ['none','foreign']){
    select('a');
    const unauthorized=startGateway(mode);
    let response;
    for(let i=0;i<20;i++){try{response=call(unauthorized);break;}catch{}await delay(500);}
    assert.equal(response?.status,502,'Gateway '+mode+' must fail mutual authentication');
    assert.equal(count(peers.a.id),beforeMutual,'Untrusted client must never reach the HTTP handler');
  }
  select('a');assert.equal(call().status,200);
  console.log('Docker mutual TLS: legitimate gateway accepted; missing and foreign client certificates rejected before HTTP: PASS');
}finally{
  for(const id of containers.reverse())try{docker(['rm','-f',id]);}catch{}
  if(network)try{docker(['network','rm',network]);}catch{}
  for(const tag of tags)try{docker(['image','rm',tag]);}catch{}
  rmSync(dir,{recursive:true,force:true});
}
