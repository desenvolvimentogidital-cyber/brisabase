import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { rateLimit } from 'express-rate-limit';
import { oauthCallbackLimitOptions } from '../auth/oauthRateLimit';
import { redisClient } from '../redis';

async function main() {
  await redisClient.connect();
  const firstStore = oauthCallbackLimitOptions().store;
  assert.ok(firstStore && typeof firstStore !== 'function');
  await firstStore.resetKey('127.0.0.1');
  const app = () => {
    const instance = express();
    instance.get('/callback', rateLimit(oauthCallbackLimitOptions()), (_req, res) => res.status(204).end());
    return instance.listen(0, '127.0.0.1');
  };
  const first = app(), second = app();
  try {
    await Promise.all([once(first, 'listening'), once(second, 'listening')]);
    const url = (server: typeof first) => {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      return 'http://127.0.0.1:' + address.port + '/callback';
    };
    for (let i = 0; i < 30; i++) {
      const response = await fetch(url(i % 2 ? first : second));
      assert.equal(response.status, 204, 'The first 30 requests must pass across both instances');
    }
    assert.equal((await fetch(url(first))).status, 429);
    assert.equal((await fetch(url(second))).status, 429);
    await firstStore.resetKey('127.0.0.1');
    assert.equal((await fetch(url(first))).status, 204);
    await redisClient.close();
    const unavailable = await fetch(url(second));
    assert.ok(unavailable.status >= 500, 'Redis unavailable must fail closed');
    console.log('PASS: shared Redis quota, reset and fail-closed behavior');
  } finally {
    await Promise.all([first, second].map(server => new Promise<void>(resolve => server.close(() => resolve()))));
    await redisClient.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
