const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const tracked = execFileSync('git', ['ls-files', '-z'], {encoding:'utf8'}).split('\0').filter(Boolean);
const read = p => fs.readFileSync(p,'utf8');
function change(p, fn) { const old=read(p), next=fn(old); assert.notEqual(next,old,'No change: '+p); fs.writeFileSync(p,next); console.log('Changed '+p); }
function once(s, old, next) { assert.equal(s.split(old).length,2,'Expected unique source: '+old.slice(0,100)); return s.replace(old,()=>next); }
function all(s, old, next, count) { assert.equal(s.split(old).length-1,count,'Unexpected source count: '+old); return s.split(old).join(next); }

change('server/db/database.ts', s => {
  s=once(s,"export type ApiKeyIdentity = Omit<ApiKeyRow, 'key_hash'>;",`export interface ApiKeyIdentity {
  id: string;
  project_id: string;
  environment_id?: string;
  name: string;
  type: 'public' | 'secret' | 'service';
  key_prefix: string;
  last_used_at?: string;
  expires_at?: string;
  created_at: string;
  revoked_at?: string;
}`);
  s=once(s,"  private apiKeysMap = new Map<string, ApiKeyRow>();",`  // Independent stores: authorization records never contain a credential verifier.
  private readonly principalDirectory = new Map<string, ApiKeyIdentity>();
  private readonly credentialVerifiers = new Map<string, string>();

  private storeCredentialRecord(row: ApiKeyRow): void {
    if (typeof row.key_hash !== 'string' || !row.key_hash) throw new Error('Invalid credential verifier.');
    this.principalDirectory.set(row.id, keyIdentity(row));
    this.credentialVerifiers.set(row.id, row.key_hash);
  }

  private credentialRecord(id: string): ApiKeyRow | undefined {
    const principal = this.principalDirectory.get(id);
    if (!principal) return undefined;
    const verifier = this.credentialVerifiers.get(id);
    if (verifier === undefined) throw new Error('Missing credential verifier.');
    return { ...principal, key_hash: verifier };
  }

  // Only recovery and control-plane management need the persisted row shape.
  private credentialRecords(): ApiKeyRow[] {
    return Array.from(this.principalDirectory.keys(), id => this.credentialRecord(id)!);
  }`);
  s=all(s,'this.apiKeysMap.set(pubKey.id, pubKey);','this.storeCredentialRecord(pubKey);',2);
  s=all(s,'this.apiKeysMap.set(secKey.id, secKey);','this.storeCredentialRecord(secKey);',2);
  s=once(s,'apiKeys: Array.from(this.apiKeysMap.values()).filter','apiKeys: this.credentialRecords().filter');
  s=once(s,'for (const [id, key] of this.apiKeysMap) if (key.project_id === projectId && (!key.environment_id || key.environment_id === environmentId)) this.apiKeysMap.delete(id);','for (const [id, principal] of this.principalDirectory) if (principal.project_id === projectId && (!principal.environment_id || principal.environment_id === environmentId)) this.deleteApiKey(id);');
  s=once(s,'for (const key of state.apiKeys || []) this.apiKeysMap.set(key.id, JSON.parse(JSON.stringify(key)));','for (const key of state.apiKeys || []) this.storeCredentialRecord(JSON.parse(JSON.stringify(key)));');
  s=once(s,'return Array.from(this.apiKeysMap.values()).filter(k => k.project_id === pid);','return this.credentialRecords().filter(k => k.project_id === pid);');
  const start=s.indexOf('  public findApiKeyByRawKey('), end=s.indexOf('  public createApiKey(',start);
  assert.ok(start>=0 && end>start);
  s=s.slice(0,start)+`  public findApiKeyByRawKey(rawKey: string): ApiKeyIdentity | undefined {
    if (!validApiKeyInput(rawKey)) return undefined;
    const currentDigest = hashApiKey(rawKey);
    const active = (principal: ApiKeyIdentity) => !principal.revoked_at && (!principal.expires_at || Date.parse(principal.expires_at) > Date.now());
    const principals = Array.from(this.principalDirectory.values()).filter(active);
    const current = principals.find(principal => this.credentialVerifiers.get(principal.id) === currentDigest);
    if (current) return { ...current };
    const candidates = [...previousApiKeyDigests(rawKey), legacyApiKeyDigest(rawKey)];
    const previous = principals.find(principal => {
      const verifier = this.credentialVerifiers.get(principal.id);
      return verifier !== undefined && candidates.includes(verifier);
    });
    if (!previous) return undefined;
    this.credentialVerifiers.set(previous.id, currentDigest);
    return { ...previous };
  }

`+s.slice(end);
  s=once(s,'this.apiKeysMap.set(apiKey.id, apiKey);','this.storeCredentialRecord(apiKey);');
  s=once(s,'const key = this.apiKeysMap.get(id);','const key = this.credentialRecord(id);');
  s=once(s,'this.apiKeysMap.set(id, updated);','this.storeCredentialRecord(updated);');
  s=once(s,'return this.apiKeysMap.delete(id);','const deleted = this.principalDirectory.delete(id);\n    this.credentialVerifiers.delete(id);\n    return deleted;');
  assert.ok(!s.includes('apiKeysMap'),'Old mixed credential store remains');
  return s;
});
change('server/apiEngine/apiGateway.ts', s => s.replace(/\bapiKeyObj\b/g,'authenticatedPrincipal'));
change('server/routes/storage.ts', s => {
  const start=s.indexOf('    const apiKey = db.findApiKeyByRawKey(rawApiKey);');
  const end=s.indexOf("  } else if (authorization?.startsWith('Bearer ')) {",start);
  assert.ok(start>=0 && end>start);
  return s.slice(0,start)+s.slice(start,end).replace(/\bapiKey\b/g,'authenticatedPrincipal')+s.slice(end);
});
change('server/tests/security-boundaries.test.ts', s => {
  s=once(s,"  assert.equal(JSON.stringify(identity).includes(serviceKey.fullSecretKey), false, 'Authorization identity must never include the bearer credential');",`  assert.equal(JSON.stringify(identity).includes(serviceKey.fullSecretKey), false, 'Authorization identity must never include the bearer credential');
  // Returned authorization objects are independent snapshots, not mutable credential records.
  identity.project_id = targetProjectId;
  assert.equal(db.findApiKeyByRawKey(serviceKey.fullSecretKey)?.project_id, sourceProjectId);
  assert.equal(db.findApiKeyByRawKey('bb_srv_invalid_regression'), undefined);
  const disposable = db.createApiKey(sourceProjectId, { name: 'principal-lifecycle', type: 'service', environment_id: sourceEnvironment.id });
  const project = db.getProjectById(sourceProjectId);
  assert.ok(project);
  const snapshot = db.exportProjectBackupState(project.organization_id, sourceProjectId, sourceEnvironment.id);
  assert.ok(!JSON.stringify(snapshot).includes(disposable.fullSecretKey), 'Backup must never contain raw credentials');
  assert.ok(db.revokeApiKey(disposable.apiKey.id));
  assert.equal(db.findApiKeyByRawKey(disposable.fullSecretKey), undefined);
  db.restoreProjectBackupState(project.organization_id, sourceProjectId, sourceEnvironment.id, snapshot);
  assert.equal(db.findApiKeyByRawKey(disposable.fullSecretKey)?.id, disposable.apiKey.id, 'Existing backup format must restore the verifier and principal together');
  assert.equal(db.deleteApiKey(disposable.apiKey.id), true);
  assert.equal(db.findApiKeyByRawKey(disposable.fullSecretKey), undefined, 'Deletion must remove both records');`);
  return s;
});
// Exercise legacy migration using persisted fixture state instead of mutating a returned snapshot.
change('server/tests/phase1.test.ts', s => {
  return once(s,`  keyResult.apiKey.key_hash = legacyApiKeyDigest(keyResult.fullSecretKey);
  const authenticated = db.findApiKeyByRawKey(keyResult.fullSecretKey);
  assert(authenticated?.id === keyResult.apiKey.id, 'Chave antiga deve autenticar');
  assert(keyResult.apiKey.key_hash === hashApiKey(keyResult.fullSecretKey), 'Chave antiga deve migrar');`,`  const projectId = projResult.project.id;
  const environmentId = projResult.environments[0].id;
  const snapshot = db.exportProjectBackupState(org.id, projectId, environmentId);
  const rows = snapshot.apiKeys as import('../db/database').ApiKeyRow[];
  const persisted = rows.find(row => row.id === keyResult.apiKey.id);
  assert(!!persisted, 'Credencial criada deve estar presente no backup');
  const legacyDigest = legacyApiKeyDigest(keyResult.fullSecretKey);
  persisted!.key_hash = legacyDigest;
  db.restoreProjectBackupState(org.id, projectId, environmentId, snapshot);
  assert(db.getApiKeysByProject(projectId).find(row => row.id === keyResult.apiKey.id)?.key_hash === legacyDigest, 'Fixture deve armazenar realmente o digest legado antes da migracao');
  const authenticated = db.findApiKeyByRawKey(keyResult.fullSecretKey);
  assert(authenticated?.id === keyResult.apiKey.id, 'Chave antiga deve autenticar');
  assert(db.getApiKeysByProject(projectId).find(row => row.id === keyResult.apiKey.id)?.key_hash === hashApiKey(keyResult.fullSecretKey), 'Chave antiga deve migrar');
  assert(keyResult.apiKey.key_hash === digest, 'Snapshot original nao deve alterar o armazenamento interno');`);
});
// An internal API now resolves authenticated authorization metadata, not the supplied key.
// Migrate every tracked source reference and type/contract reference together.
let migrated=0;
for (const p of tracked) {
  if (p === 'scripts/phase05-principal-boundary-candidate.cjs' || !/\.(ts|tsx|js|jsx|cjs|mjs)$/.test(p)) continue;
  const old=read(p);
  const next=old.replace(/\bfindApiKeyByRawKey\b/g,'resolveProjectPrincipal').replace(/\bApiKeyIdentity\b/g,'ProjectPrincipal');
  if(old!==next){fs.writeFileSync(p,next);console.log('Principal contract migrated: '+p);migrated++;}
}
assert.ok(migrated>=6,'Expected all principal consumers to migrate');
console.log('Principal candidate prepared; external API key format, digest algorithms, Redis namespaces and backup wire format are unchanged.');
