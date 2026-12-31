import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { S3StorageAdapter } from '../storage/s3StorageAdapter';
import { persistVerifiedReplica, readBackupArtifactBytes } from '../backup/backupReplica';
import { encryptBackup, decryptAndVerify } from '../backup/encryption';
import { assertBackupArtifactScope } from '../backup/artifactScope';
import type { BackupArtifact, BackupPayload, BackupRecord } from '../backup/types';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const dir = process.env.DRILL_DIR!;
assert.equal(process.env.BRISABASE_DISPOSABLE_BACKUP_DRILL, 'true');
assert.ok(dir && process.env.BACKUP_ENCRYPTION_KEY);
function adapter(role: 'PRIMARY' | 'REPLICA' | 'TARGET', bucket: string) {
  const endpoint = process.env['DRILL_' + role + '_ENDPOINT'];
  const accessKey = process.env['DRILL_' + role + '_USER'];
  const secretKey = process.env['DRILL_' + role + '_SECRET'];
  assert.ok(endpoint && accessKey && secretKey);
  assert.equal(new URL(endpoint).hostname, '127.0.0.1');
  return new S3StorageAdapter({ endpoint, accessKey, secretKey, bucket, region: 'us-east-1' });
}
const primary = adapter('PRIMARY', 'primary-fixtures');
const replica = adapter('REPLICA', 'replica-fixtures');
const target = adapter('TARGET', 'target-fixtures');
const key = 'qualification/encrypted.bbbak';
const objectKey = 'qualification/proof.bin';
const object = Buffer.from([0, 1, 2, 127, 128, 255]);
const scope = { organizationId: 'fixture-org', projectId: 'fixture-project', environmentId: 'fixture-env' };
async function main() {
  if (process.argv[2] === 'capture') {
    const dump = await readFile(join(dir, 'source.dump'));
    await primary.putObject(objectKey, object, 'application/octet-stream');
    const bytes = await primary.getObject(objectKey);
    assert.deepEqual(bytes, object);
    const createdAt = new Date().toISOString();
    const id = 'bak_' + randomUUID().replaceAll('-', '').slice(0, 20);
    const record: BackupRecord = { ...scope, id, createdAt, completedAt: createdAt, type: 'full', status: 'completed', components: ['database', 'storage'], walPosition: 'fixture-snapshot', sizeBytes: 0, checksum: '', cipherChecksum: '', signature: '', encryption: 'aes-256-gcm', integrity: 'pending', createdBy: 'fixture' };
    const payload: BackupPayload = { schemaVersion: '2.0', createdAt, scope, walPosition: record.walPosition,
      manifest: { schemaVersion: '2.0', backupId: id, createdAt, organization: scope.organizationId, project: scope.projectId, environment: scope.environmentId, database: { format: 'pg_dump-custom', schema: 'public', dumpFile: 'database.dump', checksum: sha(dump) }, storage: { buckets: 1, objects: 1, versions: 0, checksum: sha(object) }, checksums: { 'database.dump': sha(dump), [objectKey]: sha(object) } },
      components: { database: { dump: dump.toString('base64') }, storage: { bytes: object.toString('base64') } } };
    const artifact = encryptBackup(record, JSON.stringify(payload));
    const serialized = Buffer.from(JSON.stringify(artifact));
    await primary.putObject(key, serialized, 'application/json');
    await persistVerifiedReplica(replica, key, serialized);
    assert.deepEqual(await replica.getObject(key), serialized);
    // Retain only catalog metadata; remove the source dump from the runner before recovery.
    await writeFile(join(dir, 'catalog.json'), JSON.stringify({ record: artifact.record, artifactSha: sha(serialized), capturedMs: Date.parse(createdAt) }), { mode: 0o600 });
    const { unlink } = await import('node:fs/promises');
    await unlink(join(dir, 'source.dump'));
    return;
  }
  const catalog = JSON.parse(await readFile(join(dir, 'catalog.json'), 'utf8')) as { record: BackupRecord; artifactSha: string; capturedMs: number };
  if (process.argv[2] === 'recover') {
    await assert.rejects(primary.getObject(key));
    const bytes = await readBackupArtifactBytes(primary, replica, key);
    assert.ok(bytes);
    assert.equal(sha(bytes), catalog.artifactSha);
    const artifact = JSON.parse(bytes.toString('utf8')) as BackupArtifact;
    const payload = JSON.parse(decryptAndVerify(artifact)) as BackupPayload;
    assertBackupArtifactScope(catalog.record, artifact, payload, scope);
    assert.throws(() => assertBackupArtifactScope(catalog.record, artifact, payload, { ...scope, projectId: 'other-project' }));
    const tampered = { ...artifact, ciphertext: Buffer.from('corrupt').toString('base64') };
    assert.throws(() => decryptAndVerify(tampered));
    const originalKey = process.env.BACKUP_ENCRYPTION_KEY;
    const priorKey = process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
    try {
      delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
      process.env.BACKUP_ENCRYPTION_KEY = 'wrong-disposable-fixture-key';
      assert.throws(() => decryptAndVerify(artifact));
      process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS = originalKey;
      assert.deepEqual(JSON.parse(decryptAndVerify(artifact)), payload);
      delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
      assert.throws(() => decryptAndVerify(artifact));
    } finally {
      process.env.BACKUP_ENCRYPTION_KEY = originalKey;
      if (priorKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS; else process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS = priorKey;
    }
    const dump = Buffer.from((payload.components.database as { dump: string }).dump, 'base64');
    const restored = Buffer.from((payload.components.storage as { bytes: string }).bytes, 'base64');
    assert.equal(sha(dump), payload.manifest.database?.checksum);
    assert.equal(sha(restored), payload.manifest.checksums[objectKey]);
    assert.equal(await target.getObject(objectKey), null);
    await target.putObject(objectKey, restored, 'application/octet-stream');
    assert.deepEqual(await target.getObject(objectKey), object);
    await writeFile(join(dir, 'restored.dump'), dump, { mode: 0o600 });
    return;
  }
  assert.equal(process.argv[2], 'evidence');
  const lossMs = Number(process.env.DRILL_LOSS_MS);
  assert.ok(Number.isSafeInteger(lossMs) && lossMs >= catalog.capturedMs);
  const rpoMs = lossMs - catalog.capturedMs;
  const rtoMs = Date.now() - lossMs;
  assert.ok(rpoMs <= 86_400_000 && rtoMs <= 3_600_000);
  console.log(JSON.stringify({ gate: 'independent-backup-fixture', sha: process.env.GITHUB_SHA || 'local', artifactSha256: catalog.artifactSha, rpoMs, rtoMs, sourcePostgres: 'stopped', sourceStorage: 'stopped', cleanDatabase: 'verified-by-shell', cleanObjects: 'verified', scopeMismatch: 'rejected', corruptArtifact: 'rejected', wrongKey: 'rejected', previousKeyRecovery: 'verified', removedPreviousKey: 'rejected', limitation: 'single-runner disposable component drill; catalog metadata and key retained; not full platform or physical-host recovery' }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
