import crypto from 'crypto';
import { config } from '../config';

const ENCRYPTION_KEY = process.env.AUTH_ENCRYPTION_KEY || (config.testMode ? 'brisabase-auth-test-key-32bytes!!' : '');
const PREVIOUS_ENCRYPTION_KEYS = String(process.env.AUTH_ENCRYPTION_KEY_PREVIOUS || '').split(',').map((value) => value.trim()).filter(Boolean);
const ALGORITHM = 'aes-256-gcm';
function deriveScrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

function deriveLegacyPbkdf2(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, 100_000, 64, 'sha512', (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/**
 * Hash password using PBKDF2 with SHA-512 and random salt
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify password against salt:hash string
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHash] = storedHash.split(':');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
}

/** Non-blocking, memory-hard password hashing for real HTTP authentication. */
export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await deriveScrypt(password, salt);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPasswordAsync(password: string, storedHash: string): Promise<boolean> {
  try {
    if (storedHash.startsWith('scrypt$')) {
      const [, salt, expected] = storedHash.split('$');
      const derived = await deriveScrypt(password, salt);
      const expectedBuffer = Buffer.from(expected, 'hex');
      return expectedBuffer.length === derived.length && crypto.timingSafeEqual(derived, expectedBuffer);
    }
    const [salt, expected] = storedHash.split(':');
    if (!salt || !expected) return false;
    const derived = await deriveLegacyPbkdf2(password, salt);
    const expectedBuffer = Buffer.from(expected, 'hex');
    return expectedBuffer.length === derived.length && crypto.timingSafeEqual(derived, expectedBuffer);
  } catch { return false; }
}

/**
 * Generate secure random token string
 */
export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/** Compare the 256-bit browser-bound OAuth state without string coercion. */
export function matchesOAuthState(received: unknown, expected: unknown): boolean {
  if (typeof received !== 'string' || typeof expected !== 'string' ||
      !/^[a-f0-9]{64}$/.test(received) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  return crypto.timingSafeEqual(Buffer.from(received, 'hex'), Buffer.from(expected, 'hex'));
}

/**
 * SHA-256 digest for opaque capabilities and deterministic lookup keys.
 * Not a password KDF; passwords must use the dedicated password routines.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Encrypt sensitive text (e.g. TOTP secrets, OAuth client secrets)
 */
export function encryptSecret(plainText: string): string {
  if (!ENCRYPTION_KEY) throw new Error('AUTH_ENCRYPTION_KEY is required to encrypt auth secrets.');
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypt sensitive text
 */
export function decryptSecret(encryptedData: string): string {
  if (!encryptedData || !encryptedData.includes(':')) return '';
  const [ivHex, authTagHex, encryptedText] = encryptedData.split(':');

  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  for (const secret of [ENCRYPTION_KEY, ...PREVIOUS_ENCRYPTION_KEYS]) {
    if (!secret) continue;
    try {
      const key = crypto.scryptSync(secret, 'salt', 32);
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch { /* try previous rotation key */ }
  }
  throw new Error('Unable to decrypt auth secret with configured keyring.');
}

/**
 * Normalize email
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Only trusted, already resolved account IDs are accepted. Never include a proof/ticket in Redis keys.
 * Keep IP data pseudonymous; no password or capability is used as input.
 */
export function mfaAttemptKey(action:'challenge'|'enroll-start'|'enroll'|'disable',userId:string,ip:string|undefined):string {
  if(!['challenge','enroll-start','enroll','disable'].includes(action)||typeof userId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(userId))throw new Error('Invalid MFA rate scope.');
  const network=typeof ip==='string'&&ip.length>0&&ip.length<=128?ip:'unknown';
  const networkDigest=crypto.createHash('sha256').update(network).digest('hex');
  return 'rate:auth:mfa:v2:'+action+':'+userId+':'+networkDigest;
}

/** Administrative refresh cookie envelopes are distinct from other encrypted auth secrets.
 * Legacy raw 256-bit cookie values can be read during migration; new cookies are encrypted.
 */
const ADMIN_COOKIE_CONTEXT='admin-refresh:v1:';
export function sealAdminRefreshCookie(token:string):string{
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new Error('Invalid administrative refresh token.');
  return 'v1.'+encryptSecret(ADMIN_COOKIE_CONTEXT+token);
}
export function openAdminRefreshCookie(value:unknown):string|null{
  if(typeof value!=='string'||value.length>512)return null;
  if(/^[a-f0-9]{64}$/.test(value))return value;
  if(!/^v1\.[a-f0-9]{24}:[a-f0-9]{32}:[a-f0-9]+$/.test(value))return null;
  try{
    const plaintext=decryptSecret(value.slice(3));
    if(!plaintext.startsWith(ADMIN_COOKIE_CONTEXT))return null;
    const token=plaintext.slice(ADMIN_COOKIE_CONTEXT.length);
    return /^[a-f0-9]{64}$/.test(token)?token:null;
  }catch{return null;}
}
