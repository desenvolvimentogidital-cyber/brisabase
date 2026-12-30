// Real Caddy TLS and proxy contract, on a disposable GitHub runner only.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

if(process.env.GITHUB_ACTIONS!=='true'||process.env.BRISABASE_DISPOSABLE_EXECUTOR_TEST!=='true')throw new Error('Disposable CI runner only.');
const run='bb-caddy-qualification-'+randomUUID();
const network=run+'-net',backend=run+'-upstream',edge=run+'-edge';
const dir=mkdtempSync(join(tmpdir(),'bb-caddy-test-'));
const docker=args=>execFileSync('docker',args,{encoding:'utf8',timeout:120000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const remove=args=>spawnSync('docker',args,{stdio:'ignore',timeout:30000});
const env=['-e','APP_DOMAIN=app.contract.invalid','-e','STORAGE_DOMAIN=storage.contract.invalid','-e','ACME_EMAIL=ci@example.invalid','-e','HOSTING_CADDY_ASK_TOKEN=disposable-fixture-value'];
async function eventually(fn){
  for(let i=0;i<45;i++){try{if(await fn())return;}catch{}await delay(1000);}
  throw new Error('Disposable HTTPS readiness timed out.');
}
function imageId(tag){
  docker(['pull',tag]);
  const image=docker(['image','inspect','--format','{{.Id}}',tag]);
  assert.match(image,/^sha256:[a-f0-9]{64}$/);
  return image;
}
try{
  const caddy=imageId('caddy:2.10.2-alpine');
  const node=imageId('node:22.18.0-bookworm-slim');
  console.log('Immutable test images:',caddy,node);
  const original=resolve('deploy/Caddyfile');
  const fixture=resolve('scripts/hosting-caddy-fixture.mjs');
  const cfg=readFileSync(original,'utf8');
  const email='  email {$ACME_EMAIL}';
  assert.equal(cfg.split(email).length,2);
  const local=join(dir,'Caddyfile');
  // The sole config change is the local issuer; no production routes are replaced.
  writeFileSync(local,cfg.replace(email,'  local_certs\n  skip_install_trust'),{mode:0o644});
  docker(['network','create',network]);
  docker(['run','-d','--pull','never','--name',backend,'--network',network,'--network-alias','brisabase','-e','BRISABASE_DISPOSABLE_CADDY_FIXTURE=true','--mount','type=bind,source='+fixture+',target=/fixture.mjs,readonly',node,'node','/fixture.mjs']);
  docker(['run','--rm','--pull','never','--network',network,...env,'--mount','type=bind,source='+original+',target=/etc/caddy/Caddyfile,readonly',caddy,'caddy','validate','--config','/etc/caddy/Caddyfile','--adapter','caddyfile']);
  docker(['run','-d','--pull','never','--name',edge,'--network',network,'-p','127.0.0.1::443',...env,'--mount','type=bind,source='+local+',target=/etc/caddy/Caddyfile,readonly',caddy,'caddy','run','--config','/etc/caddy/Caddyfile','--adapter','caddyfile']);
  const mapping=docker(['port',edge,'443/tcp']);
  assert.match(mapping,/^127\.0\.0\.1:\d+$/);
  const port=mapping.split(':')[1],ca=join(dir,'root.crt');
  await eventually(()=>{
    if(!existsSync(ca))docker(['cp',edge+':/data/caddy/pki/authorities/local/root.crt',ca]);
    return existsSync(ca)&&readFileSync(ca,'utf8').includes('BEGIN CERTIFICATE');
  });
  function request(host,path,extra=[]){
    return spawnSync('curl',['--noproxy','*','--http1.1','--silent','--show-error','--max-time','10','--cacert',ca,'--resolve',host+':'+port+':127.0.0.1',...extra,'--write-out','\n%{http_code}','https://'+host+':'+port+path],{encoding:'utf8',timeout:15000,maxBuffer:65536});
  }
  function expect(host,path,status,body,extra=[]){
    const r=request(host,path,extra);
    assert.equal(r.status,0,'TLS request failed for '+host+path);
    assert.equal(r.stdout.split('\n').at(-1),String(status));
    if(body!==undefined)assert.equal(r.stdout.slice(0,-4),body);
  }
  await eventually(()=>{expect('app.contract.invalid','/health/required',200,'platform healthy');return true;});
  expect('verified-host.contract.invalid','/index.html',200,'isolated hosting fixture',['--header','Cookie: fixture=1','--header','Authorization: fixture']);
  expect('verified-host.contract.invalid','/index.html',404,undefined,['--header','Upgrade: websocket']);
  expect('app.contract.invalid','/internal/hosting/domain-authorized',404);
  expect('verified-host.contract.invalid','/internal/hosting/domain-authorized',404);
  expect('verified-host.contract.invalid','/health/required',404);
  for(const host of ['pending-host.contract.invalid','unknown-host.contract.invalid']){
    const denied=request(host,'/');
    assert.equal(denied.status,35,'Unauthorized SNI must fail the TLS handshake: '+host);
    assert.equal(denied.stdout.trim(),'000');
  }
  console.log('Caddy actual TLS with local CA, authorized SNI, denied unknown SNI, header isolation and internal ask denial: PASS');
}finally{
  remove(['rm','-fv',edge]);
  remove(['rm','-fv',backend]);
  remove(['network','rm',network]);
  rmSync(dir,{recursive:true,force:true});
}
