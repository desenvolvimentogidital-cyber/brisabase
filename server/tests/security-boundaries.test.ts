import { hasMalformedCredentialHeaders, selectRequestCredential } from '../auth/credentialHeaders';
import { generateMfaRecoveryCodes, claimTotpLogin, parseMfaProof, selectMfaEnrollmentCredential } from '../auth/mfa';
import { verifyTotpCode, generateTotpSecret, generateTotpCode } from '../auth/mfa';
import { RealtimePermissionEngine } from '../realtime/authorization';
import { issueMfaTicket, readMfaTicket, consumeMfaTicket } from '../auth/mfaTicket';
import { assertAccessToken, signJwt, verifyJwt, type JwtPayload } from '../auth/jwt';
import { routeLimitOptions } from '../security/httpRateLimit';
import { trimHyphens, isSimpleEmail } from '../security/linearInput';
import { StoragePathUtils } from '../storage/pathUtils';
import assert from 'node:assert/strict';
import type { NextFunction, Response } from 'express';
import { controlPlaneAuthorizationMiddleware, roleAllows, type AuthenticatedRequest } from '../middleware/auth';
import { controlRepository } from '../db/controlRepository';
import { ApiGateway, type ApiGatewayRequest } from '../apiEngine/apiGateway';
import { db } from '../db/database';
import { classifyFunctionRoute } from '../functions/routePlane';
import { redisClient } from '../redis';
import { generateRandomToken, matchesOAuthState, hashToken, mfaAttemptKey, sealAdminRefreshCookie, openAdminRefreshCookie, encryptSecret } from '../auth/cryptoUtils';
import { storageGateway } from '../routes/realStorage';
import { resolveExecutorRpcCallback } from '../functions/rpcCallback';
import { copyRawUploadBody } from '../storage/rawUploadBody';
import { assertBackupArtifactScope } from '../backup/artifactScope';
import type { BackupArtifact, BackupPayload, BackupRecord } from '../backup/types';
import { PolicyCompiler } from '../security/policyCompiler';
import { summarizeSecurityInsights, INSIGHT_SAMPLE_LIMIT } from '../security/securityInsights';
import { SecurityEngine } from '../security/securityEngine';
import type { SecurityContext, SecurityPolicy } from '../security/types';

type Captured = { statusCode: number; body?: unknown; nextCalled: boolean };

async function invoke(request: Partial<AuthenticatedRequest>): Promise<Captured> {
  const captured: Captured = { statusCode: 200, nextCalled: false };
  const response = {
    status(code: number) { captured.statusCode = code; return this; },
    json(body: unknown) { captured.body = body; return this; },
  } as unknown as Response;
  const next = (() => { captured.nextCalled = true; }) as NextFunction;
  await controlPlaneAuthorizationMiddleware({ method: 'GET', path: '/', headers: {}, ...request } as AuthenticatedRequest, response, next);
  return captured;
}

async function invokeDataPlane(headers: Record<string, string>): Promise<Captured> {
  const captured: Captured = { statusCode: 200, nextCalled: false };
  const response = {
    setHeader() { return this; },
    status(code: number) { captured.statusCode = code; return this; },
    json(body: unknown) { captured.body = body; return this; },
  } as unknown as Response;
  const next = (() => { captured.nextCalled = true; }) as NextFunction;
  await ApiGateway.gatewayMiddleware({ headers, ip: '127.0.0.1' } as ApiGatewayRequest, response, next);
  return captured;
}


async function invokeStorage(headers: Record<string, string>): Promise<Captured> {
  const captured: Captured = { statusCode: 200, nextCalled: false };
  const response = {
    setHeader() { return this; },
    status(code: number) { captured.statusCode = code; return this; },
    json(body: unknown) { captured.body = body; return this; },
  } as unknown as Response;
  const next = (() => { captured.nextCalled = true; }) as NextFunction;
  await storageGateway({ headers, ip: '127.0.0.1', path: '/storage/v1/bucket' } as any, response, next);
  return captured;
}

