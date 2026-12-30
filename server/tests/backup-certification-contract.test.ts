import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localArtifactPath, readLocalArtifact } from '../backup/localArtifact';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { backupReplicaOptions, persistVerifiedReplica, readBackupArtifactBytes } from '../backup/backupReplica';
import { validRecoveryEvidence, RECOVERY_EVIDENCE_MAX_AGE_MS, type RecoveryTarget } from '../backup/recoveryEvidence';
import { BackupOperationLock, CLAIM_BACKUP_OPERATION, RELEASE_BACKUP_OPERATION } from '../backup/operationLock';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { assertBackupSize, readBoundedBackupStream } from '../backup/backupLimits';
import { assertComponentIntegrity } from '../backup/componentIntegrity';
import type { BackupPayload, BackupRecord } from '../backup/types';
import { encryptBackup, decryptAndVerify } from '../backup/encryption';

const routeSource = readFileSync('server/routes/backup.ts', 'utf8');

assert.match(
  routeSource,
  /function requireRestoreCertification[\s\S]*recoveryCertificationStatus[\s\S]*BACKUP_RESTORE_NOT_CERTIFIED/,
  'Backup routes must expose a fail-closed recovery-evidence guard.',
);

const guardedCalls = [...routeSource.matchAll(/if \(!await requireRestoreCertification\(res, context\(req\)\)\) return;/g)].length;
assert.equal(guardedCalls, 2, 'Both destructive restore entry points (snapshot restore and PITR) must require certification.');

const configProbe = spawnSync(
  process.execPath,
  ['--import', 'tsx', '--input-type=module', '--eval', "const { config } = await import('./server/config.ts'); console.log(JSON.stringify({enabled:config.backup.enabled,certified:config.backup.certified}));"],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      BACKUP_ENABLED: 'true',
      BACKUP_RESTORE_CERTIFIED: '',
    },
    encoding: 'utf8',
  },
);
assert.equal(configProbe.status, 0, configProbe.stderr);
assert.match(
  configProbe.stdout,
  /"enabled":true,"certified":false/,
  'Production backup creation may be enabled while destructive restore remains uncertified by default.',
);

const certifiedProbe = spawnSync(
  process.execPath,
  ['--import', 'tsx', '--input-type=module', '--eval', "const { config } = await import('./server/config.ts'); console.log(JSON.stringify({enabled:config.backup.enabled,certified:config.backup.certified}));"],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      BACKUP_ENABLED: 'true',
      BACKUP_RESTORE_CERTIFIED: 'true',
    },
    encoding: 'utf8',
  },
);
assert.equal(certifiedProbe.status, 0, certifiedProbe.stderr);
assert.match(
  certifiedProbe.stdout,
  /"enabled":true,"certified":true/,
  'The configuration flag must be available, while runtime restore additionally requires a passed drill.',
);

console.log('Backup certification contract passed: safe backup operations and destructive recovery are independently gated.');

async function testBackupReplica(): Promise<void> {
  const primary = { endpoint: 'https://storage.example.test', region: 'us-east-1', bucket: 'primary-backups', accessKey: 'primary-fixture', secretKey: 'primary-fixture-secret' };
  const env = { BACKUP_REPLICA_ENABLED: 'true', BACKUP_REPLICA_ENDPOINT: 'https://replica.example.test', BACKUP_REPLICA_BUCKET: 'independent-backups', BACKUP_REPLICA_ACCESS_KEY: 'replica-fixture', BACKUP_REPLICA_SECRET_KEY: 'replica-fixture-secret' };
  assert.equal(backupReplicaOptions({}, primary), undefined);
  assert.equal(backupReplicaOptions(env, primary)?.endpoint, env.BACKUP_REPLICA_ENDPOINT);
  assert.throws(() => backupReplicaOptions({ ...env, BACKUP_REPLICA_ENABLED: 'false' }, primary));
  for (const patch of [
    { BACKUP_REPLICA_ENDPOINT: primary.endpoint + '/' },
    { BACKUP_REPLICA_ENDPOINT: 'https://storage.example.test:9443' },
    { BACKUP_REPLICA_ENDPOINT: 'http://replica.example.test' },
    { BACKUP_REPLICA_ENDPOINT: 'https://replica.example.test/path' },
    { BACKUP_REPLICA_BUCKET: primary.bucket },
    { BACKUP_REPLICA_ACCESS_KEY: primary.accessKey },
    { BACKUP_REPLICA_SECRET_KEY: primary.secretKey },
    { BACKUP_REPLICA_SECRET_KEY: '' },
  ]) assert.throws(() => backupReplicaOptions({ ...env, ...patch }, primary));
  const objects = new Map<string, Buffer>();
  const replica = {
    async putObject(key: string, bytes: Buffer) { objects.set(key, Buffer.from(bytes)); },
    async getObject(key: string) { return objects.get(key) || null; },
  };
  const key = 'fixture-key';
  const bytes = Buffer.from('encrypted-fixture');
  await persistVerifiedReplica(replica, key, bytes);
  const unavailable = { ...replica, async getObject(): Promise<Buffer | null> { throw new Error('primary unavailable'); } };
  assert.deepEqual(await readBackupArtifactBytes(unavailable, replica, key), bytes);
  assert.deepEqual(await readBackupArtifactBytes({ ...replica, async getObject() { return null; } }, replica, key), bytes);
  await assert.rejects(readBackupArtifactBytes(unavailable, undefined, key));
  await assert.rejects(persistVerifiedReplica({ ...replica, async getObject() { return Buffer.from('corrupted'); } }, key, bytes));
  await assert.rejects(persistVerifiedReplica({ ...replica, async putObject() { throw new Error('write failed'); } }, key, bytes));
  console.log('Backup replica contract passed: distinct configuration, verified write, primary loss fallback and fail-closed replication.');
}
testBackupReplica().catch(error => { console.error(error); process.exitCode = 1; });

