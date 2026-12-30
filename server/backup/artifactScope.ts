import type { BackupArtifact, BackupContext, BackupPayload, BackupRecord } from './types';
type Scope = Pick<BackupContext, 'organizationId' | 'projectId' | 'environmentId'>;
export const MAX_BACKUP_CHAIN = 128;
export function sameBackupScope(a: Scope, b: Scope): boolean {
  return a.organizationId === b.organizationId && a.projectId === b.projectId && a.environmentId === b.environmentId;
}
export function assertBackupArtifactScope(record: BackupRecord, artifact: BackupArtifact, payload: BackupPayload, expected: Scope): void {
  if (!artifact?.record || !payload?.scope || !payload?.manifest ||
      !sameBackupScope(record, expected) || !sameBackupScope(artifact.record, expected) ||
      !sameBackupScope(payload.scope, expected) || record.id !== artifact.record.id ||
      payload.manifest.backupId !== record.id || payload.manifest.organization !== expected.organizationId ||
      payload.manifest.project !== expected.projectId || payload.manifest.environment !== expected.environmentId ||
      record.checksum !== artifact.record.checksum || artifact.payloadChecksum !== record.checksum ||
      record.baseBackupId !== payload.baseBackupId || artifact.record.baseBackupId !== payload.baseBackupId ||
      record.encryption !== 'aes-256-gcm' || artifact.record.encryption !== 'aes-256-gcm' ||
      payload.schemaVersion !== '2.0' || payload.manifest.schemaVersion !== '2.0') {
    throw new Error('Backup artifact identity, scope or chain does not match the catalog.');
  }
}
