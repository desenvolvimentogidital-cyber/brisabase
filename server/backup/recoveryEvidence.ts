export type RecoveryScope = { organizationId: string; projectId: string; environmentId: string };
export type RecoveryTarget = { kind: 'snapshot'; scope: RecoveryScope } | { kind: 'platform-pitr'; providerProjectId: string };
export type RecoveryEvidence = { fixture?: unknown; disposable?: unknown; release?: unknown; kind?: unknown; scope?: unknown; providerProjectId?: unknown; artifactSha256?: unknown; storageProvider?: unknown };
export const RECOVERY_EVIDENCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function validRecoveryEvidence(row: { provider: string; status: string; started_at: string | Date; completed_at?: string | Date | null; evidence?: RecoveryEvidence }, target: RecoveryTarget, release: string, storageProvider: string, allowFixture: boolean, now = Date.now()): boolean {
  const completed = row.completed_at ? new Date(row.completed_at).getTime() : NaN;
  const started = new Date(row.started_at).getTime();
  if (row.status !== 'passed' || !Number.isFinite(completed) || !Number.isFinite(started) || started > completed || completed > now || now - completed > RECOVERY_EVIDENCE_MAX_AGE_MS) return false;
  const evidence = row.evidence;
  if (!evidence || typeof evidence !== 'object') return false;
  // Only the explicitly disposable local/homologation compose exercise may
  // authorize its own fixture. Never authorize a platform PITR with a fixture.
  if (evidence.fixture === true || evidence.disposable === true) return allowFixture && target.kind === 'snapshot' && row.provider === 'local' && evidence.fixture === true && evidence.disposable === true;
  if (!release || evidence.release !== release || evidence.kind !== target.kind || typeof evidence.artifactSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(evidence.artifactSha256)) return false;
  if (target.kind === 'platform-pitr') return row.provider === 'neon' && Boolean(target.providerProjectId) && evidence.providerProjectId === target.providerProjectId;
  if (row.provider !== 'snapshot' || evidence.storageProvider !== storageProvider || !evidence.scope || typeof evidence.scope !== 'object') return false;
  const scope = evidence.scope as Partial<RecoveryScope>;
  return scope.organizationId === target.scope.organizationId && scope.projectId === target.scope.projectId && scope.environmentId === target.scope.environmentId;
}
