import crypto from 'node:crypto';
import { config } from '../config';

// API keys are machine-generated high-entropy bearer tokens, not human passwords.
// A keyed digest preserves indexed lookup and avoids expensive unauthenticated
// password-KDF work on every request. Separate this purpose from encryption.
function digestKey(secret: string): Buffer {
  if (Buffer.byteLength(secret, 'utf8') < 32) throw new Error('API key digest secret is not configured.');
  return crypto.createHmac('sha256', secret).update('brisabase/api-key-digest/v1').digest();
}
function activeSecret(): string {
  return process.env.AUTH_ENCRYPTION_KEY || (config.testMode ? 'brisabase-auth-test-key-32bytes!!' : '');
}
export function validApiKeyInput(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 512 && /^bb_(?:pub|sec|srv)_[A-Za-z0-9_-]+$/.test(value);
}
function keyedDigest(raw: string, secret: string): string {
  return 'hmac-v1$' + crypto.createHmac('sha256', digestKey(secret)).update(raw, 'utf8').digest('hex');
}
export function apiKeyDigest(raw: string): string {
  if (!validApiKeyInput(raw)) throw new Error('Invalid API key format.');
  return keyedDigest(raw, activeSecret());
}
export function previousApiKeyDigests(raw: string): string[] {
  if (!validApiKeyInput(raw)) return [];
  return [...new Set((process.env.AUTH_ENCRYPTION_KEY_PREVIOUS || '').split(',').map(s => s.trim()).filter(s => s && s !== activeSecret() && Buffer.byteLength(s, 'utf8') >= 32).map(s => keyedDigest(raw, s)))];
}
// Legacy compatibility only. No newly issued token is stored using this digest.
// A successful lookup of an old record replaces it with the keyed digest.
export function legacyApiKeyDigest(raw: string): string {
  if (!validApiKeyInput(raw)) throw new Error('Invalid API key format.');
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}
