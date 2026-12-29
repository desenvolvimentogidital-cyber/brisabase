import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes,createHash,X509Certificate} from 'node:crypto';
import {sealIdentity,restoreIdentity} from './cloud-identity-custody.mjs';
const root=mkdtempSync(join(tmpdir(),'bb-custody-'));
try{
  const keys=join(root,'keys'),backup=join(root,'backup');mkdirSync(keys,{mode:0o700});mkdirSync(backup,{mode:0o700});
  const keyFile=join(keys,'wrapping.key'),badKey=join(keys,'wrong.key'),file=join(backup,'identity.sealed');
  writeFileSync(keyFile,randomBytes(32),{mode:0o600,flag:'wx'});writeFileSync(badKey,randomBytes(32),{mode:0o600,flag:'wx'});
  const certPath=join(root,'cert.pem'),keyPath=join(root,'key.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=release-test.internal','-keyout',keyPath,'-out',certPath],{stdio:'ignore',timeout:10000});
  const pair={cert:readFileSync(certPath,'utf8'),key:readFileSync(keyPath,'utf8')};
  const context={workload:randomUUID(),lease:randomUUID(),role:'service',generation:2,fingerprint:createHash('sha256').update(new X509Certificate(pair.cert).raw).digest('hex')};
  sealIdentity({file,keyFile,context,pair});
  assert.throws(()=>sealIdentity({file,keyFile,context,pair}),/EEXIST/);
  const envelope=readFileSync(file);
  assert.ok(!envelope.includes(Buffer.from('PRIVATE KEY')));
  rmSync(certPath);rmSync(keyPath);
  // Cold restoration in a new process, with no original PEM files or memory.
  const runner="import {restoreIdentity} from './scripts/cloud-identity-custody.mjs';import {X509Certificate,createHash} from 'node:crypto';const [file,keyFile,raw]=process.argv.slice(1);const p=restoreIdentity({file,keyFile,context:JSON.parse(raw)});console.log(createHash('sha256').update(new X509Certificate(p.cert).raw).digest('hex'));";
  assert.equal(execFileSync(process.execPath,['--input-type=module','-e',runner,file,keyFile,JSON.stringify(context)],{encoding:'utf8',timeout:10000}).trim(),context.fingerprint);
  assert.deepEqual(restoreIdentity({file,keyFile,context}),pair);
  for(const change of [{workload:randomUUID()},{lease:randomUUID()},{role:'gateway'},{generation:3},{fingerprint:'a'.repeat(64)}]){
    assert.throws(()=>restoreIdentity({file,keyFile,context:{...context,...change}}),/restoration denied/);
  }
  assert.throws(()=>restoreIdentity({file,keyFile:badKey,context}),/restoration denied/);
  const damaged=Buffer.from(envelope);damaged[damaged.length-1]^=1;
  const bad=join(backup,'damaged.sealed');writeFileSync(bad,damaged,{mode:0o600});
  assert.throws(()=>restoreIdentity({file:bad,keyFile,context}),/restoration denied/);
  const link=join(backup,'link');symlinkSync(file,link);
  assert.throws(()=>restoreIdentity({file:link,keyFile,context}));
  chmodSync(file,0o644);assert.throws(()=>restoreIdentity({file,keyFile,context}),/Unsafe custody/);
  console.log('Encrypted identity custody, independent key, cold restore, scope/generation binding, tamper and permission denial: PASS');
}finally{rmSync(root,{recursive:true,force:true});}
