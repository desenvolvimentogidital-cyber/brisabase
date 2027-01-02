import { createClient, RedisClientType } from 'redis';
import { config } from './config';

class RedisRuntime {
  private client: RedisClientType | null = null;
  private subscriber: RedisClientType | null = null;
  /** Test-only fixture state. Runtime must have a Redis connection. */
  private readonly testCache = new Map<string, { value: string; expiresAt?: number }>();

  private key(value: string): string { return `${config.redis.prefix}:${value}`; }

  public async connect(): Promise<void> {
    if (this.client?.isOpen) return;
    if (config.testMode && !config.redisUrl) return;
    if (!config.redisUrl) throw new Error('[BRISABASE REDIS ERROR] REDIS_URL is required.');
    const client = createClient({ url: config.redisUrl, ...(config.redis.tls ? { socket: { tls: true } } : {}) });
    client.on('error', () => undefined);
    await client.connect();
    await client.ping();
    this.client = client;
  }

  private requireClient(): RedisClientType {
    if (!this.client?.isOpen) throw new Error('[BRISABASE REDIS ERROR] Redis is unavailable.');
    return this.client;
  }

  public async get<T>(key: string): Promise<T | null> {
    if (config.testMode && !this.client) {
      const prefixed = this.key(key); const item = this.testCache.get(prefixed);
      if (!item || (item.expiresAt && item.expiresAt < Date.now())) { this.testCache.delete(prefixed); return null; }
      return JSON.parse(item.value) as T;
    }
    const value = await this.requireClient().get(this.key(key));
    return value === null ? null : JSON.parse(String(value)) as T;
  }

  public async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const payload = JSON.stringify(value);
    const prefixed = this.key(key);
    if (config.testMode && !this.client) { this.testCache.set(prefixed, { value: payload, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined }); return; }
    if (ttlSeconds) await this.requireClient().set(prefixed, payload, { EX: ttlSeconds });
    else await this.requireClient().set(prefixed, payload);
  }

  /** Reserve a verified authentication proof for a bounded time, atomically. */
  public async claimOnce(key:string,ttlSeconds:number):Promise<boolean>{
    if(!Number.isSafeInteger(ttlSeconds)||ttlSeconds<1||ttlSeconds>300)throw new Error('Invalid proof lifetime.');
    const prefixed=this.key(key);
    if(config.testMode&&!this.client){
      const now=Date.now(),old=this.testCache.get(prefixed);
      if(old&&(old.expiresAt===undefined||old.expiresAt>now))return false;
      this.testCache.set(prefixed,{value:'true',expiresAt:now+ttlSeconds*1000});
      return true;
    }
    return (await this.requireClient().set(prefixed,'true',{NX:true,EX:ttlSeconds}))==='OK';
  }

  /** Consume a short-lived value atomically; simultaneous requests cannot replay it. */
  public async consume<T>(key: string): Promise<T | null> {
    const prefixed = this.key(key);
    if (config.testMode && !this.client) {
      const item = this.testCache.get(prefixed);
      this.testCache.delete(prefixed);
      if (!item || (item.expiresAt !== undefined && item.expiresAt <= Date.now())) return null;
      return JSON.parse(item.value) as T;
    }
    const value = await this.requireClient().getDel(prefixed);
    return value === null ? null : JSON.parse(String(value)) as T;
  }

  public async del(key: string): Promise<void> {
    const prefixed = this.key(key);
    if (config.testMode && !this.client) { this.testCache.delete(prefixed); return; }
    await this.requireClient().del(prefixed);
  }

  public async publish(channel: string, value: unknown): Promise<void> {
    const prefixed = this.key(channel);
    if (config.testMode && !this.client) { this.testCache.set(`pub:${prefixed}`, { value: JSON.stringify(value) }); return; }
    await this.requireClient().publish(prefixed, JSON.stringify(value));
  }

  public async publishReady(channel:string,value:unknown):Promise<void>{
    const client=this.requireClient();
    if(!client.isReady)throw Error('Redis publish unavailable.');
    await client.publish(this.key(channel),JSON.stringify(value));
  }

  public async subscribe(channel: string, listener: (value: unknown) => void): Promise<void> {
    if (config.testMode && !this.client) return;
    if (!this.subscriber) {
      const client = this.requireClient().duplicate();
      client.on('error', () => undefined);
      await client.connect();
      this.subscriber = client;
    }
    await this.subscriber.subscribe(this.key(channel), (message) => {
      try { listener(JSON.parse(message)); } catch { /* invalid cross-process payloads are ignored */ }
    });
  }

  public async increment(key: string, ttlSeconds: number): Promise<number> {
    if (config.testMode && !this.client) {
      const current = await this.get<number>(key) || 0;
      await this.set(key, current + 1, ttlSeconds);
      return current + 1;
    }
    const client = this.requireClient();
    const prefixed = this.key(key); const value = await client.incr(prefixed);
    if (value === 1) await client.expire(prefixed, ttlSeconds);
    return value;
  }

  /** Atomic fixed-window counter for distributed HTTP middleware. Never fall back in production. */
  public async incrementHttpWindow(key: string, windowMs: number): Promise<{ totalHits: number; resetTime: Date }> {
    if (!Number.isSafeInteger(windowMs) || windowMs <= 0) throw new Error('Invalid rate limit window.');
    const client = this.requireClient();
    if (!client.isReady) throw new Error('Redis rate limiter unavailable.');
    const result: unknown = await client.eval(
      "local count = redis.call('INCR', KEYS[1]); local ttl = redis.call('PTTL', KEYS[1]); if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]); end; return {count, ttl}",
      { keys: [this.key(key)], arguments: [String(windowMs)] }
    );
    if (!Array.isArray(result) || result.length !== 2 || typeof result[0] !== 'number' ||
        typeof result[1] !== 'number' || !Number.isSafeInteger(result[0]) || result[0] < 1 ||
        !Number.isSafeInteger(result[1]) || result[1] < 0) throw new Error('Invalid Redis rate limit response.');
    return { totalHits: result[0], resetTime: new Date(Date.now() + result[1]) };
  }

  public async decrementHttpWindow(key: string): Promise<void> {
    await this.requireClient().eval(
      "local n = tonumber(redis.call('GET', KEYS[1]) or '0'); if n > 0 then redis.call('DECR', KEYS[1]); end; return 0",
      { keys: [this.key(key)], arguments: [] }
    );
  }

  public async healthCheck(): Promise<{ status: 'ok' | 'degraded'; connected: boolean }> {
    if (config.testMode && !this.client) return { status: 'ok', connected: false };
    try {
      await this.requireClient().ping();
      return { status: 'ok', connected: true };
    } catch {
      return { status: 'degraded', connected: false };
    }
  }

  public async close(): Promise<void> {
    if (this.subscriber?.isOpen) await this.subscriber.quit();
    this.subscriber = null;
    if (this.client?.isOpen) await this.client.quit();
    this.client = null;
  }
}

export const redisClient = new RedisRuntime();
