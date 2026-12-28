// Real loopback HTTP release switching, no external traffic or deployment.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalReleaseRouter } from './cloud-local-release-router.mjs';
const dir=mkdtempSync(join(tmpdir(),'bb-route-')),servers=[];
const listen=async server=>{servers.push(server);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});return server.address().port;};
const fixture=async(name,healthy=true)=>{
  const state={healthy};
  const server=createServer((req,res)=>{if(req.url==='/health'){res.writeHead(state.healthy?200:503);res.end();return;}res.writeHead(state.healthy?200:503);res.end(name);});
  return {state,port:await listen(server)};
};
try{
  const a=await fixture('version-a'),b=await fixture('version-b'),bad=await fixture('broken',false);
  const file=join(dir,'routes.json');
  const options={releases:{a:a.port,b:b.port,bad:bad.port},stateFile:file};
  const router=new LocalReleaseRouter(options);
  const port=await listen(router.listener());
  const url='http://127.0.0.1:'+port;
  assert.equal((await fetch(url)).status,503);
  assert.equal((await router.promote('a',0)).generation,1);
  assert.equal(await (await fetch(url)).text(),'version-a');
  await assert.rejects(()=>router.promote('bad',1),/health check/);
  await assert.rejects(()=>router.promote('unknown',1),/not approved/);
  assert.equal(await (await fetch(url)).text(),'version-a');
  const race=await Promise.allSettled([router.promote('b',1),router.promote('a',1)]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.deepEqual(router.snapshot(),{active:'b',previous:'a',generation:2});
  assert.equal(await (await fetch(url)).text(),'version-b');
  // Read persisted release pointer in a new controller (no previous memory).
  const restored=new LocalReleaseRouter(options);
  const restoredUrl='http://127.0.0.1:'+await listen(restored.listener());
  assert.equal(await (await fetch(restoredUrl)).text(),'version-b');
  b.state.healthy=false;
  assert.equal(await (await fetch(restoredUrl)).text(),'version-a');
  assert.deepEqual(restored.snapshot(),{active:'a',previous:null,generation:3});
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),restored.snapshot());
  b.state.healthy=true;
  await restored.promote('b',3);
  await restored.rollback(4);
  assert.equal(await (await fetch(restoredUrl)).text(),'version-a');
  assert.equal((await fetch(restoredUrl,{method:'POST',body:'x'})).status,400);
  assert.equal((await fetch(restoredUrl+'/other')).status,400);
  a.state.healthy=false;
  assert.equal((await fetch(restoredUrl)).status,503);
  // Corrupt/foreign state must not direct traffic to an arbitrary endpoint.
  writeFileSync(file,JSON.stringify({active:'unknown',previous:null,generation:9}));
  assert.throws(()=>new LocalReleaseRouter(options),/Invalid persisted/);
  console.log('Loopback HTTP release promotion, conflict, unhealthy candidate rejection, restart, automatic recovery, manual rollback and fail-closed routing: PASS');
}finally{
  await Promise.all(servers.map(server=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})));
  rmSync(dir,{recursive:true,force:true});
}
