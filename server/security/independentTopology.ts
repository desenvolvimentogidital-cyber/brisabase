import type { ExternalProviderProfile } from './externalProviderPolicy';

type Topology = {
  deploymentMode: string; databaseUrl: string; databaseMigrationUrl: string; redisUrl: string;
  storageEnabled: boolean; storageProvider: string; s3Endpoint?: string;
  functionsEnabled: boolean; executorUrl: string; callbackOrigin: string;
  backupReplicaEnabled: string; backupReplicaEndpoint: string; pitrEnabled: boolean;
};
const denied = (setting: string): never => {
  throw Object.assign(new Error('Independent Compose topology does not permit this setting: ' + setting), { code: 'INDEPENDENT_TOPOLOGY_REQUIRED' });
};
function endpoint(value: string, name: string, protocols: string[], host: string, port: string, paths: string[], credentials = false): void {
  let url: URL;
  try { url = new URL(value); } catch { return denied(name); }
  if (!protocols.includes(url.protocol) || url.hostname !== host || url.port !== port ||
      !paths.includes(url.pathname) || url.search || url.hash || (!credentials && (url.username || url.password))) denied(name);
}

/** Deliberately narrow Compose qualification profile, not a general-purpose egress firewall. */
export function assertIndependentTopology(profile: ExternalProviderProfile, t: Topology): void {
  if (profile === 'legacy') return;
  if (t.deploymentMode !== 'self-hosted') denied('BRISABASE_DEPLOYMENT_MODE');
  endpoint(t.databaseUrl, 'DATABASE_URL', ['postgresql:', 'postgres:'], 'postgres', '5432', ['/brisabase'], true);
  endpoint(t.databaseMigrationUrl, 'DATABASE_MIGRATION_URL', ['postgresql:', 'postgres:'], 'postgres', '5432', ['/brisabase'], true);
  endpoint(t.redisUrl, 'REDIS_URL', ['redis:'], 'redis', '6379', ['', '/', '/0'], true);
  if (t.storageEnabled) {
    if (t.storageProvider !== 'minio') denied('STORAGE_PROVIDER');
    endpoint(t.s3Endpoint || '', 'S3_ENDPOINT', ['http:'], 'minio', '9000', ['/']);
  }
  if (t.functionsEnabled) {
    endpoint(t.executorUrl, 'FUNCTIONS_EXECUTOR_URL', ['http:'], 'functions-executor', '3100', ['/']);
    endpoint(t.callbackOrigin, 'FUNCTIONS_RPC_CALLBACK_ORIGIN', ['http:'], 'brisabase', '3000', ['/']);
  }
  if (t.backupReplicaEnabled && t.backupReplicaEnabled !== 'false') denied('BACKUP_REPLICA_ENABLED');
  if (t.backupReplicaEndpoint) denied('BACKUP_REPLICA_ENDPOINT');
  if (t.pitrEnabled) denied('PITR_ENABLED');
}

/** Read-only guard: never relax persisted access policy during a profile switch. */
export async function assertIndependentTransition(profile: ExternalProviderProfile, readMandatorySso: () => Promise<boolean>): Promise<void> {
  if (profile === 'legacy') return;
  if (await readMandatorySso()) {
    throw Object.assign(new Error('Independent profile activation refused: mandatory SSO exists. Review access policy in legacy mode before switching.'), { code: 'INDEPENDENT_TRANSITION_BLOCKED' });
  }
}
