import type { Options, Store } from 'express-rate-limit';
import { redisClient } from '../redis';

const WINDOW_MS = 60_000;
const PREFIX = 'rate:oauth:callback:http:v1:';

/** A shared, atomic Redis store; no process-local fallback. */
class OAuthCallbackStore implements Store {
  readonly localKeys = false;
  readonly prefix = PREFIX;
  async increment(key: string) {
    return redisClient.incrementHttpWindow(this.prefix + key, WINDOW_MS);
  }
  async decrement(key: string): Promise<void> {
    await redisClient.decrementHttpWindow(this.prefix + key);
  }
  async resetKey(key: string): Promise<void> {
    await redisClient.del(this.prefix + key);
  }
}

export function oauthCallbackLimitOptions(): Partial<Options> {
  return {
    windowMs: WINDOW_MS,
    limit: 30,
    ipv6Subnet: 56,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    passOnStoreError: false,
    store: new OAuthCallbackStore(),
    message: { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many OAuth callback attempts.' } },
  };
}
