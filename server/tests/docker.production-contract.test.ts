import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {writeRestartFixture} from './restartFixture';
import {createClient} from '../../developer/sdk/client';
import {WebSocket} from 'ws';
import {chromium} from '@playwright/test';
import sharp from 'sharp';
import {assertStorageBuffer,assertStorageContent} from '../storage/contentValidation';

if (process.env.BRISABASE_PRODUCTION_CONTRACT !== 'true') {
  console.log('Production contract skipped. Set BRISABASE_PRODUCTION_CONTRACT=true against the homologation compose stack.');
  process.exit(0);
}

const base = (process.env.BRISABASE_API_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');
const bootstrapToken = process.env.ADMIN_BOOTSTRAP_TOKEN || 'ci_bootstrap_2026_homologation_E6u5N8r3T9y2W4m7Q1p0';
const rootEmail = 'root.contract@homologation.invalid';
const tenantAEmail = 'admin.a@homologation.invalid';
const tenantBEmail = 'admin.b@homologation.invalid';
const password = 'ProductionContractPassword-2026!';
const run = Date.now().toString(36);

async function response(path: string, init: RequestInit = {}): Promise<Response> { return fetch(`${base}${path}`, init); }
// Fetch implementations can rewrite Host. Use the Node transport directly
// and explicitly verify the transmitted header; do not follow redirects.
async function explicitHostStatus(route:string,host:string):Promise<number>{
  const target=new URL(route,base);
  const send=target.protocol==='https:'?httpsRequest:httpRequest;
  return new Promise((resolve,reject)=>{
    const req=send(target,{method:'GET',headers:{Host:host}},res=>{
      const status=res.statusCode;
      res.on('error',reject);
      res.on('end',()=>status===undefined?reject(new Error('Missing HTTP status')):resolve(status));
      res.resume();
    });
    req.setTimeout(10000,()=>req.destroy(new Error('Virtual host request timed out')));
    req.on('error',reject);
    assert.equal(req.getHeader('host'),host,'Transport must preserve the explicit Host header');
    req.end();
  });
}
async function payload(res: Response): Promise<any> { const raw = await res.text(); try { return raw ? JSON.parse(raw) : null; } catch { return raw; } }
async function expect(path: string, status: number, init: RequestInit = {}): Promise<any> {
  const res = await response(path, init); const value = await payload(res);
  assert.equal(res.status, status, `${init.method || 'GET'} ${path}: ${JSON.stringify(value)}`);
  return value;
}
async function json(path: string, status: number, method = 'GET', body?: unknown, headers: Record<string, string> = {}): Promise<any> {
  return expect(path, status, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function signup(email: string, name: string, bootstrap = false): Promise<void> {
  await json('/api/admin/auth/signup', 201, 'POST', { email, password, name }, bootstrap ? { 'x-admin-bootstrap-token': bootstrapToken } : {});
}
async function login(email: string): Promise<string> {
  const value = await json('/api/admin/auth/login', 200, 'POST', { email, password });
  assert.ok(value.access_token, `Login did not issue a token for ${email}.`);
  return value.access_token;
}
const bearer = (token: string, extra: Record<string, string> = {}) => ({ authorization: `Bearer ${token}`, ...extra });

async function runContract(): Promise<void> {
  const health = await expect('/health/required', 200);
  assert.equal(health.status, 'healthy');
  for (const service of ['database', 'redis', 'storage', 'mail', 'realtime']) assert.equal(health.details?.[service]?.status, 'healthy', `${service} is not production-ready`);

  await signup(rootEmail, 'Contract Root', true);
  await signup(tenantAEmail, 'Tenant A Admin');
  await signup(tenantBEmail, 'Tenant B Admin');
  const rootToken = await login(rootEmail);
  const rootHeaders = bearer(rootToken);

  const organizations = await json('/api/organizations', 200, 'GET', undefined, rootHeaders);
  assert.equal(organizations.length, 1, 'Bootstrap must create exactly one initial organization in an empty stack.');
  const organizationA = organizations[0];
  const organizationB = await json('/api/organizations', 201, 'POST', { name: `Tenant B ${run}`, slug: `tenant-b-${run}` }, rootHeaders);

  const projectA = await json('/api/projects', 201, 'POST', { organization_id: organizationA.id, name: `Contract A ${run}`, slug: `contract-a-${run}` }, rootHeaders);
  const projectB = await json('/api/projects', 201, 'POST', { organization_id: organizationB.id, name: `Contract B ${run}`, slug: `contract-b-${run}` }, rootHeaders);
  const environmentsA = await json(`/api/projects/${projectA.id}/environments`, 200, 'GET', undefined, bearer(rootToken, { 'x-project-id': projectA.id }));
  const environmentsB = await json(`/api/projects/${projectB.id}/environments`, 200, 'GET', undefined, bearer(rootToken, { 'x-project-id': projectB.id }));
  const environmentA = environmentsA.find((item: any) => item.type === 'production');
  const environmentB = environmentsB.find((item: any) => item.type === 'production');
  assert.ok(environmentA && environmentB, 'Each project must have a production environment.');

  await json(`/api/organizations/${organizationA.id}/members`, 201, 'POST', { email: tenantAEmail, role: 'admin' }, bearer(rootToken, { 'x-organization-id': organizationA.id }));
  await json(`/api/organizations/${organizationB.id}/members`, 201, 'POST', { email: tenantBEmail, role: 'admin' }, bearer(rootToken, { 'x-organization-id': organizationB.id }));
  const tokenA = await login(tenantAEmail);
  const tokenB = await login(tenantBEmail);
  const scopeA = bearer(tokenA, { 'x-organization-id': organizationA.id, 'x-project-id': projectA.id, 'x-environment-id': environmentA.id });
  const scopeB = bearer(tokenB, { 'x-organization-id': organizationB.id, 'x-project-id': projectB.id, 'x-environment-id': environmentB.id });

  await json(`/api/projects/${projectA.id}`, 200, 'GET', undefined, scopeA);
  await json(`/api/projects/${projectB.id}`, 200, 'GET', undefined, scopeB);
  await json(`/api/projects/${projectB.id}`, 403, 'GET', undefined, scopeA);
  await json(`/api/projects/${projectA.id}`, 403, 'GET', undefined, scopeB);
  await json(`/api/organizations/${organizationB.id}`, 403, 'GET', undefined, scopeA);
  await json(`/api/organizations/${organizationA.id}`, 403, 'GET', undefined, scopeB);
  await json(`/api/projects?organization_id=${organizationB.id}`, 403, 'GET', undefined, bearer(tokenA));
  await json(`/api/projects?organization_id=${organizationA.id}`, 403, 'GET', undefined, bearer(tokenB));

  const providersA = await json(`/api/projects/${projectA.id}/environments/${environmentA.id}/auth/providers`, 200, 'GET', undefined, scopeA);
  const googleA = providersA.find((provider: any) => provider.id === 'google');
  assert.ok(googleA, 'Scoped OAuth provider configurations must be available.');
  assert.equal(googleA.client_secret_encrypted, undefined, 'OAuth client secrets must never be returned to the console.');
  await json(`/api/projects/${projectA.id}/environments/${environmentA.id}/auth/providers/google`, 400, 'PATCH', { enabled: true }, scopeA);
  const configuredGoogleA = await json(`/api/projects/${projectA.id}/environments/${environmentA.id}/auth/providers/google`, 200, 'PATCH', { clientId: `google-${run}`, clientSecret: `secret-${run}` }, scopeA);
  assert.equal(configuredGoogleA.client_secret_configured, true, 'The console may only learn that a secret is configured.');
  assert.equal(configuredGoogleA.client_secret_encrypted, undefined, 'The encrypted OAuth secret must not be returned to the console.');
  await json(`/api/projects/${projectA.id}/environments/${environmentA.id}/auth/providers/google`, 200, 'PATCH', { enabled: true }, scopeA);
  await json(`/api/projects/${projectA.id}/environments/${environmentA.id}/auth/providers`, 403, 'GET', undefined, scopeB);
  const providersB=await json(`/api/projects/${projectB.id}/environments/${environmentB.id}/auth/providers`,200,'GET',undefined,scopeB);
  const googleB=providersB.find((provider:any)=>provider.id==='google');
  assert.ok(googleB);assert.equal(googleB.client_secret_configured,false);
  const otherEnvironment=environmentsA.find((item:any)=>item.id!==environmentA.id);
  assert.ok(otherEnvironment,'Project must have another environment for isolation qualification.');
  const otherScope=bearer(tokenA,{'x-organization-id':organizationA.id,'x-project-id':projectA.id,'x-environment-id':otherEnvironment.id});
  const otherProviders=await json(`/api/projects/${projectA.id}/environments/${otherEnvironment.id}/auth/providers`,200,'GET',undefined,otherScope);
  assert.equal(otherProviders.find((provider:any)=>provider.id==='google')?.client_secret_configured,false);

  const table = `tenant_contract_${run}`;
  const columns = [{ name: 'id', type: 'text', isPrimaryKey: true, isNullable: false }, { name: 'tenant', type: 'text', isNullable: false }];
  await json('/api/database/tables', 201, 'POST', { name: table, columns }, scopeA);
  await json('/api/database/tables', 201, 'POST', { name: table, columns }, scopeB);
  await json('/api/security/policies', 201, 'POST', { name: 'Contract A table policy', resourceType: 'table', resource: table, operation: '*', condition: 'true' }, scopeA);
  await json('/api/security/policies', 201, 'POST', { name: 'Contract B table policy', resourceType: 'table', resource: table, operation: '*', condition: 'true' }, scopeB);
  await json(`/api/database/tables/${table}/rows`, 201, 'POST', { id: 'proof', tenant: 'A' }, scopeA);
  await json(`/api/database/tables/${table}/rows`, 201, 'POST', { id: 'proof', tenant: 'B' }, scopeB);
  const rowsA = await json(`/api/database/tables/${table}/rows`, 200, 'GET', undefined, scopeA);
  const rowsB = await json(`/api/database/tables/${table}/rows`, 200, 'GET', undefined, scopeB);
  assert.deepEqual(rowsA.rows.map((row: any) => row.tenant), ['A']);
  assert.deepEqual(rowsB.rows.map((row: any) => row.tenant), ['B']);

  // Production SQL Editor is enabled for control-plane admins but remains scoped
  // to the physical schema of the selected project/environment.
  const sqlRowsA = await json('/api/database/sql/execute', 200, 'POST', { query: `SELECT id, tenant FROM ${table};` }, scopeA);
  const sqlRowsB = await json('/api/database/sql/execute', 200, 'POST', { query: `SELECT id, tenant FROM ${table};` }, scopeB);
  assert.deepEqual(sqlRowsA.rows.map((row: any) => row.tenant), ['A']);
  assert.deepEqual(sqlRowsB.rows.map((row: any) => row.tenant), ['B']);
  assert.deepEqual(sqlRowsA.columns, ['id', 'tenant']);

  const sqlOnlyTable = `sql_contract_${run}`;
  await json('/api/database/sql/execute', 200, 'POST', { query: `CREATE TABLE ${sqlOnlyTable} (id text PRIMARY KEY, tenant text NOT NULL);` }, scopeA);
  await json('/api/database/sql/execute', 200, 'POST', { query: `CREATE TABLE ${sqlOnlyTable} (id text PRIMARY KEY, tenant text NOT NULL);` }, scopeB);
  await json('/api/database/sql/execute', 200, 'POST', { query: `INSERT INTO ${sqlOnlyTable} (id, tenant) VALUES ('sql-proof', 'A') RETURNING tenant;` }, scopeA);
  await json('/api/database/sql/execute', 200, 'POST', { query: `INSERT INTO ${sqlOnlyTable} (id, tenant) VALUES ('sql-proof', 'B') RETURNING tenant;` }, scopeB);
  const isolatedSqlA = await json('/api/database/sql/execute', 200, 'POST', { query: `SELECT tenant FROM ${sqlOnlyTable};` }, scopeA);
  const isolatedSqlB = await json('/api/database/sql/execute', 200, 'POST', { query: `SELECT tenant FROM ${sqlOnlyTable};` }, scopeB);
  assert.deepEqual(isolatedSqlA.rows.map((row: any) => row.tenant), ['A']);
  assert.deepEqual(isolatedSqlB.rows.map((row: any) => row.tenant), ['B']);
  await json('/api/database/sql/execute', 400, 'POST', { query: 'SELECT * FROM pg_roles;' }, scopeA);
  await json('/api/database/sql/execute', 400, 'POST', { query: `SELECT * FROM public.${table};` }, scopeA);

  const keyA = await json(`/api/projects/${projectA.id}/api-keys`, 201, 'POST', { name: 'Contract A service', type: 'service', environment_id: environmentA.id }, scopeA);
  const keyB = await json(`/api/projects/${projectB.id}/api-keys`, 201, 'POST', { name: 'Contract B service', type: 'service', environment_id: environmentB.id }, scopeB);
  assert.equal(keyA.apiKey.key_hash,undefined,'API response must not disclose stored digest');
  const keysA=await json(`/api/projects/${projectA.id}/api-keys`,200,'GET',undefined,scopeA);
  assert.ok(keysA.every((key:any)=>key.key_hash===undefined),'API key listing must not disclose digests');
  await json('/api/projects', 403, 'GET', undefined, { apikey: keyA.fullSecretKey, 'x-project-id': projectA.id, 'x-environment-id': environmentA.id });
  await json('/api/projects', 403, 'GET', undefined, { apikey: keyB.fullSecretKey, 'x-project-id': projectB.id, 'x-environment-id': environmentB.id });
  await json(`/rest/v1/${table}?select=id`, 401, 'GET', undefined, { apikey: keyA.fullSecretKey, 'x-project-id': projectB.id, 'x-environment-id': environmentB.id });
  await json(`/rest/v1/${table}?select=id`, 401, 'GET', undefined, { apikey: keyB.fullSecretKey, 'x-project-id': projectA.id, 'x-environment-id': environmentA.id });

  if(process.env.BRISABASE_SEPARATED_ROLE_CONTRACT==='true'){
    // Same real API and storage-backed encrypted archive as production.
    const recovery=await json('/api/backups/recovery/status',200,'GET',undefined,scopeA);
    assert.equal(recovery.restoreCertified,true);
    const backup=await json('/api/backups',201,'POST',{type:'full',components:['database']},scopeA);
    assert.equal((await json(`/api/backups/${backup.id}/verify`,200,'GET',undefined,scopeA)).valid,true);
    await json(`/api/database/tables/${table}?confirm=${encodeURIComponent(table)}`,200,'DELETE',undefined,scopeA);
    await json(`/api/database/tables/${table}`,404,'GET',undefined,scopeA);
    await json(`/api/backups/${backup.id}/restore`,200,'POST',{components:['database'],confirm:true},scopeA);
    const restored=await json(`/api/database/tables/${table}/rows`,200,'GET',undefined,scopeA);
    const foreign=await json(`/api/database/tables/${table}/rows`,200,'GET',undefined,scopeB);
    assert.deepEqual(restored.rows.map((row:any)=>row.tenant),['A']);
    assert.deepEqual(foreign.rows.map((row:any)=>row.tenant),['B']);
    const sqlRestored=await json('/api/database/sql/execute',200,'POST',{query:`SELECT tenant FROM ${sqlOnlyTable}`},scopeA);
    assert.deepEqual(sqlRestored.rows.map((row:any)=>row.tenant),['A']);
    await json('/api/database/sql/execute',400,'POST',{query:`ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY`},scopeA);
    console.log('Separate-role full stack: encrypted project backup, destructive restore, SQL-created table recovery and foreign project preservation: PASS');
  }

  // E02-ST-A: real HTTP, Postgres metadata and S3 bytes; no fixture engine.
  // Independent ingress window for expanded Storage matrix.
  await new Promise(resolve=>setTimeout(resolve,61000));
  const storageProof='storage-proof-'+run;
  const storageApi='/api/storage/buckets/'+storageProof;
  await json('/api/storage/buckets',400,'POST',{name:storageProof,fileSizeLimit:-1},scopeA);
  await json('/api/storage/buckets',201,'POST',{name:storageProof,versioningEnabled:true,fileSizeLimit:1024*1024,allowedMimeTypes:['text/plain','image/png'],corsConfig:[{allowedOrigins:['https://allowed.invalid'],allowedMethods:['GET','HEAD'],allowedHeaders:['Range'],maxAgeSeconds:0}]},scopeA);
  await json('/api/security/policies',201,'POST',{name:'Storage qualification '+run,resourceType:'storage',resource:storageProof+'/*',operation:'*',condition:'true'},scopeA);
  for(const days of ['invalid',1.5,0,36501])await json(storageApi,400,'PATCH',{lifecycleRules:[{id:'invalid',enabled:true,expireAfterDays:days}]},scopeA);
  const put=(path:string,data:string|Buffer,mime='text/plain')=>response(storageApi+'/upload',{method:'POST',headers:{...scopeA,'content-type':mime,'x-storage-path':path},body:data as BodyInit});
  assert.equal((await put('range.txt','0123456789')).status,201);
  const getRange=(range:string)=>response(storageApi+'/download/range.txt',{headers:{...scopeA,range}});
  const suffix=await getRange('bytes=-3');assert.equal(suffix.status,206);assert.equal(suffix.headers.get('content-range'),'bytes 7-9/10');assert.equal(await suffix.text(),'789');
  const middle=await getRange('bytes=2-4');assert.equal(middle.status,206);assert.equal(await middle.text(),'234');
  for(const invalid of ['bytes=-0','bytes=10-','bytes=4-2','bytes=0-1,3-4']){const denied=await getRange(invalid);assert.equal(denied.status,416);assert.equal(denied.headers.get('content-range'),'bytes */10');}
  assert.equal((await put('literal_%/only.txt','one')).status,201);
  assert.equal((await put('literal_X/other.txt','two')).status,201);
  const literal=await json(storageApi+'/objects?prefix='+encodeURIComponent('literal_%/'),200,'GET',undefined,scopeA);
  assert.deepEqual(literal.objects.map((o:any)=>o.path),['literal_%/only.txt']);
  assert.equal((await put('oversized.txt',Buffer.alloc(1024*1024+1))).status,400);
  assert.equal((await put('forbidden.bin','bytes','application/octet-stream')).status,400);
  await json(storageApi+'/upload',400,'POST',{base64:'!!!!',mimeType:'text/plain'},{...scopeA,'x-storage-path':'invalid.txt'});
  const png=await sharp({create:{width:64,height:48,channels:3,background:'#345678'}}).png().toBuffer();
  assert.equal((await put('source.png',png,'image/png')).status,201);
  for(const format of ['png','jpeg','webp','avif']){
    const transformed=await response(storageApi+'/transform/source.png?width=32&height=24&format='+format,{headers:scopeA});
    assert.equal(transformed.status,200,'real '+format+' transform');assert.equal(transformed.headers.get('content-type')?.split(';')[0],'image/'+format);
    const metadata=await sharp(Buffer.from(await transformed.arrayBuffer())).metadata();
    assert.equal(metadata.width,32);assert.equal(metadata.height,24);
    assert.equal(metadata.format==='heif'&&metadata.compression==='av1'?'avif':metadata.format,format);
  }
  for(const query of ['width=0','width=4097','quality=NaN','format=gif','width=32&width=64'])assert.equal((await response(storageApi+'/transform/source.png?'+query,{headers:scopeA})).status,400);
  // Runtime input guards must reject array-like values before reading length or slicing.
  const invalidContent={code:'INVALID_FILE_CONTENT'};
  for(const candidate of [null,undefined,[],new Uint8Array([1]),{length:4,subarray:()=>Buffer.alloc(4)},'text']){
    assert.throws(()=>assertStorageBuffer('guard.txt','text/plain',candidate),invalidContent);
  }
  assert.throws(()=>assertStorageBuffer(['guard.txt'],'text/plain',Buffer.from('ok')),invalidContent);
  assert.throws(()=>assertStorageBuffer('guard.txt',['text/plain'],Buffer.from('ok')),invalidContent);
  assert.throws(()=>assertStorageContent('guard.txt','text/plain','2',Buffer.from('ok'),Buffer.from('ok')),invalidContent);
  assert.throws(()=>assertStorageContent('guard.txt','text/plain',2,[],Buffer.from('ok')),invalidContent);
  const lengthTrap={get length():never{throw new Error('Untrusted length accessed');}};
  assert.throws(()=>assertStorageBuffer('guard.txt','text/plain',lengthTrap),invalidContent);
  assert.doesNotThrow(()=>assertStorageBuffer('guard.txt','text/plain',Buffer.from('ok')));
  const binaryWindow=Buffer.from('prefix-ok-suffix').subarray(7,9);
  assert.doesNotThrow(()=>assertStorageBuffer('guard.txt','text/plain',binaryWindow));
  assert.doesNotThrow(()=>assertStorageBuffer('guard.txt','text/plain',Buffer.alloc(0)));
  console.log('E02-ST-D2 runtime storage content type guards: PASS');
  const invalidPng=await put('fake.png','not an image','image/png');assert.equal(invalidPng.status,400);assert.equal((await invalidPng.json()).error.code,'INVALID_FILE_CONTENT');
  assert.equal((await put('wrong-extension.png','not an image','text/plain')).status,400);
  assert.equal((await put('truncated.png',png.subarray(0,32),'image/png')).status,400);
  assert.equal((await response(storageApi+'/transform/fake.png?format=png',{headers:scopeA})).status,404);
  const pngJson=await json(storageApi+'/upload',201,'POST',{base64:png.toString('base64'),mimeType:'image/png'},{...scopeA,'x-storage-path':'json.png'});assert.equal(pngJson.checksum,createHash('sha256').update(png).digest('hex'));
  await json(storageApi+'/upload',400,'POST',{base64:Buffer.from('fake').toString('base64'),mimeType:'image/png'},{...scopeA,'x-storage-path':'json-fake.png'});
  const bigPixels=await sharp({create:{width:4100,height:4100,channels:3,background:'#112233'}}).png().toBuffer();
  assert.equal((await put('big-pixels.png',bigPixels,'image/png')).status,201);
  assert.equal((await response(storageApi+'/transform/big-pixels.png?width=16',{headers:scopeA})).status,400);
  assert.equal((await response(storageApi+'/transform/source.png?width=4096&height=4096',{headers:scopeA})).status,400);
  const imageMultipart=await json(storageApi+'/multipart',201,'POST',{path:'multipart-fake.png',mimeType:'image/png'},scopeA);
  await expect('/api/storage/multipart/'+imageMultipart.id+'/parts/1',201,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:'not a PNG'});
  const rejectedImage=await json('/api/storage/multipart/'+imageMultipart.id+'/complete',400,'POST',{},scopeA);assert.equal(rejectedImage.error.code,'INVALID_FILE_CONTENT');
  assert.equal((await json('/api/storage/multipart/'+imageMultipart.id,200,'GET',undefined,scopeA)).status,'pending');
  await json('/api/storage/multipart/'+imageMultipart.id,200,'DELETE',undefined,scopeA);
  const validImageMultipart=await json(storageApi+'/multipart',201,'POST',{path:'multipart.png',mimeType:'image/png'},scopeA);
  await expect('/api/storage/multipart/'+validImageMultipart.id+'/parts/1',201,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:png.subarray(0,20) as unknown as BodyInit});
  await expect('/api/storage/multipart/'+validImageMultipart.id+'/parts/2',201,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:png.subarray(20) as unknown as BodyInit});
  assert.equal((await json('/api/storage/multipart/'+validImageMultipart.id+'/complete',200,'POST',{},scopeA)).checksum,createHash('sha256').update(png).digest('hex'));
  const issueSigned=async(path:string,expiresIn=60)=>{
    const issued=await json('/api/storage/signed-upload-url',200,'POST',{bucket:storageProof,path,expiresIn},scopeA);
    const url=new URL(issued.signedUrl);assert.equal(url.pathname.startsWith('/storage/v1/object/upload/'),true);
    return{route:url.pathname+url.search,expiresAt:issued.expiresAt};
  };
  const badImageCapability=await issueSigned('signed-fake.png');
  const badImageSigned=await response(badImageCapability.route,{method:'PUT',headers:{'content-type':'image/png'},body:'fake'});
  assert.equal(badImageSigned.status,400);assert.equal((await badImageSigned.json()).error.code,'INVALID_FILE_CONTENT');
  const goodImageCapability=await issueSigned('signed.png');
  assert.equal((await response(goodImageCapability.route,{method:'PUT',headers:{'content-type':'image/png'},body:png as unknown as BodyInit})).status,201);
  console.log('E02-ST-D content: real raw, JSON, signed and assembled multipart MIME validation, truncated signature and oversized decoded pixels denied: PASS');
  const capability=await issueSigned('signed.txt');
  const redemption=()=>response(capability.route,{method:'PUT',headers:{'content-type':'text/plain'},body:'signed upload bytes'});
  const outcomes=await Promise.all([redemption(),redemption()]);assert.deepEqual(outcomes.map(r=>r.status).sort((a,b)=>a-b),[201,403]);
  for(const outcome of outcomes)await outcome.text();
  const readSigned=await response(storageApi+'/download/signed.txt',{headers:scopeA});assert.equal(await readSigned.text(),'signed upload bytes');
  await json('/api/storage/signed-upload-url',409,'POST',{bucket:storageProof,path:'signed.txt'},scopeA);
  const race=await issueSigned('race.txt');assert.equal((await put('race.txt','protected original')).status,201);
  assert.equal((await response(race.route,{method:'PUT',headers:{'content-type':'text/plain'},body:'must not replace'})).status,409);
  assert.equal(await (await response(storageApi+'/download/race.txt',{headers:scopeA})).text(),'protected original');
  const expired=await issueSigned('expired.txt',1);
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,Date.parse(expired.expiresAt)-Date.now())+150));
  assert.equal((await response(expired.route,{method:'PUT',headers:{'content-type':'text/plain'},body:'expired'})).status,403);
  const publicPath='/storage/v1/object/public/'+storageProof+'/range.txt?project='+encodeURIComponent(projectA.id)+'&environment='+encodeURIComponent(environmentA.id);
  assert.equal((await response(publicPath)).status,404);
  await json(storageApi,200,'PATCH',{isPublic:true},scopeA);
  const origin='https://allowed.invalid';
  const publicRead=await response(publicPath,{headers:{origin}});assert.equal(publicRead.status,200);assert.equal(publicRead.headers.get('access-control-allow-origin'),origin);assert.equal(await publicRead.text(),'0123456789');
  const preflight=(o:string,method:string,headers='Range')=>response(publicPath,{method:'OPTIONS',headers:{origin:o,'access-control-request-method':method,'access-control-request-headers':headers}});
  const allowedCors=await preflight(origin,'GET');assert.equal(allowedCors.status,204);assert.equal(allowedCors.headers.get('access-control-max-age'),'0');
  assert.equal((await preflight('https://other.invalid','GET')).status,403);
  assert.equal((await preflight(origin,'GET','X-Unapproved')).status,403);
  assert.equal((await preflight(origin,'PUT')).status,403);
  assert.equal((await response(publicPath,{headers:{origin:'https://other.invalid'}})).status,403);
  await json(storageApi,200,'PATCH',{isPublic:false},scopeA);
  assert.equal((await response(publicPath)).status,404);
  assert.equal((await response(publicPath,{method:'DELETE'})).status,405);
  assert.equal((await put('versioned.txt','first version')).status,201);
  assert.equal((await put('versioned.txt','second version')).status,201);
  const restorePath=storageApi+'/versions/restore';
  const rollback=()=>response(restorePath,{method:'POST',headers:{...scopeA,'content-type':'application/json'},body:JSON.stringify({path:'versioned.txt',version:1,expectedVersion:2})});
  const rollbackResults=await Promise.all([rollback(),rollback()]);
  assert.deepEqual(rollbackResults.map(r=>r.status).sort((a,b)=>a-b),[200,409]);
  const winner=await rollbackResults.find(r=>r.status===200)!.json();assert.equal(winner.version,3);
  assert.equal(await (await response(storageApi+'/download/versioned.txt',{headers:scopeA})).text(),'first version');
  const retained=await json(storageApi+'/versions?path=versioned.txt',200,'GET',undefined,scopeA);
  assert.deepEqual(retained.map((v:any)=>v.version),[2,1]);assert.ok(retained.every((v:any)=>!v.storageKey));
  const foreignRestore=await response(restorePath,{method:'POST',headers:{...scopeB,'content-type':'application/json'},body:JSON.stringify({path:'versioned.txt',version:1,expectedVersion:3})});
  assert.equal(foreignRestore.status,404);
  const beforeDelete=await issueSigned('deleted-bucket.txt');
  const remaining=await json(storageApi+'/objects',200,'GET',undefined,scopeA);
  for(const item of remaining.objects)await json(storageApi+'/objects/'+item.path.split('/').map(encodeURIComponent).join('/')+'?soft=false',200,'DELETE',undefined,scopeA);
  await json(storageApi,200,'DELETE',undefined,scopeA);
  await json('/api/storage/buckets',201,'POST',{name:storageProof},scopeA);
  assert.equal((await response(beforeDelete.route,{method:'PUT',headers:{'content-type':'text/plain'},body:'old capability'})).status,409);
  await json(storageApi,200,'DELETE',undefined,scopeA);
  await json('/api/storage/reconcile',200,'POST',undefined,scopeA);
  console.log('E02-ST-A Storage real: size and MIME policy, literal prefix, ranges and 416, four image formats and limits, atomic create-only signed upload and expiry, private/public and bucket CORS, concurrent version rollback and stale bucket capability: PASS');

  // Give the independent policy matrix its own natural ingress window.
  // Do not reset Redis or weaken the production limiter.
  await new Promise(resolve=>setTimeout(resolve,61000));
  // ST-B: an INSERT-only policy must never authorize an UPDATE after
  // competing publications; the tombstone is also an existing row.
  const rlsBucket='rls-write-'+run,rlsApi='/api/storage/buckets/'+rlsBucket;
  await json('/api/storage/buckets',201,'POST',{name:rlsBucket,fileSizeLimit:1024},scopeA);
  await json('/api/security/policies',201,'POST',{name:'RLS INSERT only '+run,resourceType:'storage',resource:rlsBucket+'/*',operation:'INSERT',condition:'true'},scopeA);
  const rlsPut=(path:string,body:string)=>response(rlsApi+'/upload',{method:'POST',headers:{...scopeA,'content-type':'text/plain','x-storage-path':path},body});
  const writers=await Promise.all([rlsPut('race.txt','first'),rlsPut('race.txt','second')]);
  assert.deepEqual(writers.map(r=>r.status).sort((a,b)=>a-b),[201,403]);
  const created=await writers.find(r=>r.status===201)!.json();assert.equal(created.version,1);
  await writers.find(r=>r.status===403)!.text();
  assert.equal((await rlsPut('race.txt','overwrite')).status,403);
  const mpCreate=()=>json(rlsApi+'/multipart',201,'POST',{path:'mp-race.txt',mimeType:'text/plain'},scopeA);
  const mpSessions=await Promise.all([mpCreate(),mpCreate()]);
  for(const m of mpSessions)await expect('/api/storage/multipart/'+m.id+'/parts/1',201,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:'multipart race'});
  const mpResults=await Promise.all(mpSessions.map(m=>response('/api/storage/multipart/'+m.id+'/complete',{method:'POST',headers:{...scopeA,'content-type':'application/json'},body:'{}'})));
  assert.deepEqual(mpResults.map(r=>r.status).sort((a,b)=>a-b),[200,403]);
  for(const result of mpResults)await result.text();
  // INSERT alone cannot read or transfer an existing source.
  await json(rlsApi+'/copy',403,'POST',{from:'race.txt',to:'copy.txt'},scopeA);
  await json(rlsApi+'/move',403,'POST',{from:'race.txt',to:'moved.txt'},scopeA);
  // Authorize DELETE and SELECT only for the cleanup and tombstone probe.
  for(const operation of ['SELECT','DELETE'])await json('/api/security/policies',201,'POST',{name:'RLS '+operation+' '+run,resourceType:'storage',resource:rlsBucket+'/*',operation,condition:'true'},scopeA);
  const copy=()=>response(rlsApi+'/copy',{method:'POST',headers:{...scopeA,'content-type':'application/json'},body:JSON.stringify({from:'race.txt',to:'copy.txt'})});
  const copyResults=await Promise.all([copy(),copy()]);
  assert.deepEqual(copyResults.map(r=>r.status).sort((a,b)=>a-b),[201,409]);
  const copied=await copyResults.find(r=>r.status===201)!.json();assert.notEqual(copied.id,created.id);assert.equal(copied.checksum,created.checksum);
  await copyResults.find(r=>r.status===409)!.text();
  const moved=await json(rlsApi+'/move',200,'POST',{from:'copy.txt',to:'moved.txt'},scopeA);
  assert.equal(moved.id,copied.id);assert.equal(moved.checksum,copied.checksum);assert.equal(moved.version,copied.version);
  await expect(rlsApi+'/download/copy.txt',404,{headers:scopeA});
  const movedBytes=await response(rlsApi+'/download/moved.txt',{headers:scopeA});assert.equal(movedBytes.status,200);assert.equal(createHash('sha256').update(Buffer.from(await movedBytes.arrayBuffer())).digest('hex'),created.checksum);
  await json(rlsApi+'/move',409,'POST',{from:'moved.txt',to:'race.txt'},scopeA);
  await json(rlsApi+'/objects/moved.txt',200,'DELETE',undefined,scopeA);
  await json(rlsApi+'/restore',403,'POST',{path:'moved.txt'},scopeA);
  await json(rlsApi+'/objects/race.txt',200,'DELETE',undefined,scopeA);
  assert.equal((await rlsPut('race.txt','must not resurrect')).status,403);
  await json(rlsApi+'/objects/mp-race.txt',200,'DELETE',undefined,scopeA);
  // UPDATE enables explicitly authorized restore and multipart cleanup.
  await json('/api/security/policies',201,'POST',{name:'RLS UPDATE cleanup '+run,resourceType:'storage',resource:rlsBucket+'/*',operation:'UPDATE',condition:'true'},scopeA);
  const restoredRls=await json(rlsApi+'/restore',200,'POST',{path:'moved.txt'},scopeA);assert.equal(restoredRls.id,moved.id);assert.equal(restoredRls.checksum,moved.checksum);
  await json(rlsApi+'/objects/moved.txt',200,'DELETE',undefined,scopeA);
  for(let i=0;i<mpSessions.length;i++)if(mpResults[i].status===403)await json('/api/storage/multipart/'+mpSessions[i].id,200,'DELETE',undefined,scopeA);
  await json(rlsApi,200,'DELETE',undefined,scopeA);
  await json('/api/storage/reconcile',200,'POST',undefined,scopeA);
  console.log('E02-ST-B2 RLS: competing direct and multipart INSERT cannot overwrite; soft-deleted path cannot be resurrected with INSERT-only policy; denied read/copy/move, atomic destination collision and rename, restore requires UPDATE: PASS');

  // Real concurrent client requests, resumable state, checksums and bounded
  // staging over the production-mode RustFS adapter.
  const bucketName='multipart-'+run;
  await json('/api/storage/buckets',201,'POST',{name:bucketName,fileSizeLimit:20*1024*1024},scopeA);
  await json('/api/security/policies',201,'POST',{name:'Multipart proof',resourceType:'storage',resource:bucketName+'/*',operation:'*',condition:'true'},scopeA);
  for (const malformed of [12, true, ['invalid'], {length:32}]) {
    const rejected=await json(`/api/storage/buckets/${bucketName}/upload`,400,'POST',{base64:malformed},{...scopeA,'x-storage-path':'invalid-type.bin'});
    assert.equal(rejected.error.code,'INVALID_INPUT');
  }
  await expect(`/api/storage/buckets/${bucketName}/download/invalid-type.bin`,404,{headers:scopeA});
  const mp=await json(`/api/storage/buckets/${bucketName}/multipart`,201,'POST',{path:'large.bin',mimeType:'application/octet-stream'},scopeA);
  const held=await json(`/api/storage/buckets/${bucketName}/multipart`,201,'POST',{path:'held.bin'},scopeA);
  const holds=Array.from({length:4},(_,i)=>{
    let req:ReturnType<typeof httpRequest>;
    const result=new Promise<number>((resolve,reject)=>{
      req=httpRequest(base+'/api/storage/multipart/'+held.id+'/parts/'+(i+1),{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream','content-length':'2'},agent:false},res=>{res.resume();res.once('end',()=>resolve(res.statusCode||0));});
      req.once('error',reject);req.setTimeout(15000,()=>req.destroy(new Error('Multipart held request timed out.')));req.write('a');
    });
    void result.catch(()=>undefined);
    return{finish:()=>req!.end('b'),abort:()=>req!.destroy(),result};
  });
  try{
    await new Promise(resolve=>setTimeout(resolve,1000));
    const busy=await response('/api/storage/multipart/'+held.id+'/parts/5',{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:'ab'});
    assert.equal(busy.status,429);assert.equal((await busy.json()).error.code,'PART_RECEIVERS_BUSY');
    for(const h of holds)h.finish();
    assert.deepEqual(await Promise.all(holds.map(h=>h.result)),[201,201,201,201]);
  }finally{for(const h of holds)h.abort();await Promise.allSettled(holds.map(h=>h.result));}
  await json('/api/storage/multipart/'+held.id,200,'DELETE',undefined,scopeA);
  console.log('E02-ST-D multipart admission: four streaming receivers, fifth rejected, admitted requests complete: PASS');
  const mpPath=`/api/storage/multipart/${mp.id}`;
  const first=Buffer.alloc(6*1024*1024,17),second=Buffer.alloc(6*1024*1024,29);
  const hash=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
  const part=(n:number,bytes:Buffer,checksum=hash(bytes))=>expect(mpPath+'/parts/'+n,201,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream','x-content-sha256':checksum},body:bytes as unknown as BodyInit});
  await expect(mpPath+'/parts/1',400,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream','x-content-sha256':'0'.repeat(64)},body:first as unknown as BodyInit});
  await expect(mpPath+'/parts/1',400,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream','content-encoding':'gzip'},body:Buffer.from('not compressed') as unknown as BodyInit});
  await Promise.all([part(2,second),part(1,first)]);
  await part(1,first);
  const resume=await json(mpPath,200,'GET',undefined,scopeA);
  assert.deepEqual(resume.parts.map((p:any)=>p.partNumber),[1,2]);
  assert.equal(resume.uploadedBytes,first.length+second.length);
  assert.ok(resume.parts.every((p:any)=>p.checksum&&!p.storageKey));
  await json(mpPath,404,'GET',undefined,scopeB);
  await json(mpPath,404,'GET',undefined,bearer(rootToken,{'x-organization-id':organizationA.id,'x-project-id':projectA.id,'x-environment-id':environmentA.id}));
  await json(mpPath+'/complete',400,'POST',{checksum:'0'.repeat(64)},scopeA);
  const checksum=createHash('sha256').update(first).update(second).digest('hex');
  const completed=await json(mpPath+'/complete',200,'POST',{checksum},scopeA);
  const replay=await json(mpPath+'/complete',200,'POST',{checksum},scopeA);
  assert.equal(completed.id,replay.id);assert.equal(completed.version,replay.version);assert.equal(completed.checksum,checksum);
  const downloaded=await response(`/api/storage/buckets/${bucketName}/download/large.bin`,{headers:scopeA});
  assert.equal(downloaded.status,200);assert.equal(hash(Buffer.from(await downloaded.arrayBuffer())),checksum);
  const limited=await json(`/api/storage/buckets/${bucketName}/multipart`,201,'POST',{path:'limited.bin'},scopeA);
  await json(`/api/storage/buckets/${bucketName}`,200,'PATCH',{fileSizeLimit:1024},scopeA);
  await expect(`/api/storage/multipart/${limited.id}/parts/1`,400,{method:'PUT',headers:{...scopeA,'content-type':'application/octet-stream'},body:Buffer.alloc(1025) as unknown as BodyInit});
  await json(`/api/storage/multipart/${limited.id}`,200,'DELETE',undefined,scopeA);
  console.log('Real multipart: concurrent parts, idempotent retry, scoped resume, checksum rejection, streaming assembly, replay and bucket cap: PASS');

  if(process.env.BRISABASE_STORAGE_RESTART_FIXTURE){
    // SDK uses the data-plane API key, not a management JWT. The fixture
    // contains a disposable credential and is never uploaded as evidence.
    const sdk=createClient({url:base,projectId:projectA.id,environmentId:environmentA.id,apiKey:keyA.fullSecretKey});
    await json(`/api/storage/buckets/${bucketName}`,200,'PATCH',{fileSizeLimit:128*1024*1024,lifecycleRules:[{id:'literal',enabled:true,prefix:'old_%/',expireAfterDays:1,abortIncompleteMultipartAfterDays:1}]},scopeA);
    const resumed=await sdk.storage.initiateMultipart(bucketName,'restart.bin');
    const chunk=Buffer.alloc(28*1024*1024,71);
    const checksum=createHash('sha256').update(chunk).digest('hex');
    console.log('SDK multipart fixture: streaming two concurrent 28 MiB parts.');
    await Promise.all([sdk.storage.uploadPart(resumed.id,1,chunk,checksum),sdk.storage.uploadPart(resumed.id,2,chunk,checksum)]);
    console.log('SDK multipart fixture: both 28 MiB part requests committed.');
    const beforeRestart=await sdk.storage.multipartStatus(resumed.id);
    assert.equal(beforeRestart.uploadedBytes,56*1024*1024);
    assert.deepEqual(beforeRestart.parts.map(p=>p.partNumber),[1,2]);
    const oldSession=await sdk.storage.initiateMultipart(bucketName,'old_%/pending');
    const otherSession=await sdk.storage.initiateMultipart(bucketName,'old_X/pending');
    await sdk.storage.uploadPart(oldSession.id,1,Buffer.from('expired'));
    await sdk.storage.uploadPart(otherSession.id,1,Buffer.from('keep'));
    await sdk.storage.upload(bucketName,'old_%/expire.txt','expire','text/plain');
    await sdk.storage.upload(bucketName,'old_X/keep.txt','keep','text/plain');
    await sdk.storage.upload(bucketName,'orphan.txt','old','text/plain');
    await sdk.storage.upload(bucketName,'orphan.txt','new','text/plain');
    // Dedicated recovery table; preserve the exact restored tenant fixtures.
    const replayTable = `realtime_contract_${run}`;
    await json('/api/database/tables',201,'POST',{name:replayTable,columns},scopeA);
    await json('/api/security/policies',201,'POST',{name:'Realtime recovery fixture policy',resourceType:'table',resource:replayTable,operation:'*',condition:'true'},scopeA);
    await json(`/api/database/tables/${replayTable}/rows`,201,'POST',{id:'replay-before-restart',tenant:'A'},scopeA);
    const unchangedA=await json(`/api/database/tables/${table}/rows`,200,'GET',undefined,scopeA);
    const unchangedB=await json(`/api/database/tables/${table}/rows`,200,'GET',undefined,scopeB);
    assert.deepEqual(unchangedA.rows.map((row:any)=>row.tenant),['A']);
    assert.deepEqual(unchangedB.rows.map((row:any)=>row.tenant),['B']);
    // Exercise the actual hosting upload route with a disposable deployment.
    const hostingSite=await json('/api/hosting/sites',201,'POST',{name:'Hosting upload contract',slug:`hosting-upload-${run}`},scopeA);
    const hostingDeployment=await json(`/api/hosting/sites/${hostingSite.id}/deployments/start`,201,'POST',undefined,scopeA);
    const uploadRoute=`/api/hosting/sites/${hostingSite.id}/deployments/${hostingDeployment.id}/files`;
    const binaryHeaders={...scopeA,'content-type':'application/octet-stream'};
    const invalidBody=await json(`${uploadRoute}?path=index.html`,400,'PUT',{length:100},scopeA);
    assert.equal(invalidBody.error.code,'INVALID_UPLOAD_BODY');
    // JSON scalar roots fail at Express strict parsing, before the upload handler.
    const scalar=await json(`${uploadRoute}?path=invalid.txt`,400,'PUT','not binary',scopeA);
    assert.equal(scalar.error.code,'INVALID_REQUEST_BODY');
    assert.equal(scalar.error.message,'Malformed request body.');
    const malformed=await expect(`${uploadRoute}?path=invalid.txt`,400,{method:'PUT',headers:{...scopeA,'content-type':'application/json'},body:'{"invalid":'});
    assert.equal(malformed.error.code,'INVALID_REQUEST_BODY');
    assert.equal(malformed.error.message,'Malformed request body.');
    for(const invalid of [[1,2,3],{type:'Buffer',data:[1,2,3],length:3}]){
      const rejected=await json(`${uploadRoute}?path=invalid.txt`,400,'PUT',invalid,scopeA);
      assert.equal(rejected.error.code,'INVALID_UPLOAD_BODY');
    }
    const empty=await expect(`${uploadRoute}?path=empty.txt`,400,{method:'PUT',headers:binaryHeaders,body:Buffer.alloc(0)});
    assert.equal(empty.error.code,'INVALID_UPLOAD_BODY');
    const afterRejected=(await json(`/api/hosting/sites/${hostingSite.id}/deployments`,200,'GET',undefined,scopeA)).find((item:any)=>item.id===hostingDeployment.id);
    assert.equal(afterRejected.fileCount,0,'Rejected inputs must not mutate the deployment manifest');
    assert.equal(afterRejected.sizeBytes,0);
    assert.deepEqual(afterRejected.manifest,{});
    const repeatedPath=await expect(`${uploadRoute}?path=index.html&path=other.html`,400,{method:'PUT',headers:binaryHeaders,body:'test'});
    assert.equal(repeatedPath.error.code,'INVALID_UPLOAD_PATH');
    await expect(`${uploadRoute}?path=${encodeURIComponent('../index.html')}`,400,{method:'PUT',headers:binaryHeaders,body:'test'});
    for(const reservedPath of ['__proto__','constructor','prototype','nested/../index.html']) await expect(`${uploadRoute}?path=${encodeURIComponent(reservedPath)}`,400,{method:'PUT',headers:binaryHeaders,body:'test'});
    const validUpload=await expect(`${uploadRoute}?path=index.html`,201,{method:'PUT',headers:binaryHeaders,body:'<!doctype html><title>Contract</title>'});
    assert.equal(validUpload.path,'index.html');
    assert.equal(validUpload.size,Buffer.byteLength('<!doctype html><title>Contract</title>'));
    console.log('Hosting binary upload: malformed body and path denied, valid upload accepted: PASS');
    const deploymentBase=`/api/hosting/sites/${hostingSite.id}/deployments`;
    // Race two independent starts against the real PostgreSQL transaction lock.
    const [versionTwo,versionThree]=await Promise.all([
      json(`${deploymentBase}/start`,201,'POST',undefined,scopeA),
      json(`${deploymentBase}/start`,201,'POST',undefined,scopeA),
    ]);
    assert.deepEqual([hostingDeployment.version,versionTwo.version,versionThree.version].sort((a,b)=>a-b),[1,2,3]);
    await json(`${deploymentBase}/${hostingDeployment.id}/finalize`,200,'POST',{activate:false},scopeA);
    const nextUpload=await expect(`${deploymentBase}/${versionTwo.id}/files?path=index.html`,201,{method:'PUT',headers:binaryHeaders,body:'<!doctype html><title>Second version</title>'});
    assert.equal(nextUpload.path,'index.html');
    await json(`${deploymentBase}/${versionTwo.id}/finalize`,200,'POST',{activate:false},scopeA);
    const invalidActivation=await response(`${deploymentBase}/${versionThree.id}/activate`,{method:'POST',headers:scopeA});
    assert.ok(invalidActivation.status>=400,'Uploading deployment must not activate');
    const foreignActivation=await response(`${deploymentBase}/${hostingDeployment.id}/activate`,{method:'POST',headers:scopeB});
    assert.ok([403,404].includes(foreignActivation.status),'Foreign scope must not activate a deployment');
    await Promise.all([json(`${deploymentBase}/${hostingDeployment.id}/activate`,200,'POST',undefined,scopeA),json(`${deploymentBase}/${versionTwo.id}/activate`,200,'POST',undefined,scopeA)]);
    const versions=await json(deploymentBase,200,'GET',undefined,scopeA);
    assert.equal(versions.filter((item:any)=>item.status==='active').length,1,'Exactly one deployment must remain active after a race');
    await json(`${deploymentBase}/${versionTwo.id}/activate`,200,'POST',undefined,scopeA);
    const publicPath=`/hosting/v1/${projectA.id}/${environmentA.id}/${hostingSite.slug}/index.html`;
    assert.match(await expect(publicPath,200),/Second version/);
    await json(`${deploymentBase}/${hostingDeployment.id}/activate`,200,'POST',undefined,scopeA);
    assert.match(await expect(publicPath,200),/<title>Contract<\/title>/);
    const rolledBack=await json(deploymentBase,200,'GET',undefined,scopeA);
    assert.equal(rolledBack.filter((item:any)=>item.status==='active').length,1);
    assert.equal(rolledBack.find((item:any)=>item.status==='active').id,hostingDeployment.id);
    console.log('Hosting concurrent version allocation, scoped activation and rollback: PASS');
    // The previously allocated third version is still uploading.
    const thirdFiles=`${deploymentBase}/${versionThree.id}/files`;
    const home='<!doctype html><title>Integrity contract</title>';
    const asset='body { color: #123456; }';
    const [homeUpload,assetUpload]=await Promise.all([
      expect(`${thirdFiles}?path=index.html`,201,{method:'PUT',headers:binaryHeaders,body:home}),
      expect(`${thirdFiles}?path=style.css`,201,{method:'PUT',headers:binaryHeaders,body:asset}),
    ]);
    assert.equal(homeUpload.checksum,createHash('sha256').update(home).digest('hex'));
    assert.equal(assetUpload.checksum,createHash('sha256').update(asset).digest('hex'));
    let third=(await json(deploymentBase,200,'GET',undefined,scopeA)).find((item:any)=>item.id===versionThree.id);
    assert.equal(third.fileCount,2);
    assert.equal(third.sizeBytes,Buffer.byteLength(home)+Buffer.byteLength(asset));
    const replacement='body { color: #abcdef; } /* substituição: café ☕ */';
    const replaced=await expect(`${thirdFiles}?path=style.css`,201,{method:'PUT',headers:binaryHeaders,body:replacement});
    assert.equal(replaced.size,Buffer.byteLength(replacement),'Persisted size must count bytes, not text characters');
    assert.equal(replaced.checksum,createHash('sha256').update(replacement).digest('hex'));
    const [racingUpload,seal]=await Promise.all([
      response(`${thirdFiles}?path=race.txt`,{method:'PUT',headers:binaryHeaders,body:'race'}),
      json(`${deploymentBase}/${versionThree.id}/finalize`,200,'POST',{activate:false},scopeA),
    ]);
    assert.ok([201,409].includes(racingUpload.status),'Upload racing finalization must commit fully or be rejected');
    assert.equal(seal.status,'ready');
    const included=racingUpload.status===201;
    assert.equal(Object.hasOwn(seal.manifest,'race.txt'),included);
    assert.equal(seal.fileCount,included?3:2);
    assert.equal(seal.sizeBytes,Buffer.byteLength(home)+Buffer.byteLength(replacement)+(included?4:0));
    assert.equal(seal.manifest['style.css'].checksum,createHash('sha256').update(replacement).digest('hex'));
    await expect(`${thirdFiles}?path=index.html`,409,{method:'PUT',headers:binaryHeaders,body:'late mutation'});
    const directPath=`sites/${hostingSite.id}/${versionThree.id}/index.html`;
    const directWrite=await response(`/storage/v1/object/bb-hosting/${directPath}`,{method:'POST',headers:{apikey:keyA.fullSecretKey,'x-brisabase-service-bypass':'true','content-type':'application/octet-stream'},body:'out-of-band mutation'});
    assert.ok([400,403,404].includes(directWrite.status),'Application credentials must not mutate hosting artifacts');
    const directList=await json('/api/storage/buckets',200,'GET',undefined,scopeA);
    assert.ok(!directList.some((item:any)=>item.name==='bb-hosting'),'Reserved hosting bucket must be hidden from general storage');
    await json(`${deploymentBase}/${versionThree.id}/activate`,200,'POST',undefined,scopeA);
    assert.equal(await expect(publicPath,200),home);
    assert.equal(await expect(publicPath.replace(/index\.html$/,'style.css'),200),replacement);
    await json(`${deploymentBase}/${hostingDeployment.id}/activate`,200,'POST',undefined,scopeA);
    assert.match(await expect(publicPath,200),/<title>Contract<\/title>/);
    console.log('Hosting concurrent uploads, verified SHA-256 manifest, atomic seal and reserved storage isolation: PASS');
    const isolated=await response(publicPath);
    assert.equal(isolated.status,200);
    const policy=isolated.headers.get('content-security-policy')||'';
    assert.match(policy,/sandbox allow-scripts/);
    assert.ok(!policy.includes('allow-same-origin'));
    assert.equal(isolated.headers.get('access-control-allow-origin'),'*');
    await isolated.text();
    const oldPreview=publicPath.replace(/index\.html$/,`_deploy/${versionThree.id}/index.html`);
    await expect(oldPreview,404);
    const issue=`${deploymentBase}/${versionThree.id}/preview`;
    const foreignGrant=await response(issue,{method:'POST',headers:scopeB});
    assert.ok([403,404].includes(foreignGrant.status),'Foreign project must not issue a preview grant');
    const grant=await json(issue,201,'POST',undefined,scopeA);
    assert.ok(Date.parse(grant.expiresAt)>Date.now()&&Date.parse(grant.expiresAt)<=Date.now()+300000);
    assert.ok(grant.path.startsWith(publicPath.replace(/index\.html$/,`_deploy/${versionThree.id}/`)));
    const previewPath=grant.path+'index.html';
    const preview=await response(previewPath);
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get('cache-control'),'no-store');
    assert.match(preview.headers.get('content-security-policy')||'',/sandbox allow-scripts/);
    assert.equal(await preview.text(),home);
    const previewAsset=await response(grant.path+'style.css');
    assert.equal(previewAsset.status,200);assert.equal(await previewAsset.text(),replacement);
    assert.equal((await response(previewPath.replace(versionThree.id,versionTwo.id))).status,404);
    assert.equal((await response(previewPath.replace(projectA.id,projectB.id))).status,404);
    assert.equal((await response(previewPath.replace(/\/[a-f0-9]{64}\//,'/'+('0'.repeat(64))+'/'))).status,404);
    assert.equal((await response(oldPreview.replace('/_deploy/','/_DEPLOY/'))).status,404);
    const opaqueAsset=await response(publicPath,{headers:{Origin:'null'}});
    assert.equal(opaqueAsset.status,200);
    assert.equal(opaqueAsset.headers.get('access-control-allow-origin'),'*');
    await opaqueAsset.text();
    for(const route of ['/','/api/hosting/sites','/api/admin/auth/login','/health/required']){
      const restricted=await response(route,{headers:{...scopeA,'x-brisabase-hosting-only':'1'}});
      assert.equal(restricted.status,404,'Hosting-only virtual hosts must never expose platform routes');
    }
    assert.equal(await explicitHostStatus('/','app.contract.invalid'),200,'Configured platform hostname remains reachable');
    assert.equal(await explicitHostStatus('/','unverified-host.contract.invalid'),404,'Unverified virtual hostname must fail closed');
    assert.equal(await explicitHostStatus('/health/required','unverified-host.contract.invalid'),404,'Unknown hostname must not reach platform health API');
    assert.equal(await explicitHostStatus('/','UNVERIFIED-HOST.CONTRACT.INVALID.'),404,'Canonicalization must not permit an unknown hostname');
    const siteConfig=`/api/hosting/sites/${hostingSite.id}/config`;
    for(const target of ['//foreign.invalid/path','/\\foreign.invalid/path']){
      await json(siteConfig,400,'PATCH',{redirects:[{from:'go',to:target}]},scopeA);
    }
    await json(siteConfig,200,'PATCH',{redirects:[{from:'go',to:'/index.html',status:302}]},scopeA);
    const redirect=await response(publicPath.replace(/index\.html$/,'go'),{redirect:'manual'});
    assert.equal(redirect.status,302);
    assert.equal(redirect.headers.get('location'),publicPath);
    await json(siteConfig,200,'PATCH',{},scopeA);
    // Browser proof, not just a header assertion. The sandbox must deny
    // access to control-plane origin storage even on the same URL hostname.
    const browser=await chromium.launch({headless:true});
    try{
      const page=await browser.newPage();
      const navigation=await page.goto(base+publicPath);
      assert.equal(navigation?.status(),200);
      const boundary=await page.evaluate(()=>{
        let localDenied=false,cookieDenied=false;
        try{void localStorage.length;}catch{localDenied=true;}
        try{void document.cookie;}catch{cookieDenied=true;}
        return {origin:self.origin,localDenied,cookieDenied};
      });
      assert.deepEqual(boundary,{origin:'null',localDenied:true,cookieDenied:true});
    }finally{await browser.close();}
    console.log('Hosting browser opaque-origin sandbox, preview no-store, scoped redirects and virtual-host isolation: PASS');
    // Exercise the real shared Redis limiter with unauthenticated attempts.
    // The certificate ask route must deny every attempt and eventually throttle.
    const ask='/internal/hosting/domain-authorized?domain=unverified-host.contract.invalid';
    let throttled=false;
    for(let attempt=0;attempt<121;attempt++){
      const denied=await response(ask);
      if(denied.status===429){
        const detail=await payload(denied);
        assert.equal(detail.error.code,'RATE_LIMIT_EXCEEDED');
        throttled=true;
        break;
      }
      assert.equal(denied.status,401,'Missing certificate authorization token must be denied');
      await denied.text();
    }
    assert.ok(throttled,'Certificate authorization attempts must be rate-limited');
    assert.equal((await response('/health/required')).status,200);
    console.log('Hosting TLS authorization Redis rate limit and fail-closed token check: PASS');
    const prunePath=`${deploymentBase}/${versionThree.id}`;
    await json(prunePath,400,'DELETE',{},scopeA);
    const foreignPrune=await response(prunePath,{method:'DELETE',headers:{...scopeB,'content-type':'application/json'},body:JSON.stringify({confirm:'PRUNE_DEPLOYMENT'})});
    assert.ok([403,404].includes(foreignPrune.status),'Foreign scope must not prune a release');
    await json(`${deploymentBase}/${hostingDeployment.id}`,409,'DELETE',{confirm:'PRUNE_DEPLOYMENT'},scopeA);
    const pruned=await json(prunePath,200,'DELETE',{confirm:'PRUNE_DEPLOYMENT'},scopeA);
    assert.equal(pruned.status,'pruned');
    assert.equal(pruned.fileCount,0);
    assert.equal(pruned.sizeBytes,0);
    assert.equal(pruned.removedObjects,seal.fileCount);
    assert.equal((await json(prunePath,200,'DELETE',{confirm:'PRUNE_DEPLOYMENT'},scopeA)).removedObjects,0);
    assert.equal((await response(previewPath)).status,404);
    await expect(issue,404,{method:'POST',headers:scopeA});
    const reactivation=await response(`${prunePath}/activate`,{method:'POST',headers:scopeA});
    assert.ok(reactivation.status>=400);
    await expect(`${thirdFiles}?path=index.html`,409,{method:'PUT',headers:binaryHeaders,body:'discarded'});
    assert.match(await expect(publicPath,200),/<title>Contract<\/title>/);
    const retainedGrant=await json(`${deploymentBase}/${versionTwo.id}/preview`,201,'POST',undefined,scopeA);
    const retainedPath=retainedGrant.path+'index.html';
    const retainedResponse=await response(retainedPath);
    assert.equal(retainedResponse.status,200);assert.match(await retainedResponse.text(),/Second version/);
    const pending=await Promise.all(Array.from({length:5},()=>json(`${deploymentBase}/start`,201,'POST',undefined,scopeA)));
    assert.deepEqual(pending.map(item=>item.version).sort((a,b)=>a-b),[4,5,6,7,8],'Pruned version numbers must not be reused');
    await json(`${deploymentBase}/start`,400,'POST',undefined,scopeA);
    for(const item of pending)await json(`${deploymentBase}/${item.id}`,200,'DELETE',{confirm:'PRUNE_DEPLOYMENT'},scopeA);
    const recoveredSlot=await json(`${deploymentBase}/start`,201,'POST',undefined,scopeA);
    assert.equal(recoveredSlot.version,9);
    await json(`${deploymentBase}/${recoveredSlot.id}`,200,'DELETE',{confirm:'PRUNE_DEPLOYMENT'},scopeA);
    console.log('Hosting scoped explicit prune, active release protection, monotonic versions and pending deployment quota: PASS');
    await writeRestartFixture(process.env.BRISABASE_STORAGE_RESTART_FIXTURE,{projectId:projectA.id,environmentId:environmentA.id,organizationId:organizationA.id,apiKey:keyA.fullSecretKey,table:replayTable,bucket:bucketName,uploadId:resumed.id,oldSession:oldSession.id,otherSession:otherSession.id,hostingSiteId:hostingSite.id,hostingSlug:hostingSite.slug,hostingActiveId:hostingDeployment.id,hostingRollbackId:versionTwo.id,hostingPrunedId:versionThree.id});
    console.log('SDK multipart fixture: 56 MiB committed before application restart.');
  }

  // Use a separate disposable credential so the storage restart fixture
  // and other tenant contracts retain their original credentials.
  const rtKey=await json(`/api/projects/${projectA.id}/api-keys`,201,'POST',{name:'Realtime revocation proof',type:'service',environment_id:environmentA.id},scopeA);
  // Creation returns {apiKey, fullSecretKey}; the public ID belongs to apiKey.
  const rtKeyId=rtKey.apiKey?.id;
  assert.ok(typeof rtKeyId==='string'&&rtKeyId.length>0,'API key creation must return apiKey.id.');
  assert.equal(rtKey.apiKey.project_id,projectA.id);
  assert.equal(rtKey.apiKey.environment_id,environmentA.id);
  assert.ok(typeof rtKey.fullSecretKey==='string'&&rtKey.fullSecretKey.length>0,'API key creation must return a usable secret.');
  const rt=new WebSocket(base.replace(/^http/,'ws')+'/realtime/v1/websocket');
  const wait=(predicate:(m:any)=>boolean)=>new Promise<any>((resolve,reject)=>{
    const timer=setTimeout(()=>{rt.off('message',on);reject(new Error('Realtime protocol timeout'));},10000);
    const on=(raw:any)=>{const m=JSON.parse(raw.toString());if(predicate(m)){clearTimeout(timer);rt.off('message',on);resolve(m);}};
    rt.on('message',on);
  });
  try{
    await new Promise<void>((resolve,reject)=>{rt.once('open',resolve);rt.once('error',reject);});
    const connected=wait(m=>m.type==='connected'&&m.payload?.connectionId);
    rt.send(JSON.stringify({type:'connect',apiKey:rtKey.fullSecretKey,projectId:projectA.id,environmentId:environmentA.id}));
    // A pipelined join must wait for the asynchronous credential check.
    const joined=wait(m=>m.type==='joined'&&m.channel==='phase-five');
    rt.send(JSON.stringify({type:'join',channel:'phase-five'}));
    await Promise.all([connected,joined]);
    // Real protocol matrix: scoped table, event and field filters, including protected fields.
    const filterTable = `realtime_filter_${run}`;
    const filterColumns = [...columns, {name:'private_token',type:'text',isPrimaryKey:false,isNullable:true}];
    for (const scope of [scopeA,scopeB]) {
      await json('/api/database/tables',201,'POST',{name:filterTable,columns:filterColumns},scope);
      await json('/api/security/policies',201,'POST',{name:'Realtime filter fixture '+run,resourceType:'table',resource:filterTable,operation:'*',condition:'true'},scope);
    }
    for (const filter of ['private_token=eq.hidden','__proto__=eq.x','constructor=eq.x',['tenant=eq.A'],{field:'tenant'},'tenant=eq.'+'x'.repeat(513)]) {
      const rejected = wait(m=>m.error?.code==='INVALID_FILTER');
      rt.send(JSON.stringify({type:'subscribe',channel:'invalid-filter',schema:'public',table:filterTable,event:'INSERT',filter}));
      await rejected;
    }
    const subscribeFilter=async(channel:string,event:string,filter:string)=>{
      const ready=wait(m=>m.type==='subscribed'&&m.channel===channel);
      rt.send(JSON.stringify({type:'subscribe',channel,schema:'public',table:filterTable,event,filter}));
      await ready;
    };
    await subscribeFilter('rt-filter-match','INSERT','tenant=eq.A');
    await subscribeFilter('rt-filter-miss','INSERT','tenant=eq.B');
    await subscribeFilter('rt-filter-op','DELETE','tenant=eq.A');
    const seen: any[]=[];
    const capture=(raw:WebSocket.RawData)=>{const m=JSON.parse(raw.toString());if(m.type==='event'&&m.table===filterTable)seen.push(m);};
    rt.on('message',capture);
    try {
      await json(`/api/database/tables/${filterTable}/rows`,201,'POST',{id:'foreign',tenant:'A',private_token:'hidden'},scopeB);
      await json(`/api/database/tables/${filterTable}/rows`,201,'POST',{id:'nonmatch',tenant:'C',private_token:'hidden'},scopeA);
      const matched=wait(m=>m.type==='event'&&m.channel==='rt-filter-match'&&m.payload?.new?.id==='match');
      await json(`/api/database/tables/${filterTable}/rows`,201,'POST',{id:'match',tenant:'A',private_token:'hidden'},scopeA);
      const event=await matched;
      assert.equal(event.payload.new.tenant,'A');
      assert.equal(Object.hasOwn(event.payload.new,'private_token'),false);
      assert.equal(event.payload.projectId,projectA.id);
      assert.equal(event.payload.environmentId,environmentA.id);
      await new Promise(resolve=>setTimeout(resolve,750));
      assert.deepEqual(seen.map(m=>[m.channel,m.payload?.new?.id]),[['rt-filter-match','match']]);
    } finally {rt.off('message',capture);}
    console.log('E02-RT-A real Realtime filters: matching INSERT only, foreign scope denied, protected and malformed filters rejected: PASS');
    const denied=wait(m=>m.error?.code==='AUTH_ALREADY_BOUND');
    rt.send(JSON.stringify({type:'connect',apiKey:keyB.fullSecretKey,projectId:projectB.id,environmentId:environmentB.id}));await denied;
    const closed=new Promise<number>((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Revoked socket remained open')),15000);rt.once('close',code=>{clearTimeout(timer);resolve(code);});});
    // A foreign organization must not be able to revoke this key.
    await json(`/api/api-keys/${encodeURIComponent(rtKeyId)}/revoke`,404,'POST',undefined,scopeB);
    await json(`/api/api-keys/${encodeURIComponent(rtKeyId)}/revoke`,200,'POST',undefined,scopeA);
    assert.equal(await closed,1008);
    console.log('Realtime production: serialized authentication, pipelined join, scope rebinding denied and live key revocation: PASS');
  }finally{rt.terminate();}

  const backups = await json('/api/backups', 200, 'GET', undefined, scopeA);
  assert.ok(Array.isArray(backups), 'Production encrypted backup listing must be available when BACKUP_ENABLED=true.');
  const functions = await json('/api/functions', 200, 'GET', undefined, scopeA);
  assert.ok(Array.isArray(functions), 'Production Functions management must be available when FUNCTIONS_ENABLED=true with an isolated executor.');
  const infrastructure = await json('/api/infrastructure/overview', 200, 'GET', undefined, scopeA);
  assert.equal(infrastructure.mode, 'production-runtime', 'Production infrastructure overview must expose the real production runtime.');
  assert.equal(infrastructure.health?.status, 'healthy', 'Production infrastructure overview must report healthy runtime dependencies.');
  await json('/api/ecosystem/overview', 503, 'GET', undefined, scopeA);

  for (const internalPath of ['/server.cjs', '/server.cjs.map', '/server/server.cjs', '/dist/server/server.cjs', '/server/db/admin-create.cjs', '/package.json', '/server.ts', '/.env']) await expect(internalPath, 404);
  console.log('Production contract passed: strict dependencies, bidirectional tenant isolation, scoped SQL Editor, schema isolation, feature gates and private server artifacts.');
}

runContract().catch((error) => { console.error('Production contract failed:', error); process.exit(1); });