/** Validate the complete callback, then reconstruct it from trusted configuration and a bounded session identifier. */
export function resolveExecutorRpcCallback(raw: unknown, configuredOrigin: string): URL {
  const invalid = () => Object.assign(new Error('Function RPC callback is outside the configured API origin.'), { status: 400 });
  if (typeof raw !== 'string' || raw.length > 2048) throw invalid();
  const expected = new URL(configuredOrigin);
  let callback: URL;
  try { callback = new URL(raw); } catch { throw invalid(); }
  if (callback.origin !== expected.origin || callback.search || callback.hash || callback.username || callback.password) throw invalid();
  const match = /^\/internal\/functions\/rpc\/(frpc_[a-f0-9]{32})$/.exec(callback.pathname);
  if (!match) throw invalid();
  const target = new URL('/internal/functions/rpc/' + match[1], expected.origin);
  if (raw !== target.href) throw invalid();
  return target;
}
