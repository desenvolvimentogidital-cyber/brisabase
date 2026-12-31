import { lstat, open, rm, writeFile, rename } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import path from 'node:path';

const DEFAULT_API_URL = process.env.ADMIN_UI_URL || 'http://localhost:3000';
const RUN_ID = String(process.env.GITHUB_RUN_ID || process.env.ADMIN_SMOKE_RUN_ID || 'local').replace(/[^a-zA-Z0-9_-]/g, '-');
async function sessionFile():Promise<string>{
  const directory=process.env.BRISABASE_E2E_SESSION_DIR;
  if(!directory||!path.isAbsolute(directory))throw new Error('Release test private directory must be initialized by global setup.');
  const st=await lstat(directory);
  if(!st.isDirectory()||st.isSymbolicLink()||(process.platform!=='win32'&&((st.mode&0o077)!==0||st.uid!==process.getuid?.())))throw new Error('Invalid release test private directory.');
  return path.join(directory,'session.json');
}

export const RELEASE_ADMIN_EMAIL = process.env.ADMIN_SMOKE_EMAIL || `release-admin-${RUN_ID}@brisabase.local`;
export const RELEASE_ADMIN_PASSWORD = process.env.ADMIN_SMOKE_PASSWORD || 'SuperSecretSmokePassword123!';
const ADMIN_BOOTSTRAP_TOKEN = process.env.ADMIN_BOOTSTRAP_TOKEN || 'local-bootstrap-token-for-isolated-e2e-only-2026';

export interface ReleaseAdminSession {
  access_token: string;
  user: Record<string, unknown>;
}

export interface ReleaseScope {
  organizationId: string;
  projectId: string;
  environmentId: string;
}

interface ReleaseCache {
  apiUrl: string;
  session: ReleaseAdminSession;
  scope?: ReleaseScope;
}