async function testBackupOperationLock(): Promise<void> {
  const claims = new Map<string, unknown>();
  const query = async (sql: string, params: unknown[]) => {
    const key = JSON.stringify(params.slice(0, 3));
    const token = params[3];
    if (sql === CLAIM_BACKUP_OPERATION) {
      if (claims.has(key)) return [];
      claims.set(key, token);
      return [{ token }];
    }
    assert.equal(sql, RELEASE_BACKUP_OPERATION);
    if (claims.get(key) !== token) return [];
    claims.delete(key);
    return [{ token }];
  };
  const a = new BackupOperationLock(query);
  const b = new BackupOperationLock(query);
  const scope = { organizationId: 'org', projectId: 'project', environmentId: 'env' };
  let finish!: () => void;
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const held = a.run(scope, 'restore', async () => {
    entered();
    await new Promise<void>(resolve => { finish = resolve; });
  });
  await started;
  try {
    for (const operation of ['create', 'delete', 'verify', 'retention', 'restore'] as const) {
      await assert.rejects(b.run(scope, operation, async () => assert.fail('conflicting operation entered')), /already in progress/);
    }
    await assert.rejects(a.run(scope, 'restore', async () => assert.fail('local duplicate entered')), /already in progress/);
    assert.equal(await b.run({ ...scope, environmentId: 'other' }, 'create', async () => 7), 7);
  } finally { finish(); await held; }
  await assert.rejects(b.run(scope, 'create', async () => { throw new Error('fixture failure'); }), /fixture failure/);
  assert.equal(await a.run(scope, 'delete', async () => 'released'), 'released');
  assert.equal(claims.size, 0);
  console.log('Backup operation lock contract: local and cross-instance exclusion, separate scopes and release on failure passed.');
}
testBackupOperationLock().catch(error => { console.error(error); process.exitCode = 1; });

const evidenceNow = Date.now();
const evidenceScope = { organizationId:'org', projectId:'project', environmentId:'env' };
const snapshotTarget: RecoveryTarget = {kind:'snapshot',scope:evidenceScope};
const pitrTarget: RecoveryTarget = {kind:'platform-pitr',providerProjectId:'neon-fixture'};
const validRow = {provider:'snapshot',status:'passed',started_at:new Date(evidenceNow-1000),completed_at:new Date(evidenceNow),evidence:{kind:'snapshot',scope:evidenceScope,release:'release-a',storageProvider:'minio',artifactSha256:'a'.repeat(64)}};
assert.equal(validRecoveryEvidence(validRow,snapshotTarget,'release-a','minio',false,evidenceNow),true);
for (const row of [
  {...validRow,status:'failed'},
  {...validRow,completed_at:new Date(evidenceNow+1)},
  {...validRow,started_at:new Date(evidenceNow-RECOVERY_EVIDENCE_MAX_AGE_MS-2000),completed_at:new Date(evidenceNow-RECOVERY_EVIDENCE_MAX_AGE_MS-1)},
  {...validRow,evidence:{...validRow.evidence,release:'other'}},
  {...validRow,evidence:{...validRow.evidence,scope:{...evidenceScope,environmentId:'other'}}},
  {...validRow,evidence:{...validRow.evidence,artifactSha256:'invalid'}},
  {...validRow,evidence:{...validRow.evidence,storageProvider:'other'}},
]) assert.equal(validRecoveryEvidence(row,snapshotTarget,'release-a','minio',false,evidenceNow),false);
const fixtureRow = {...validRow,provider:'local',evidence:{fixture:true,disposable:true}};
assert.equal(validRecoveryEvidence(fixtureRow,snapshotTarget,'release-a','minio',false,evidenceNow),false);
assert.equal(validRecoveryEvidence(fixtureRow,snapshotTarget,'release-a','minio',true,evidenceNow),true);
assert.equal(validRecoveryEvidence(fixtureRow,pitrTarget,'release-a','minio',true,evidenceNow),false);
const pitrRow = {...validRow,provider:'neon',evidence:{kind:'platform-pitr',release:'release-a',providerProjectId:'neon-fixture',artifactSha256:'b'.repeat(64)}};
assert.equal(validRecoveryEvidence(pitrRow,pitrTarget,'release-a','minio',false,evidenceNow),true);
assert.equal(validRecoveryEvidence(pitrRow,{...pitrTarget,providerProjectId:'different'},'release-a','minio',false,evidenceNow),false);
console.log('Recovery evidence: scoped release, provider, validity, failure, fixture separation PASS');

