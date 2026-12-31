export class DeveloperSdkError extends Error {
  constructor(message: string, public readonly status?: number, public readonly code?: string) {
    super(message);
    this.name = 'DeveloperSdkError';
  }
}

export interface DeveloperSdkOptions {
  url: string;
  apiKey?: string;
  accessToken?: string;
  projectId?: string;
  environmentId?: string;
  refreshToken?: () => Promise<string | undefined>;
  retries?: number;
  cache?: boolean;
}

type Interceptor = (input: { path: string; init: RequestInit }) => RequestInit | Promise<RequestInit>;

export class DeveloperSdkCore {
  private token?: string;
  private readonly interceptors = new Set<Interceptor>();
  private readonly cache = new Map<string, { expiresAt: number; value: unknown }>();

  private readonly options: DeveloperSdkOptions;
  private sessionEpoch = 0;
  private cacheEpoch = 0;
  private activeMutations = 0;

  constructor(options: DeveloperSdkOptions) {
    // Scope is fixed to this client; callers must create a separate client for
    // another project/environment or API key.
    this.options = { ...options };
    this.token = options.accessToken;
  }

  private invalidateCache(): void { this.cache.clear(); this.cacheEpoch++; }

  public setAccessToken(token?: string): void {
    this.token = token;
    this.sessionEpoch++;
    this.invalidateCache();
  }

  public addInterceptor(interceptor: Interceptor): () => void {
    this.interceptors.add(interceptor);
    this.invalidateCache();
    return () => { if (this.interceptors.delete(interceptor)) this.invalidateCache(); };
  }

  public async request<T>(path: string, init: RequestInit = {}, cacheTtlMs = 0): Promise<T> {
    const method = (init.method || 'GET').toUpperCase();
    const mutation = method !== 'GET' && method !== 'HEAD';
    if (mutation) { this.activeMutations++; this.invalidateCache(); }
    let sessionEpoch = this.sessionEpoch;
    const cacheEpoch = this.cacheEpoch;
    const assertSession = () => {
      if (sessionEpoch !== this.sessionEpoch) throw new DeveloperSdkError('Session changed while request was in progress.', undefined, 'SDK_SESSION_CHANGED');
    };
    // Do not share cached results across caller headers, interceptors, signals,
    // other RequestInit variations, active writes or authentication epochs.
    const cacheable = Boolean(this.options.cache && method === 'GET' &&
      Number.isFinite(cacheTtlMs) && cacheTtlMs > 0 &&
      Object.keys(init).every(k => k === 'method') &&
      this.interceptors.size === 0 && this.activeMutations === 0);
    const key = `${method}:${path}`;
    if (cacheable) {
      const cached = this.cache.get(key);
      if (cached && cached.expiresAt > Date.now()) return structuredClone(cached.value) as T;
      if (cached) this.cache.delete(key);
    }

    const execute = async (retry = 0): Promise<T> => {
      assertSession();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> || {}),
        ...(this.options.projectId ? { 'x-project-id': this.options.projectId } : {}),
        ...(this.options.environmentId ? { 'x-environment-id': this.options.environmentId } : {}),
      };
      // Authenticated user JWT always wins over the public API key. Sending both
      // changes the principal seen by Storage/RLS and is therefore forbidden.
      if (this.token) headers.Authorization = `Bearer ${this.token}`;
      else if (this.options.apiKey) headers.apikey = this.options.apiKey;

      let request: RequestInit = { ...init, headers };
      for (const interceptor of this.interceptors) {
        request = await interceptor({ path, init: request });
        assertSession();
      }

      const response = await fetch(`${this.options.url.replace(/\/$/, '')}${path}`, request);
      assertSession();
      if (response.status === 401 && this.options.refreshToken && retry === 0) {
        const token = await this.options.refreshToken();
        assertSession();
        if (token) {
          this.setAccessToken(token);
          sessionEpoch = this.sessionEpoch;
          return execute(1);
        }
      }
      const body = await response.json().catch(() => null);
      assertSession();
      if (!response.ok) {
        if (response.status >= 500 && retry < (this.options.retries ?? 2)) {
          await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** retry));
          return execute(retry + 1);
        }
        throw new DeveloperSdkError(body?.error?.message || `Request failed (${response.status}).`, response.status, body?.error?.code);
      }
      if (cacheable && cacheEpoch === this.cacheEpoch && this.activeMutations === 0) {
        // Keep the optional in-memory cache bounded.
        if (!this.cache.has(key) && this.cache.size >= 256) {
          const oldest = this.cache.keys().next().value;
          if (oldest !== undefined) this.cache.delete(oldest);
        }
        this.cache.set(key, { value: structuredClone(body), expiresAt: Date.now() + cacheTtlMs });
      }
      return body as T;
    };

    try { return await execute(); }
    finally {
      if (mutation) { this.activeMutations--; this.invalidateCache(); }
    }
  }

  public database(table: string) {
    return {
      select: () => this.request(`/rest/v1/${encodeURIComponent(table)}`, { method: 'GET' }, 5_000),
      insert: (values: unknown) => this.request(`/rest/v1/${encodeURIComponent(table)}`, { method: 'POST', body: JSON.stringify(values) }),
    };
  }

  public functions = { invoke: (name: string, body?: unknown) => this.request(`/functions/v1/${encodeURIComponent(name)}`, { method: 'POST', body: JSON.stringify(body || {}) }) };
  public storage = { list: (bucket: string) => this.request(`/storage/v1/object/list/${encodeURIComponent(bucket)}`, { method: 'GET' }) };
  public observability = { health: () => this.request('/api/observability/health', { method: 'GET' }, 2_000) };
}