let memoryCache: ReleaseCache | null = null;
const CACHE_LIMIT=64*1024;
const CACHE_AAD=Buffer.from('brisabase-e2e-cache-v1');
const CACHE_HEADER=Buffer.from('BBE1');
const CACHE_OVERHEAD=4+12+16;
function fixtureCacheKey():Buffer{
  const value=process.env.BRISABASE_E2E_SESSION_KEY;
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw new Error('Release cache encryption key must be initialized by global setup.');
  return Buffer.from(value,'hex');
}
function sealCache(data:Buffer):Buffer{
  if(data.length>CACHE_LIMIT)throw new Error('Release session cache exceeds limit.');
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',fixtureCacheKey(),iv);
  cipher.setAAD(CACHE_AAD);
  const ciphertext=Buffer.concat([cipher.update(data),cipher.final()]);
  return Buffer.concat([CACHE_HEADER,iv,cipher.getAuthTag(),ciphertext]);
}
function openCache(data:Buffer):Buffer{
  if(data.length<CACHE_OVERHEAD||data.length>CACHE_LIMIT+CACHE_OVERHEAD||!data.subarray(0,4).equals(CACHE_HEADER))throw new Error('Invalid encrypted release session cache.');
  const decipher=createDecipheriv('aes-256-gcm',fixtureCacheKey(),data.subarray(4,16));
  decipher.setAAD(CACHE_AAD);
  decipher.setAuthTag(data.subarray(16,32));
  return Buffer.concat([decipher.update(data.subarray(32)),decipher.final()]);
}
function fixtureOrigin(value:string):string {
  const u=new URL(value), expected=new URL(DEFAULT_API_URL);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if(u.origin!==expected.origin||(u.protocol!=='https:'&&!(loopback&&u.protocol==='http:'))||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new Error('Release test API origin is not the configured fixture origin.');
  return u.origin;
}
function fixtureFetch(apiUrl:string, endpoint:string, init:RequestInit={}) {
  if(!endpoint.startsWith('/api/')||endpoint.includes('\\'))throw new Error('Invalid fixture API path.');
  const url=new URL(endpoint,fixtureOrigin(apiUrl));
  if(url.origin!==fixtureOrigin(apiUrl))throw new Error('Fixture request escaped configured origin.');
  return fetch(url,{...init,redirect:'error'});
}
const fixtureUserFields=['id','email','name','avatar_url','status','role','mfa_enabled','created_at','last_login_at'] as const;
function fixtureUser(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid fixture user.');
  const row=value as Record<string,unknown>,result:Record<string,unknown>={};
  if(typeof row.id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(row.id))throw new Error('Invalid fixture identity.');
  for(const field of fixtureUserFields){
    const v=row[field];
    if(v===undefined)continue;
    if(!(v===null||(typeof v==='string'&&v.length<=2048)||(field==='mfa_enabled'&&typeof v==='boolean')))throw new Error('Invalid fixture user field.');
    Object.defineProperty(result,field,{value:v,enumerable:true});
  }
  return result;
}
function validFixtureUser(value:unknown):boolean{
  try{return Object.keys(value as object).every(key=>(fixtureUserFields as readonly string[]).includes(key))&&Boolean(fixtureUser(value).id);}catch{return false;}
}
function validCache(cache:ReleaseCache,apiUrl:string):boolean{
  return Boolean(cache && cache.apiUrl===apiUrl && typeof cache.session?.access_token==='string' && cache.session.access_token.length<=32768 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cache.session.access_token) && validFixtureUser(cache.session.user) && (!cache.scope || [cache.scope.organizationId,cache.scope.projectId,cache.scope.environmentId].every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v))));
}
async function readPrivateCache():Promise<ReleaseCache>{
  const fd=await open(await sessionFile(),constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
  try{
    const st=await fd.stat();
    if(!st.isFile()||st.size>CACHE_LIMIT+CACHE_OVERHEAD||(process.platform!=='win32'&&((st.mode&0o077)!==0||st.uid!==process.getuid?.())))throw new Error('Invalid private release session cache.');
    const bytes=Buffer.alloc(CACHE_LIMIT+CACHE_OVERHEAD+1);let length=0;
    while(length<bytes.length){const part=await fd.read(bytes,length,bytes.length-length,null);if(!part.bytesRead)break;length+=part.bytesRead;}
    if(length>CACHE_LIMIT+CACHE_OVERHEAD||length!==st.size)throw new Error('Release session cache size changed.');
    return JSON.parse(openCache(bytes.subarray(0,length)).toString('utf8')) as ReleaseCache;
  }finally{await fd.close();}
}

async function payload(response: Response): Promise<any> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}