async function main(): Promise<void> {
  const policyScope:SecurityContext={organizationId:'e02-test-org',projectId:'e02-test-project',environmentId:'e02-test-env',userId:'policy-owner',role:'owner'};
  const localPolicies=new SecurityEngine();
  const created=localPolicies.createPolicy(policyScope,{resourceType:'table',resource:'e02_table',operation:'SELECT',name:'E02 isolated policy',condition:'row.owner_id = auth.uid()'});
  const compile=(condition:string)=>PolicyCompiler.compile({...created,condition} as SecurityPolicy);
  assert.ok(compile("row.owner_id = auth.uid() and auth.role() = 'owner'").evaluate(policyScope,{owner_id:'policy-owner'}));
  assert.equal(compile("auth.claim('allowed') = true").evaluate({...policyScope,claims:Object.create({allowed:true})}),false,'inherited claims are not trusted');
  assert.equal(compile("row.allowed = true").evaluate(policyScope,Object.create({allowed:true})),false,'inherited row fields are not trusted');
  for(const condition of ['true and','or true','('.repeat(25)+'true'+')'.repeat(25),'('.repeat(3)+'true',"'unterminated",'x'.repeat(8193),Array(130).fill('true').join(' or ')]){
    assert.throws(()=>compile(condition),'must reject malformed/over-budget policy');
  }
  for(const patch of [{id:'forged'},{organizationId:'foreign'},{projectId:'foreign'},{environmentId:'foreign'},{createdBy:'forged'},{operation:'EXECUTE'},{enabled:'false'}]){
    assert.throws(()=>localPolicies.updatePolicy(policyScope,created.id,patch as any));
  }
  const edited=localPolicies.updatePolicy(policyScope,created.id,{name:'E02 revised',enabled:false});
  assert.equal(edited.id,created.id);assert.equal(edited.organizationId,created.organizationId);assert.equal(edited.projectId,created.projectId);assert.equal(edited.environmentId,created.environmentId);assert.equal(edited.enabled,false);
  assert.throws(()=>localPolicies.updatePolicy({...policyScope,environmentId:'foreign'},created.id,{enabled:true}));
  const glob=localPolicies.createPolicy(policyScope,{resourceType:'storage',resource:'e02-bucket/a*b*c',operation:'SELECT',name:'literal wildcard',condition:'true'});
  for(const [resource,expected] of [['e02-bucket/abc',true],['e02-bucket/aXXbYYc',true],['e02-bucket/aXXc',false],['e02-bucket/abcZZ',false]] as const){
    const decision=localPolicies.evaluate(policyScope,'storage',resource,'SELECT');
    assert.equal(decision.matchedPolicyIds.includes(glob.id),expected);
  }
  console.log('E02 policy boundaries: immutable identity, bounded syntax, own claims and literal wildcard: PASS');
  const quiet=summarizeSecurityInsights([{action:'auth.login_failed'},{action:'unknown'}]);
  assert.equal(quiet.signals.length,0);
  const busy=summarizeSecurityInsights([...Array.from({length:3},()=>({action:'auth.login_failed',secret:'never-return'})),...Array.from({length:20},()=>({action:'access.denied'}))]);
  assert.deepEqual(busy.counts,{failedLogins:3,accessDenied:20});
  assert.deepEqual(busy.signals.map(signal=>signal.code),['LOGIN_FAILURE_BURST','ACCESS_DENIAL_BURST']);
  assert.ok(!JSON.stringify(busy).includes('never-return'));
  const capped=summarizeSecurityInsights(Array.from({length:INSIGHT_SAMPLE_LIMIT+1},()=>({action:'access.denied'})));
  assert.equal(capped.sampledEvents,INSIGHT_SAMPLE_LIMIT);assert.equal(capped.truncated,true);
  const failure=(recent:boolean)=>({action:'auth.login_failed',recent});
  const spike=summarizeSecurityInsights([...Array.from({length:6},()=>failure(true)),...Array.from({length:5},()=>failure(false))]);
  assert.equal(spike.signals.find(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE')?.threshold,6);
  const steady=summarizeSecurityInsights([...Array.from({length:6},()=>failure(true)),...Array.from({length:30},()=>failure(false))]);
  assert.ok(!steady.signals.some(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE'),'steady historical volume is not a spike');
  const higher=summarizeSecurityInsights([...Array.from({length:15},()=>failure(true)),...Array.from({length:30},()=>failure(false))]);
  assert.equal(higher.signals.find(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE')?.threshold,15);
  const low=summarizeSecurityInsights(Array.from({length:5},()=>failure(true)));
  assert.ok(!low.signals.some(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE'));
  const incomplete=summarizeSecurityInsights([...Array.from({length:6},()=>failure(true)),{action:'auth.login_failed'}]);
  assert.ok(!incomplete.signals.some(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE'));
  const truncated=summarizeSecurityInsights(Array.from({length:INSIGHT_SAMPLE_LIMIT+1},()=>failure(true)));
  assert.ok(!truncated.signals.some(s=>s.code==='LOGIN_FAILURE_RATE_SPIKE'));
  assert.ok(!Object.hasOwn(spike,'recent'),'no event timing metadata is returned');
  console.log('E02 security insights: thresholds, bounded sample, privacy and quiet case: PASS');
  console.log('E02 adaptive advisory: recent spike, steady history, raised threshold, low counts and incomplete sample: PASS');
  // Cloud phase 07: raw upload type boundary and executor callback confinement.
  const raw = Buffer.from([0, 127, 255]);
  const copied = copyRawUploadBody(raw);
  assert.deepEqual(copied, raw);
  assert.notEqual(copied, raw);
  raw[0] = 42;
  assert.equal(copied?.[0], 0);
  assert.deepEqual(copyRawUploadBody(Buffer.alloc(0)), Buffer.alloc(0));
  for (const invalid of ['abc', [1, 2], { type: 'Buffer', data: [1, 2] }, new Uint8Array([1]), null, undefined]) {
    assert.equal(copyRawUploadBody(invalid), undefined);
  }
  const session = 'frpc_' + 'a'.repeat(32);
  const origin = 'https://api.example.test';
  const callback = origin + '/internal/functions/rpc/' + session;
  assert.equal(resolveExecutorRpcCallback(callback, origin).href, callback);
  const internal = 'http://brisabase:8080';
  assert.equal(resolveExecutorRpcCallback(internal + '/internal/functions/rpc/' + session, internal).origin, internal);
  for (const invalid of [
    'https://other.example.test/internal/functions/rpc/' + session,
    callback + '?q=1', callback + '#fragment', callback + '/extra',
    origin + '/internal/functions/rpc/invalid',
    origin + '/internal/functions/rpc/%2e%2e/' + session,
    origin + '/internal/functions/rpc/../rpc/' + session,
    'https://user@api.example.test/internal/functions/rpc/' + session,
    [callback], null,
  ]) {
    assert.throws(() => resolveExecutorRpcCallback(invalid, origin));
  }
  const scope = { organizationId: 'org-a', projectId: 'proj-a', environmentId: 'env-a' };
  const record = { ...scope, id: 'bak_' + 'a'.repeat(20), checksum: 'fixture', encryption: 'aes-256-gcm' } as BackupRecord;
  const artifact = { record: { ...record }, payloadChecksum: 'fixture' } as BackupArtifact;
  const payload = { scope: { ...scope }, schemaVersion: '2.0', manifest: { schemaVersion: '2.0', backupId: record.id, organization: scope.organizationId, project: scope.projectId, environment: scope.environmentId } } as BackupPayload;
  assert.doesNotThrow(() => assertBackupArtifactScope(record, artifact, payload, scope));
  assert.throws(() => assertBackupArtifactScope(record, artifact, payload, { ...scope, projectId: 'proj-b' }));
  assert.throws(() => assertBackupArtifactScope(record, { ...artifact, record: { ...record, id: 'bak_' + 'b'.repeat(20) } }, payload, scope));
  assert.throws(() => assertBackupArtifactScope(record, artifact, { ...payload, baseBackupId: 'bak_' + 'b'.repeat(20) }, scope));
  assert.throws(() => assertBackupArtifactScope(record, artifact, { ...payload, scope: { ...scope, environmentId: 'env-b' } }, scope));
  assert.throws(() => assertBackupArtifactScope(record, { ...artifact, payloadChecksum: 'different' }, payload, scope));
  const state = generateRandomToken(32);
  assert.equal(matchesOAuthState(state, state), true);
  const consumeFixture = 'oauth-consume-regression:' + generateRandomToken(16);
  await redisClient.set(consumeFixture, { marker: 'single-use' }, 60);
  const consumed = await Promise.all([redisClient.consume<{ marker: string }>(consumeFixture), redisClient.consume<{ marker: string }>(consumeFixture)]);
  assert.equal(consumed.filter(value => value?.marker === 'single-use').length, 1, 'OAuth state must be consumed exactly once');
  assert.equal(await redisClient.consume(consumeFixture), null, 'Consumed OAuth state must not be reusable');
  const replayScope='unit:'+generateRandomToken(16);
  const replaySecret=generateTotpSecret().secret,replayCode=generateTotpCode(replaySecret);
  const replay=await Promise.all([claimTotpLogin(replaySecret,replayCode,replayScope,(key,ttl)=>redisClient.claimOnce(key,ttl)),claimTotpLogin(replaySecret,replayCode,replayScope,(key,ttl)=>redisClient.claimOnce(key,ttl))]);
  assert.equal(replay.filter(Boolean).length,1,'One verified TOTP step can establish only one login.');
  assert.equal(await claimTotpLogin(replaySecret,'invalid',replayScope,(key,ttl)=>redisClient.claimOnce(key,ttl)),false);
  const mfaIdentity={userId:'mfa-user',projectId:'mfa-project',environmentId:'mfa-environment'};
  const ticket=await issueMfaTicket(mfaIdentity,'mfa_challenge');
  assert.match(ticket,/^[a-f0-9]{64}$/);
  assert.equal(await readMfaTicket(ticket,'mfa_enroll'),null);
  assert.equal(await readMfaTicket('not-a-ticket','mfa_challenge'),null);
  const actor=await readMfaTicket(ticket,'mfa_challenge');
  assert.ok(actor);
  assert.deepEqual(actor.record,{...mfaIdentity,use:'mfa_challenge'});
  const completed=await Promise.all([consumeMfaTicket(actor.key,mfaIdentity,'mfa_challenge'),consumeMfaTicket(actor.key,mfaIdentity,'mfa_challenge')]);
  assert.equal(completed.filter(Boolean).length,1,'Only one MFA completion may consume a ticket.');
  assert.equal(await readMfaTicket(ticket,'mfa_challenge'),null);
  const mismatch=await issueMfaTicket(mfaIdentity,'mfa_enroll');
  const enrollment=await readMfaTicket(mismatch,'mfa_enroll');
  assert.ok(enrollment);
  assert.equal(await consumeMfaTicket(enrollment.key,{...mfaIdentity,projectId:'other-project'},'mfa_enroll'),false);
  assert.equal(await readMfaTicket(mismatch,'mfa_enroll'),null);
  const different = (state[0] === 'a' ? 'b' : 'a') + state.slice(1);
  assert.equal(matchesOAuthState(state, different), false);
  for (const invalid of ['', state.slice(1), state + 'a', [state], { state }, null, undefined, 42, 'g'.repeat(64)]) {
    assert.equal(matchesOAuthState(invalid, state), false, 'Malformed OAuth state must be rejected');
    assert.equal(matchesOAuthState(state, invalid), false, 'Malformed OAuth cookie state must be rejected');
  }
  assert.equal(roleAllows('owner', 'admin'), true);
  assert.equal(roleAllows('admin', 'billing'), true);
  assert.equal(roleAllows('developer', 'write'), true);
  assert.equal(roleAllows('developer', 'admin'), false);
  assert.equal(roleAllows('viewer', 'write'), false);
  assert.equal(roleAllows('authenticated', 'read'), false);
  assert.equal(classifyFunctionRoute('/api/functions'), 'management');
  assert.equal(classifyFunctionRoute('/api/functions/fn_1?environment=env_1'), 'management');
  assert.equal(classifyFunctionRoute('/functions/v1/public-handler'), 'invocation');
  assert.equal(classifyFunctionRoute('/api/projects'), 'unknown');

  const apiKey = await invoke({ path: '/api/projects', authKind: 'api_key', user: { id: 'api_key:key_a', email: '', name: 'public', role: 'authenticated' } });
  assert.equal(apiKey.statusCode, 403, 'Data-plane API keys must be rejected by the control plane.');
  assert.equal(apiKey.nextCalled, false);

  const endUser = await invoke({ path: '/api/projects', authKind: 'end_user', user: { id: 'auth_user_a', email: 'a@example.test', name: 'A', role: 'authenticated' } });
  assert.equal(endUser.statusCode, 403, 'End-user JWTs must be rejected by the control plane.');
  assert.equal(endUser.nextCalled, false);

  const missingScope = await invoke({ path: '/api/database/overview', authKind: 'admin', user: { id: 'admin_a', email: 'admin@example.test', name: 'Admin', role: 'owner' } });
  assert.equal(missingScope.statusCode, 403, 'Project control-plane routes must require both project and environment scope.');
  assert.equal(missingScope.nextCalled, false);

  const originalGetProject = controlRepository.getProject;
  controlRepository.getProject = async () => ({ id: 'project_a', organization_id: 'organization_a' } as any);
  try {
    const conflictingScopes = await invoke({
      path: '/api/organizations/organization_b',
      headers: { 'x-organization-id': 'organization_a', 'x-project-id': 'project_a' },
      authKind: 'admin',
      user: { id: 'admin_a', email: 'admin@example.test', name: 'Admin', role: 'owner' },
    });
    assert.equal(conflictingScopes.statusCode, 403, 'A project header must never override a different organization in the route path.');
    assert.equal(conflictingScopes.nextCalled, false);
  } finally {
    controlRepository.getProject = originalGetProject;
  }

  const sourceProjectId = 'proj_ecommerce_1';
  const targetProjectId = 'proj_mobile_saas';
  const sourceEnvironment = db.getEnvironmentsByProject(sourceProjectId).find((environment) => environment.type === 'production');
  const targetEnvironment = db.getEnvironmentsByProject(targetProjectId).find((environment) => environment.type === 'production');
  assert.ok(sourceEnvironment && targetEnvironment, 'The isolated fixture must include production environments for both projects.');
  const serviceKey = db.createApiKey(sourceProjectId, { name: 'scope-regression', type: 'service', environment_id: sourceEnvironment.id });
  const identity = db.resolveProjectPrincipal(serviceKey.fullSecretKey);
  assert.ok(identity, 'Valid service credential must resolve its authorization identity');
  assert.equal(identity.project_id, sourceProjectId);
  assert.equal(identity.environment_id, sourceEnvironment.id);
  assert.equal(Object.hasOwn(identity, 'key_hash'), false, 'Authorization identity must never include the credential verifier');
  assert.equal(JSON.stringify(identity).includes(serviceKey.fullSecretKey), false, 'Authorization identity must never include the bearer credential');
  // Returned authorization objects are independent snapshots, not mutable credential records.
  identity.project_id = targetProjectId;
  assert.equal(db.resolveProjectPrincipal(serviceKey.fullSecretKey)?.project_id, sourceProjectId);
  assert.equal(db.resolveProjectPrincipal('bb_srv_invalid_regression'), undefined);
  const disposable = db.createApiKey(sourceProjectId, { name: 'principal-lifecycle', type: 'service', environment_id: sourceEnvironment.id });
  const project = db.getProjectById(sourceProjectId);
  assert.ok(project);
  const snapshot = db.exportProjectBackupState(project.organization_id, sourceProjectId, sourceEnvironment.id);
  assert.ok(!JSON.stringify(snapshot).includes(disposable.fullSecretKey), 'Backup must never contain raw credentials');
  assert.ok(db.revokeApiKey(disposable.apiKey.id));
  assert.equal(db.resolveProjectPrincipal(disposable.fullSecretKey), undefined);
  db.restoreProjectBackupState(project.organization_id, sourceProjectId, sourceEnvironment.id, snapshot);
  assert.equal(db.resolveProjectPrincipal(disposable.fullSecretKey)?.id, disposable.apiKey.id, 'Existing backup format must restore the verifier and principal together');
  assert.equal(db.deleteApiKey(disposable.apiKey.id), true);
  assert.equal(db.resolveProjectPrincipal(disposable.fullSecretKey), undefined, 'Deletion must remove both records');
  const apiKeyScopeMismatch = await invokeDataPlane({
    apikey: serviceKey.fullSecretKey,
    'x-project-id': targetProjectId,
    'x-environment-id': targetEnvironment.id,
  });
  assert.equal(apiKeyScopeMismatch.statusCode, 401, 'A data-plane API key must not be reusable with another project or environment header.');
  assert.equal(apiKeyScopeMismatch.nextCalled, false);

  const validScopeHeaders={'x-project-id':sourceProjectId,'x-environment-id':sourceEnvironment.id,'x-organization-id':project.organization_id};
  for(const invalid of [{apikey:'bb_srv_invalid_fixture'},{authorization:'Bearer invalid.jwt.signature'},{apikey:serviceKey.fullSecretKey,authorization:'Bearer invalid.jwt.signature'},{authorization:'Bearer bb_srv_invalid_fixture'}]){
    const denied=await invokeDataPlane({...validScopeHeaders,...invalid} as Record<string,string>);
    assert.equal(denied.statusCode,401,'Invalid explicit credentials must not become anonymous.');assert.equal(denied.nextCalled,false);
  }
  const orgMismatch=await invokeDataPlane({...validScopeHeaders,'x-organization-id':'other-organization'});
  assert.equal(orgMismatch.statusCode,401);assert.equal(orgMismatch.nextCalled,false);
  const originalIncrement = redisClient.increment;
  const observedRateKeys: string[] = [];
  (redisClient as any).increment = async (key: string) => { observedRateKeys.push(key); return 1; };
  try {
    await invokeDataPlane({ 'x-project-id': 'attacker_rotated_project_a', 'x-environment-id': 'attacker_env_a' });
    await invokeDataPlane({ 'x-project-id': 'attacker_rotated_project_b', 'x-environment-id': 'attacker_env_b' });
    const preAuthKeys = observedRateKeys.filter((key) => key.startsWith('rate:api:preauth:'));
    assert.equal(preAuthKeys.length, 2, 'Each request must hit the pre-authentication limiter.');
    assert.equal(preAuthKeys[0], preAuthKeys[1], 'Unvalidated x-project-id values must not change the pre-authentication rate-limit key.');
  } finally {
    (redisClient as any).increment = originalIncrement;
  }

  assert.equal((await invokeDataPlane({authorization:'Basic invalid'})).statusCode,401,'Malformed explicit credentials must not fall back to anonymous.');
  const storageRateKeys: string[] = [];
  (redisClient as any).increment = async (key: string) => { storageRateKeys.push(key); return 1; };
  try {
    await invokeStorage({ 'x-project-id': 'attacker_rotated_project_a', 'x-environment-id': 'attacker_env_a' });
    await invokeStorage({ 'x-project-id': 'attacker_rotated_project_b', 'x-environment-id': 'attacker_env_b' });
    const storagePreAuthKeys = storageRateKeys.filter((key) => key.startsWith('rate:storage:preauth:'));
    assert.equal(storagePreAuthKeys.length, 2, 'Each Storage request must hit the pre-authentication limiter.');
    assert.equal(storagePreAuthKeys[0], storagePreAuthKeys[1], 'Storage pre-authentication limiting must ignore unvalidated tenant headers.');
  } finally {
    (redisClient as any).increment = originalIncrement;
  }

  console.log('Security boundary tests passed: data-plane credentials cannot enter the control plane and scoped routes fail closed.');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

// Regression: pathological delimiters must be processed linearly and still
// obey the original normalization and traversal rules.
assert.equal(trimHyphens('-'.repeat(100000) + 'a-b' + '-'.repeat(100000)), 'a-b');
assert.equal(isSimpleEmail('a@example.test'), true);
assert.equal(isSimpleEmail('a@' + 'x.'.repeat(100000)), false);
assert.equal(isSimpleEmail('a@.example'), false);
assert.equal(StoragePathUtils.normalizePrefix('/'.repeat(100000) + 'folder/'), 'folder/');
assert.equal(StoragePathUtils.normalizePrefix('folder//'), null);

assert.equal(routeLimitOptions('fixture-route', 60).passOnStoreError, false);
assert.throws(() => routeLimitOptions('../untrusted', 60));
assert.throws(() => routeLimitOptions('fixture-route', 0));

const accessFixture = {session_id:'session-fixture'} as JwtPayload;
assert.doesNotThrow(() => assertAccessToken(accessFixture));
assert.doesNotThrow(() => assertAccessToken({...accessFixture,token_use:'access'}));
for (const token_use of ['mfa_challenge','mfa_enroll','control_plane','refresh','']) {
  assert.throws(() => assertAccessToken({...accessFixture,token_use}), /not an access credential/);
}
assert.throws(() => assertAccessToken({...accessFixture,session_id:'preauth'}), /not an access credential/);
assert.equal(roleAllows('__proto__','write'),false);
assert.equal(roleAllows('constructor','write'),false);

const signedAccess=signJwt({sub:'usr_fixture',project_id:'proj_fixture',environment_id:'env_fixture',session_id:'ses_fixture',role:'user',email:'fixture@example.test'});
assert.equal(verifyJwt(signedAccess).sub,'usr_fixture');
assert.throws(()=>verifyJwt(signedAccess+'='));
assert.throws(()=>verifyJwt('x'.repeat(65537)));
assert.throws(()=>verifyJwt(signJwt({sub:42,project_id:'proj_fixture',environment_id:'env_fixture',session_id:'ses_fixture',role:'user',email:'fixture@example.test'} as any)), /Claims JWT/);

const hostileRealtime=JSON.parse('{"safe":"value","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"nested":{"password":"hidden","visible":1},"items":[[{"token":"hidden","public":true}]]}');
const sanitizedRealtime=RealtimePermissionEngine.sanitizeRecord(hostileRealtime);
assert.deepEqual(JSON.parse(JSON.stringify(sanitizedRealtime)),{safe:'value',nested:{visible:1},items:[[{public:true}]]});
assert.equal(Object.getPrototypeOf(sanitizedRealtime),null);
assert.equal(({} as any).polluted,undefined);

const totpFixture=generateTotpSecret().secret;
assert.equal(verifyTotpCode(totpFixture,'éééééé'),false);
assert.equal(verifyTotpCode(totpFixture,'１２３４５６'),false);
assert.equal(verifyTotpCode(totpFixture,generateTotpCode(totpFixture)),true);

assert.equal(hasMalformedCredentialHeaders({}),false);
assert.equal(hasMalformedCredentialHeaders({authorization:'Bearer abc.def.xyz'}),false);
assert.equal(hasMalformedCredentialHeaders({apikey:'bb_pub_fixture',authorization:'Bearer abc.def.xyz'}),true);
assert.equal(hasMalformedCredentialHeaders({apikey:'bb_pub_fixture',authorization:'Bearer bb_pub_fixture'}),false);
for(const headers of [{authorization:''},{authorization:'Basic abc'},{authorization:'Bearer '},{authorization:'Bearer abc, def'},{apikey:[]},{apikey:''},{apikey:'bb_pub_one','x-apikey':'bb_pub_two'},{apikey:'x'.repeat(65537)}]) assert.equal(hasMalformedCredentialHeaders(headers),true);
const strongRecoveryCodes=generateMfaRecoveryCodes();
assert.equal(strongRecoveryCodes.rawCodes.length,10);
assert.equal(new Set(strongRecoveryCodes.rawCodes).size,10);
for(const code of strongRecoveryCodes.rawCodes)assert.match(code,/^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
assert.equal(strongRecoveryCodes.hashedCodes.length,10);

assert.deepEqual(parseMfaProof('123456',undefined),{kind:'totp',value:'123456'});
assert.deepEqual(parseMfaProof(undefined,'ABCD-1234'),{kind:'recovery',value:'ABCD-1234'});
assert.deepEqual(parseMfaProof('',strongRecoveryCodes.rawCodes[0]),{kind:'recovery',value:strongRecoveryCodes.rawCodes[0]});
for(const [code,recovery] of [[undefined,undefined],[123456,undefined],[['123456'],undefined],['123456','ABCD-1234'],[undefined,{}],[undefined,'x'.repeat(100000)]])assert.equal(parseMfaProof(code,recovery),null);

// Enrollment must select exactly one identity and reject malformed credentials.
assert.equal(selectMfaEnrollmentCredential('Bearer abc.def.xyz',undefined),'access');
assert.equal(selectMfaEnrollmentCredential(undefined,'fixture-ticket'),'ticket');
for(const [authorization,ticket] of [['Bearer abc.def.xyz','fixture-ticket'],['Bearer ','fixture-ticket'],['',undefined],['Basic fixture',undefined],[undefined,{}],[undefined,undefined]])assert.equal(selectMfaEnrollmentCredential(authorization,ticket),null);

assert.deepEqual(selectRequestCredential({}),{kind:'none'});
assert.deepEqual(selectRequestCredential({authorization:'Bearer abc.def.xyz'}),{kind:'bearer',bearerToken:'abc.def.xyz'});
for(const prefix of ['bb_pub_','bb_sec_','bb_srv_']){
  const value=prefix+'fixture';
  for(const headers of [{apikey:value},{'x-apikey':value},{authorization:'Bearer '+value},{apikey:value,authorization:'Bearer '+value}])assert.deepEqual(selectRequestCredential(headers),{kind:'api_key',apiKey:value});
}
for(const headers of [{authorization:''},{apikey:''},{apikey:'bb_pub_one','x-apikey':'bb_pub_two'},{apikey:'bb_pub_one',authorization:'Bearer abc.def.xyz'},{authorization:['Bearer a','Bearer b']}])assert.deepEqual(selectRequestCredential(headers),{kind:'invalid'});

// Cryptographic purpose and credential separation regressions.
const headerKey=selectRequestCredential({apikey:'bb_pub_fixture'});
const jwtCredential=selectRequestCredential({authorization:'Bearer abc.def.xyz'});
assert.equal(Object.hasOwn(headerKey,'bearerToken'),false);
assert.equal(Object.hasOwn(jwtCredential,'apiKey'),false);
assert.equal(hashToken('abc'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
const jwtParts=signedAccess.split('.');
const forgedPayload=Buffer.from(JSON.stringify({...verifyJwt(signedAccess),role:'owner'})).toString('base64url');
assert.throws(()=>verifyJwt([jwtParts[0],forgedPayload,jwtParts[2]].join('.')),/Assinatura JWT inválida/);
const alteredSignature=(jwtParts[2][0]==='A'?'B':'A')+jwtParts[2].slice(1);
assert.throws(()=>verifyJwt([jwtParts[0],jwtParts[1],alteredSignature].join('.')),/Assinatura JWT inválida/);

// MFA rate key is stable for an account/network, separate from proofs and other actions.
const rateKey=mfaAttemptKey('challenge','auth_fixture','127.0.0.1');
assert.equal(rateKey,mfaAttemptKey('challenge','auth_fixture','127.0.0.1'));
assert.notEqual(rateKey,mfaAttemptKey('challenge','auth_other','127.0.0.1'));
assert.notEqual(rateKey,mfaAttemptKey('enroll','auth_fixture','127.0.0.1'));
assert.notEqual(rateKey,mfaAttemptKey('challenge','auth_fixture','127.0.0.2'));
assert.ok(!rateKey.includes('127.0.0.1'));
assert.throws(()=>mfaAttemptKey('challenge','invalid:account','127.0.0.1'));
const cookieToken=generateRandomToken(32);
const encryptedCookie=sealAdminRefreshCookie(cookieToken);
assert.ok(!encryptedCookie.includes(cookieToken));
assert.notEqual(encryptedCookie,sealAdminRefreshCookie(cookieToken));
assert.equal(openAdminRefreshCookie(encryptedCookie),cookieToken);
assert.equal(openAdminRefreshCookie(cookieToken),cookieToken,'Legacy refresh cookies remain readable during migration.');
assert.equal(openAdminRefreshCookie(encryptedCookie.slice(0,-1)+(encryptedCookie.endsWith('0')?'1':'0')),null);
assert.equal(openAdminRefreshCookie('v1.'+encryptSecret(cookieToken)),null,'Different encrypted secret purposes must not be accepted.');
assert.equal(openAdminRefreshCookie('v1.invalid'),null);
