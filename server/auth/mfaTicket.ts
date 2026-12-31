import { randomBytes, createHash } from 'node:crypto';
import { redisClient } from '../redis';

export type MfaTicketUse = 'mfa_challenge' | 'mfa_enroll';
export type MfaTicketIdentity = { userId: string; projectId: string; environmentId: string };
type TicketRecord = MfaTicketIdentity & { use: MfaTicketUse };
const PREFIX = 'auth:mfa:ticket:v1:';
const TTL = 300;

// A random 256-bit capability, not a user password or an access JWT.
// Store only the digest of this high-entropy capability.
function keyFor(token: unknown): string | null {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  return PREFIX + createHash('sha256').update(token).digest('hex');
}
function matches(record: TicketRecord | null, identity: MfaTicketIdentity, use: MfaTicketUse): boolean {
  return Boolean(record && record.use === use && record.userId === identity.userId &&
    record.projectId === identity.projectId && record.environmentId === identity.environmentId);
}
export async function issueMfaTicket(identity: MfaTicketIdentity, use: MfaTicketUse): Promise<string> {
  const token = randomBytes(32).toString('hex');
  await redisClient.set(keyFor(token)!, { ...identity, use }, TTL);
  return token;
}
export async function readMfaTicket(token: unknown, use: MfaTicketUse): Promise<{ key: string; record: TicketRecord } | null> {
  const key = keyFor(token);
  if (!key) return null;
  const record = await redisClient.get<TicketRecord>(key);
  if (!record || record.use !== use || ![record.userId,record.projectId,record.environmentId].every(v => typeof v === 'string' && v.length > 0)) return null;
  return { key, record };
}
/** Only after proof verification; atomic GETDEL permits one completion per ticket. */
export async function consumeMfaTicket(key: string, identity: MfaTicketIdentity, use: MfaTicketUse): Promise<boolean> {
  if (!/^auth:mfa:ticket:v1:[a-f0-9]{64}$/.test(key)) return false;
  return matches(await redisClient.consume<TicketRecord>(key), identity, use);
}
