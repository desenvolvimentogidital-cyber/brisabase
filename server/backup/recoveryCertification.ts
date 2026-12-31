import { config } from '../config';
import { postgres } from '../db/postgres';
import { validRecoveryEvidence, type RecoveryTarget, type RecoveryEvidence } from './recoveryEvidence';

export type RecoveryCertificationStatus = {
  configured: boolean;
  certified: boolean;
  latestPassedDrill: null | {
    id: string;
    provider: string;
    status: string;
    started_at: string;
    completed_at?: string;
  };
};

export async function recoveryCertificationStatus(target?: RecoveryTarget): Promise<RecoveryCertificationStatus> {
  if (config.testMode) {
    return {
      configured: config.backup.certified,
      certified: config.backup.certified,
      latestPassedDrill: config.backup.certified ? { id: 'test-drill', provider: 'test', status: 'passed', started_at: new Date(0).toISOString(), completed_at: new Date(0).toISOString() } : null,
    };
  }
  const result: RecoveryCertificationStatus = { configured: config.backup.certified, certified: false, latestPassedDrill: null };
  if (!config.backup.certified || !target) return result;
  const fixture = target.kind === 'snapshot' && (config.integrationMode || process.env.BRISABASE_DISPOSABLE_RECOVERY_FIXTURE === 'true');
  // Select the latest matching attempt, not an older passed row after a failed drill.
  const rows = await postgres.query<any>(
    target.kind === 'snapshot'
      ? `SELECT id,provider,status,started_at,completed_at,evidence FROM backup_recovery_drills
         WHERE (provider='snapshot' AND evidence->>'kind'='snapshot' AND evidence->>'release'=$1 AND evidence->>'storageProvider'=$2
          AND evidence->'scope'->>'organizationId'=$3 AND evidence->'scope'->>'projectId'=$4 AND evidence->'scope'->>'environmentId'=$5)
         OR ($6::boolean AND provider='local' AND evidence->>'fixture'='true' AND evidence->>'disposable'='true')
         ORDER BY started_at DESC,id DESC LIMIT 1`
      : `SELECT id,provider,status,started_at,completed_at,evidence FROM backup_recovery_drills
         WHERE provider='neon' AND evidence->>'kind'='platform-pitr' AND evidence->>'release'=$1 AND evidence->>'providerProjectId'=$2
         ORDER BY started_at DESC,id DESC LIMIT 1`,
    target.kind === 'snapshot' ? [config.release,config.storage.provider,target.scope.organizationId,target.scope.projectId,target.scope.environmentId,fixture] : [config.release,target.providerProjectId]
  );
  const row = rows[0] as ({ id: string; provider: string; status: string; started_at: string; completed_at?: string; evidence?: RecoveryEvidence } | undefined);
  if (!row || !validRecoveryEvidence(row,target,config.release,config.storage.provider,fixture)) return result;
  const { id, provider, status, started_at, completed_at } = row;
  return { ...result, certified: true, latestPassedDrill: { id, provider, status, started_at, completed_at } };
}

export async function assertRecoveryCertified(target?: RecoveryTarget): Promise<RecoveryCertificationStatus> {
  const status = await recoveryCertificationStatus(target);
  if (!status.certified) {
    const error = new Error('Restore is disabled until BACKUP_RESTORE_CERTIFIED=true and current matching recovery evidence is recorded.');
    (error as any).code = 'BACKUP_RESTORE_NOT_CERTIFIED';
    throw error;
  }
  return status;
}
