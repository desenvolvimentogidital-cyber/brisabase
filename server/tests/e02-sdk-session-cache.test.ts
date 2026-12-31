import assert from 'node:assert/strict';
import { DeveloperSdkCore, DeveloperSdkError } from '../../developer/sdk/core';

async function main() {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let next: ((init: RequestInit) => Promise<Response>) | undefined;
  const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const principal = (init: RequestInit) => new Headers(init.headers).get('authorization') || new Headers(init.headers).get('apikey') || 'anonymous';
  globalThis.fetch = async (_input, init = {}) => {
    calls++;
    if (next) { const fn = next; next = undefined; return fn(init); }
    return response({ principal: principal(init), call: calls });
  };
  const sessionChanged = (e: unknown) => e instanceof DeveloperSdkError && e.code === 'SDK_SESSION_CHANGED';
  try {
    const sdk = new DeveloperSdkCore({ url: 'http://127.0.0.1:3000', cache: true, accessToken: 'account-a', apiKey: 'public' });
    const read = () => sdk.database('items').select();
    const a = await read();
    assert.deepEqual(await read(), a);
    assert.equal(calls, 1);
    sdk.setAccessToken('account-b');
    assert.equal((await read() as any).principal, 'Bearer account-b');
    assert.equal(calls, 2);
    sdk.setAccessToken(undefined);
    assert.equal((await read() as any).principal, 'public');
    assert.equal(calls, 3);

    // A pending response for A must not be returned or cached after logout.
    sdk.setAccessToken('account-a');
    let release!: (r: Response) => void;
    next = () => new Promise(resolve => { release = resolve; });
    const pending = read();
    const rejection = assert.rejects(pending, sessionChanged);
    sdk.setAccessToken('account-b');
    release(response({ principal: 'Bearer account-a' }));
    await rejection;
    assert.equal((await read() as any).principal, 'Bearer account-b');

    // Custom headers and interceptors cannot read or populate shared cache.
    let before = calls;
    await sdk.request('/rest/v1/items', { method: 'GET', headers: { 'x-custom': 'a' } }, 5000);
    await sdk.request('/rest/v1/items', { method: 'GET', headers: { 'x-custom': 'b' } }, 5000);
    assert.equal(calls, before + 2);
    const remove = sdk.addInterceptor(({init}) => init);
    before = calls;
    await read(); await read();
    assert.equal(calls, before + 2);
    remove();
    before = calls;
    await read(); await read();
    assert.equal(calls, before + 1);

    // Write invalidates the cache, including older reads already in flight.
    await sdk.database('items').insert({ id: 1 });
    before = calls;
    await read();
    assert.equal(calls, before + 1);
    sdk.setAccessToken('account-b');
    next = () => new Promise(resolve => { release = resolve; });
    const stale = read();
    await sdk.database('items').insert({ id: 2 });
    release(response({ old: true }));
    await stale;
    before = calls;
    assert.notDeepEqual(await read(), { old: true });
    assert.equal(calls, before + 1);

    // An older refresh may not overwrite the current session.
    let releaseRefresh!: (t: string) => void;
    let started!: () => void;
    const startedRefresh = new Promise<void>(resolve => { started = resolve; });
    const refreshing = new DeveloperSdkCore({ url: 'http://127.0.0.1:3000', accessToken: 'expired', cache: true,
      refreshToken: () => new Promise<string>(resolve => { releaseRefresh = resolve; started(); }) });
    next = async () => response({}, 401);
    const refreshingRequest = refreshing.database('items').select();
    const refreshRejected = assert.rejects(refreshingRequest, sessionChanged);
    await startedRefresh;
    refreshing.setAccessToken('new-session');
    releaseRefresh('obsolete-refresh');
    await refreshRejected;
    assert.equal((await refreshing.database('items').select() as any).principal, 'Bearer new-session');

    // A valid refresh still succeeds and cannot return a cached expired result.
    const validRefresh = new DeveloperSdkCore({ url: 'http://127.0.0.1:3000', accessToken: 'expired', cache: true, refreshToken: async () => 'renewed' });
    next = async () => response({},401);
    assert.equal((await validRefresh.database('items').select() as any).principal,'Bearer renewed');

    // Scope is copied rather than mutable through the original options.
    const options = { url:'http://127.0.0.1:3000', cache:true, projectId:'p1', accessToken:'original' };
    const scoped = new DeveloperSdkCore(options);
    options.projectId='p2'; options.accessToken='changed';
    next = async init => response({ project:new Headers(init.headers).get('x-project-id'),principal:principal(init) });
    assert.deepEqual(await scoped.database('items').select(),{project:'p1',principal:'Bearer original'});
    console.log('E02 SDK session/cache: 8 scenario groups passed; no real network requests.');
  } finally { globalThis.fetch = originalFetch; }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
