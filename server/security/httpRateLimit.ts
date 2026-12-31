import type { Options, Store } from 'express-rate-limit';
import { redisClient } from '../redis';
import { config } from '../config';

const WINDOW = 60_000;
class SharedRouteStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;
  constructor(route: string) { this.prefix = 'rate:route:v1:' + route + ':'; }
  async increment(key: string) { return redisClient.incrementHttpWindow(this.prefix + key, WINDOW); }
  async decrement(key: string) { await redisClient.decrementHttpWindow(this.prefix + key); }
  async resetKey(key: string) { await redisClient.del(this.prefix + key); }
}
export function routeLimitOptions(route: string, limit: number): Partial<Options> {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(route) || !Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid route rate limit configuration.');
  return {
    windowMs: WINDOW, limit, ipv6Subnet: 56, standardHeaders: 'draft-8', legacyHeaders: false,
    passOnStoreError: false,
    ...(config.testMode ? {} : { store: new SharedRouteStore(route) }),
    message: { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests.' } },
  };
}
