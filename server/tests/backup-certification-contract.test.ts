import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { backupReplicaOptions, persistVerifiedReplica, readBackupArtifactBytes } from '../backup/backupReplica';

const routeSource = readFileSync('server/routes/backup.ts', 'utf8');

assert.match(
  routeSource,
  /function requireRestoreCertification[\s\S]*recoveryCertificationStatus[\s\S]*BACKUP_RESTORE_NOT_CERTIFIED/,
  'Backup routes must expose a fail-closed recovery-evidence guard.',
);

const guardedCalls = [...routeSource.matchAll(/if \(!await requireRestoreCertification\(res\)\) return;/g)].length;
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
