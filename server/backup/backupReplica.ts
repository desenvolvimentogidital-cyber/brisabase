import type { S3StorageOptions } from '../storage/s3StorageAdapter';

type ReplicaStore = {
  putObject(key: string, bytes: Buffer, mime: string): Promise<unknown>;
  getObject(key: string): Promise<Buffer | null>;
};

/** A separate endpoint and identity are necessary, but not proof of a separate physical failure domain. */
export function backupReplicaOptions(env: NodeJS.ProcessEnv, primary: S3StorageOptions, allowFixtureHttp = false): S3StorageOptions | undefined {
  const names = ['BACKUP_REPLICA_ENDPOINT', 'BACKUP_REPLICA_BUCKET', 'BACKUP_REPLICA_ACCESS_KEY', 'BACKUP_REPLICA_SECRET_KEY', 'BACKUP_REPLICA_REGION'] as const;
  const enabled = env.BACKUP_REPLICA_ENABLED;
  if (enabled && enabled !== 'true' && enabled !== 'false') throw new Error('BACKUP_REPLICA_ENABLED must be true or false.');
  if (enabled !== 'true') {
    if (names.some(name => Boolean(env[name]))) throw new Error('Backup replica settings require BACKUP_REPLICA_ENABLED=true.');
    return undefined;
  }
  if (names.slice(0, 4).some(name => !env[name]?.trim())) throw new Error('Backup replica requires a separate endpoint, bucket and credentials.');
  const endpoint = new URL(env.BACKUP_REPLICA_ENDPOINT!);
  const active = new URL(primary.endpoint || '');
  if ((endpoint.protocol !== 'https:' && !(allowFixtureHttp && endpoint.protocol === 'http:')) ||
      endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash ||
      endpoint.hostname.toLowerCase().replace(/\.$/, '') === active.hostname.toLowerCase().replace(/\.$/, '')) {
    throw new Error('Backup replica requires a distinct HTTPS endpoint (HTTP only in isolated integration fixtures).');
  }
  const bucket = env.BACKUP_REPLICA_BUCKET!;
  const accessKey = env.BACKUP_REPLICA_ACCESS_KEY!;
  const secretKey = env.BACKUP_REPLICA_SECRET_KEY!;
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
      bucket === primary.bucket || accessKey === primary.accessKey || secretKey === primary.secretKey ||
      Buffer.byteLength(secretKey, 'utf8') < 16) throw new Error('Backup replica bucket and credentials must be distinct from primary storage.');
  return { endpoint: endpoint.origin, bucket, accessKey, secretKey, region: env.BACKUP_REPLICA_REGION || 'us-east-1' };
}

/** A backup must not be marked completed until the required independent copy is read back intact. */
export async function persistVerifiedReplica(store: ReplicaStore, key: string, bytes: Buffer): Promise<void> {
  await store.putObject(key, bytes, 'application/json');
  const copy = await store.getObject(key);
  if (!copy || !copy.equals(bytes)) throw new Error('Backup replica read-back verification failed.');
}

/** Existing backups may lack a replica. The caller still authenticates and scope-checks the returned artifact. */
export async function readBackupArtifactBytes(primary: ReplicaStore, replica: ReplicaStore | undefined, key: string): Promise<Buffer | null> {
  try {
    const bytes = await primary.getObject(key);
    if (bytes || !replica) return bytes;
  } catch (error) {
    if (!replica) throw error;
  }
  return replica!.getObject(key);
}
