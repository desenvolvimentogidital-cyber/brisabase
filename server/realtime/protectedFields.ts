const PROTECTED_FIELDS = new Set([
  'password', 'password_hash', 'pass_hash', 'refresh_token', 'refresh_token_hash',
  'mfa_secret', 'recovery_code', 'recovery_codes', 'api_secret', 'service_secret',
  'secret_code', 'token', 'access_token', 'authorization', 'private_key', 'secret_key',
]);

export function isProtectedField(key: string): boolean {
  const normalized = key.toLowerCase();
  return ['__proto__','constructor','prototype'].includes(normalized) || PROTECTED_FIELDS.has(normalized) || /(?:^|_)(?:password|secret|token|recovery_code)(?:_|$)/.test(normalized);
}