async function login(apiUrl: string): Promise<Response> {
  return fixtureFetch(apiUrl,`/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: RELEASE_ADMIN_EMAIL, password: RELEASE_ADMIN_PASSWORD }),
  });
}

async function readCache(apiUrl: string): Promise<ReleaseCache | null> {
  fixtureOrigin(apiUrl);
  if (memoryCache?.apiUrl === apiUrl) return memoryCache;
  try {
    const cached = await readPrivateCache();
    if (!validCache(cached,apiUrl)) return null;
    memoryCache = cached;
    return cached;
  } catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
    return null;
  }
}

async function writeCache(cache: ReleaseCache): Promise<void> {
  fixtureOrigin(cache.apiUrl);
  if(!validCache(cache,cache.apiUrl))throw new Error('Invalid release session or scope.');
  const data=sealCache(Buffer.from(JSON.stringify(cache)+'\n','utf8'));
  const target=await sessionFile();
  const temporary=target+'.'+randomUUID()+'.tmp';
  try { await writeFile(temporary,data,{mode:0o600,flag:'wx'}); await rename(temporary,target); }
  finally { await rm(temporary,{force:true}); }
  memoryCache = cache;
}

export async function resetReleaseAdminCache(): Promise<void> {
  memoryCache = null;
  if(process.env.BRISABASE_E2E_SESSION_DIR)await rm(await sessionFile(), { force: true });
}

export async function ensureReleaseAdmin(apiUrl = DEFAULT_API_URL): Promise<ReleaseAdminSession> {
  const cached = await readCache(apiUrl);
  if (cached) return cached.session;

  let response = await login(apiUrl);
  if (response.status === 401) {
    const signup = await fixtureFetch(apiUrl,`/api/admin/auth/signup`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-bootstrap-token': ADMIN_BOOTSTRAP_TOKEN,
      },
      body: JSON.stringify({
        email: RELEASE_ADMIN_EMAIL,
        password: RELEASE_ADMIN_PASSWORD,
        name: 'BrisaBase Release Owner',
      }),
    });
    const signupBody = await payload(signup);
    if (![201, 409].includes(signup.status)) {
      throw new Error(`Release admin initialization failed with HTTP ${signup.status}`);
    }
    response = await login(apiUrl);
  }
  const body = await payload(response);
  if (response.status !== 200 || !body?.access_token) {
    throw new Error(`Release admin login failed with HTTP ${response.status}`);
  }
  const session:ReleaseAdminSession={access_token:body.access_token,user:fixtureUser(body.user)};
  if(!validCache({apiUrl,session},apiUrl))throw new Error('Invalid release login response.');
  await firstReleaseOrganization(session.access_token, apiUrl);
  await writeCache({ apiUrl, session });
  return session;
}

export async function firstReleaseOrganization(accessToken: string, apiUrl = DEFAULT_API_URL): Promise<string> {
  const cached = await readCache(apiUrl);
  if (cached?.session.access_token === accessToken && cached.scope?.organizationId) return cached.scope.organizationId;

  const response = await fixtureFetch(apiUrl,`/api/organizations`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const body = await payload(response);
  if (response.status !== 200 || !Array.isArray(body)) {
    throw new Error(`Release organization lookup failed with HTTP ${response.status}`);
  }
  if (body[0]?.id) return String(body[0].id);
  const created = await fixtureFetch(apiUrl,`/api/organizations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: `Release Organization ${RUN_ID}`, slug: `release-organization-${RUN_ID}` }),
  });
  const createdBody = await payload(created);
  if (created.status !== 201 || !createdBody?.id) {
    throw new Error(`Release organization initialization failed with HTTP ${created.status}`);
  }
  return String(createdBody.id);
}

export async function ensureReleaseScope(apiUrl = DEFAULT_API_URL): Promise<{ session: ReleaseAdminSession; scope: ReleaseScope }> {
  const cached = await readCache(apiUrl);
  if (cached?.scope) return { session: cached.session, scope: cached.scope };

  const session = cached?.session || await ensureReleaseAdmin(apiUrl);
  const organizationId = await firstReleaseOrganization(session.access_token, apiUrl);
  const headers = { authorization: `Bearer ${session.access_token}`, 'x-organization-id': organizationId };
  const projectsResponse = await fixtureFetch(apiUrl,`/api/projects?organization_id=${encodeURIComponent(organizationId)}`, { headers });
  const projects = await payload(projectsResponse);
  if (projectsResponse.status !== 200 || !Array.isArray(projects)) {
    throw new Error(`Release project lookup failed with HTTP ${projectsResponse.status}`);
  }

  const projectName = `Release Scope ${RUN_ID}`;
  let projectId = String(projects.find((project: any) => project?.name === projectName)?.id || '');
  if (!projectId) {
    const projectResponse = await fixtureFetch(apiUrl,`/api/projects`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ organization_id: organizationId, name: projectName, region: 'us-east-1' }),
    });
    const project = await payload(projectResponse);
    if (projectResponse.status !== 201 || !project?.id) {
      throw new Error(`Release project initialization failed with HTTP ${projectResponse.status}`);
    }
    projectId = String(project.id);
  }

  const environmentsResponse = await fixtureFetch(apiUrl,`/api/projects/${encodeURIComponent(projectId)}/environments`, {
    headers: { ...headers, 'x-project-id': projectId },
  });
  const environments = await payload(environmentsResponse);
  const environmentId = String(Array.isArray(environments)
    ? environments.find((environment: any) => environment?.type === 'production')?.id || environments[0]?.id || ''
    : '');
  if (environmentsResponse.status !== 200 || !environmentId) {
    throw new Error(`Release environment lookup failed with HTTP ${environmentsResponse.status}`);
  }

  const scope = { organizationId, projectId, environmentId };
  await writeCache({ apiUrl, session, scope });
  return { session, scope };
}
