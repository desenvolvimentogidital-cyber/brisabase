import { randomUUID } from 'node:crypto';
import type { BackupContext } from './types';
type Scope = Pick<BackupContext, 'organizationId' | 'projectId' | 'environmentId'>;
type Operation = 'create' | 'restore' | 'delete' | 'verify' | 'retention';
type Query = (sql: string, values: unknown[]) => Promise<Record<string, unknown>[]>;

export const CLAIM_BACKUP_OPERATION = `INSERT INTO public.backup_operation_locks
  (organization_id,project_id,environment_id,token,operation)
  VALUES ($1,$2,$3,$4,$5) ON CONFLICT (organization_id,project_id,environment_id) DO NOTHING RETURNING token`;
export const RELEASE_BACKUP_OPERATION = `DELETE FROM public.backup_operation_locks
  WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND token=$4 RETURNING token`;

export class BackupOperationLock {
  private readonly local = new Set<string>();
  constructor(private readonly query?: Query) {}
  async run<T>(ctx: Scope, operation: Operation, action: () => Promise<T>): Promise<T> {
    const scope = [ctx.organizationId, ctx.projectId, ctx.environmentId];
    const key = JSON.stringify(scope);
    const conflict = () => Object.assign(new Error('A backup operation is already in progress for this project environment.'), { code: 'BACKUP_OPERATION_BUSY' });
    if (this.local.has(key)) throw conflict();
    this.local.add(key);
    const token = randomUUID();
    let acquired = false;
    try {
      if (this.query) {
        const result = await this.query(CLAIM_BACKUP_OPERATION, [...scope, token, operation]);
        if (result.length !== 1 || result[0].token !== token) throw conflict();
        acquired = true;
      }
      return await action();
    } finally {
      try {
        if (acquired && this.query) {
          const result = await this.query(RELEASE_BACKUP_OPERATION, [...scope, token]);
          if (result.length !== 1 || result[0].token !== token) throw new Error('Backup operation claim release could not be verified.');
        }
      } finally { this.local.delete(key); }
    }
  }
}
