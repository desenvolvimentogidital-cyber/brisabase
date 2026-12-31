import { ensureReleaseScope, resetReleaseAdminCache } from './helpers/releaseAdmin';

export default async function globalSetup(): Promise<() => Promise<void>> {
  // Every Playwright invocation receives one real administrative session and
  // one isolated project scope. Worker processes reuse the short-lived cache
  // instead of competing with the production brute-force limits.
  await resetReleaseAdminCache();
  try { await ensureReleaseScope(); } catch(error) { await resetReleaseAdminCache(); throw error; }
  return async () => { await resetReleaseAdminCache(); };
}