async function testBoundedIntegrity(): Promise<void> {
  assert.throws(() => assertBackupSize(9, 8));
  assert.throws(() => assertBackupSize(-1, 8));
  assert.deepEqual(await readBoundedBackupStream(Readable.from([Buffer.from('ab'),Buffer.from('cd')]),4),Buffer.from('abcd'));
  const oversized = Readable.from([Buffer.from('abcd'),Buffer.from('ef')]);
  await assert.rejects(readBoundedBackupStream(oversized,4),/size exceeds/);
  assert.equal(oversized.destroyed,true);
  const bytes = Buffer.from('database-fixture');
  const checksum = createHash('sha256').update(bytes).digest('hex');
  const payload = {manifest:{database:{schema:'fixture',checksum},storage:null,checksums:{'database.dump':checksum}},components:{database:{schema:'fixture',dump:bytes.toString('base64'),checksum}}} as unknown as BackupPayload;
  assert.doesNotThrow(() => assertComponentIntegrity(payload));
  const bad = structuredClone(payload);
  (bad.components.database as {dump:string}).dump = Buffer.from('corrupt').toString('base64');
  assert.throws(() => assertComponentIntegrity(bad),/checksum mismatch/);
  console.log('Backup bounded stream and actual database checksum contract PASS');
}
testBoundedIntegrity().catch(error => { console.error(error); process.exitCode = 1; });

function testBackupKeyRotation(): void {
  const original = process.env.BACKUP_ENCRYPTION_KEY;
  const prior = process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
  const oldKey = 'disposable-old-backup-key-with-32-bytes';
  const newKey = 'disposable-new-backup-key-with-32-bytes';
  try {
    delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
    process.env.BACKUP_ENCRYPTION_KEY = oldKey;
    const record = {id:'bak_'+'a'.repeat(20)} as BackupRecord;
    const oldArtifact = encryptBackup(record,'old fixture');
    process.env.BACKUP_ENCRYPTION_KEY = newKey;
    assert.throws(() => decryptAndVerify(oldArtifact), /signature verification failed/);
    process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS = oldKey;
    assert.equal(decryptAndVerify(oldArtifact),'old fixture');
    const newArtifact = encryptBackup(record,'new fixture');
    assert.equal(decryptAndVerify(newArtifact),'new fixture');
    assert.throws(() => decryptAndVerify({...oldArtifact,record:{...oldArtifact.record,signature:'0'.repeat(64)}}));
    delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
    assert.throws(() => decryptAndVerify(oldArtifact), /signature verification failed/);
    assert.equal(decryptAndVerify(newArtifact),'new fixture');
    process.env.BACKUP_ENCRYPTION_KEY = oldKey;
    assert.throws(() => decryptAndVerify(newArtifact), /signature verification failed/);
  } finally {
    if(original === undefined) delete process.env.BACKUP_ENCRYPTION_KEY; else process.env.BACKUP_ENCRYPTION_KEY=original;
    if(prior === undefined) delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS; else process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS=prior;
  }
  console.log('Backup rotation: old key recovery, new key writes, tampering and revoked key rejection PASS');
}
testBackupKeyRotation();

async function testLocalBackupPaths() {
  const dir=await mkdtemp(join(tmpdir(),'bb-artifact-contract-'));
  const id='bak_'+'a'.repeat(20), linked='bak_'+'b'.repeat(20);
  try {
    assert.throws(()=>localArtifactPath(dir,'../escape'));
    const file=localArtifactPath(dir,id);
    await writeFile(file,'fixture',{mode:0o600});
    assert.equal((await readLocalArtifact(dir,id)).toString(),'fixture');
    if(process.platform!=='win32'){
      await symlink(file,localArtifactPath(dir,linked));
      await assert.rejects(readLocalArtifact(dir,linked));
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
}
testLocalBackupPaths().catch(error=>{console.error(error);process.exitCode=1;});
