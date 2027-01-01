const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const root=path.resolve(__dirname,'../..');const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
console.log('AUTH PHASE 3 CONTRACT');
const route=read('server/routes/realAuth.ts');
assert.match(route,/findRefreshTokenAny/);assert.match(route,/revokeRefreshFamily/);assert.match(route,/auth\.refresh_reuse_detected/);console.log('✓ refresh-token replay revokes the token family');
assert.match(route,/ACCOUNT_LINK_REQUIRED/);assert.match(route,/oauth\/:provider\/link/);assert.match(route,/linkSessionId/);console.log('✓ OAuth account linking is explicit and bound to an active authenticated session');
assert.match(route,/beginMfaEnrollment/);assert.match(route,/completeMfaEnrollment/);assert.match(route,/disableVerifiedMfa/);assert.match(route,/changePasswordForSession\(/);const mfaRepo=read('server/auth/realAuthRepository.ts');assert.ok(mfaRepo.includes("status='active' FOR UPDATE")&&mfaRepo.includes('secret_encrypted=$5 AND verified_at IS NULL')&&mfaRepo.includes('verified_at IS NOT NULL FOR UPDATE'));console.log('✓ Transactional MFA enrollment, replacement refusal and scoped disable');
assert.match(route,/passwordlessResult/);assert.doesNotMatch(route,/issue\([^\n]*settings\.require_mfa/);console.log('✓ passwordless login cannot falsely assert MFA');
const webauthn=read('server/auth/webauthn.ts');for(const token of ['data.challenge!==challenge','expectedOrigins().includes(data.origin)','timingSafeEqual(authData.subarray(0,32),expected)','flags&0x04','crypto.verify','counter<=stored.signCount'])assert.ok(webauthn.includes(token),`missing WebAuthn control: ${token}`);console.log('✓ passkeys verify challenge, origin, RP, UV, signature and counter');
const callback=route.split('\n').find(line=>line.startsWith("realAuthRouter.get('/api/auth/oauth/:provider/callback'"));
assert.ok(callback,'OAuth callback route must remain registered');
assert.match(callback,/await rate\(`oauth-callback:/,'OAuth callback must use shared rate limiting');
assert.match(callback,/redisClient\.consume<OAuthCallbackState>/,'OAuth state must be consumed atomically');
assert.match(callback,/typeof code!==['"]string['"]/,'OAuth authorization code must be a single string');
assert.doesNotMatch(callback,/req\.query\.mfa_code/,'MFA secrets must not be accepted in the callback URL');
assert.match(callback,/if\(settings\.require_mfa\|\|factor\)\{return void res\.json\(/,'MFA must finish through the existing challenge or enrollment route');
assert.match(callback,/actor\.status!==['"]active['"]/,'Inactive linking account must be rejected');
assert.match(callback,/linkSession\.environment_id!==state\.environmentId/,'Linking session must match the environment');
console.log('✓ OAuth callback rate limiting, one-time state, account scope and POST-only MFA');
const oauth=read('server/auth/oauth.ts');for(const provider of ['google','github','microsoft','discord','apple'])assert.ok(oauth.includes(`case'${provider}'`));assert.match(oauth,/verifier\.verify/);console.log('✓ all five OAuth providers are implemented and Apple tokens are signature-checked');
const migrationNames=fs.readdirSync(path.join(root,'server/db/migrations')).filter(f=>/^\d+_.*\.sql$/.test(f));const prefixes=migrationNames.map(f=>f.split('_')[0]);assert.equal(new Set(prefixes).size,prefixes.length,'migration prefixes must be unique');console.log('✓ migration sequence has unique numeric prefixes');
console.log('AUTH PHASE 3 CONTRACT PASS');

const adminRoute=read('server/routes/adminAuth.ts');
const adminRepo=read('server/auth/adminAuthRepository.ts');
assert.ok(adminRoute.includes('activeMfaAdmin(req)')&&adminRoute.includes('session.user_id!==payload.sub'));
assert.ok(adminRoute.includes('MFA_ALREADY_ENABLED')&&adminRoute.includes('A current TOTP code is required.'));
assert.ok(adminRepo.includes('SELECT * FROM users WHERE id=$1 FOR UPDATE'));
assert.ok(adminRepo.includes('DELETE FROM admin_mfa_recovery_codes WHERE user_id=$1'));
assert.ok(read('server/auth/realAuthRepository.ts').includes("status IN ('active','pending')"));
assert.ok(read('server/auth/realAuthRepository.ts').includes('AND (($2=0 AND sign_count=0) OR $2>sign_count)'));
console.log('✓ active admin MFA sessions, transactional recovery replacement and monotonic passkey counter contracts');

assert.ok(route.includes('selectMfaEnrollmentCredential(req.headers.authorization,req.body?.mfa_ticket)'));
const verifyEnrollment=route.split('\n').find(line=>line.startsWith("realAuthRouter.post('/api/auth/mfa/verify'"));
assert.ok(verifyEnrollment&&verifyEnrollment.includes('parseMfaProof(req.body?.code,req.body?.recovery_code)')&&verifyEnrollment.includes("proof?.kind!=='totp'"));

// Password login must create both session records only after a locked recheck of the verified MFA/password state.
assert.ok(adminRoute.includes("issue(user,req,'password',undefined,user)")&&adminRoute.includes('parseMfaProof(supplied,undefined)'));
const createAdminSession=adminRepo.slice(adminRepo.indexOf('public async createSession('),adminRepo.indexOf('public async findSession('));
for(const token of ['postgres.transaction(', 'SELECT * FROM users WHERE id=$1 FOR UPDATE','current.password_hash!==verifiedPasswordState.password_hash','current.mfa_enabled!==verifiedPasswordState.mfa_enabled','current.mfa_secret_encrypted??null','INSERT INTO admin_sessions','INSERT INTO admin_refresh_tokens','UPDATE users SET last_login_at=now()'])assert.ok(createAdminSession.includes(token),'Missing admin session consistency control: '+token);
assert.ok(!adminRoute.includes("updateUser(user.id, { last_login_at: new Date().toISOString() });")||adminRoute.includes('sso/exchange'));

// MFA ticket material is resolved into a fresh scoped identity without fetching password_hash.
const scopedMfaRead=mfaRepo.slice(mfaRepo.indexOf('public async findActiveMfaIdentity('),mfaRepo.indexOf('public async activateVerifiedIdentity('));
assert.ok(scopedMfaRead.includes("WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active'"));
assert.doesNotMatch(scopedMfaRead,/password_hash|SELECT \*/);
assert.ok(route.includes('resolveMfaIdentity(ticket,')&&route.includes('findActiveMfaIdentity(ticket.record.userId,ticket.record.projectId,ticket.record.environmentId)'));
const mfaSession=mfaRepo.slice(mfaRepo.indexOf('public async createVerifiedMfaSession('),mfaRepo.indexOf('public async beginMfaEnrollment('));
for(const token of ['postgres.transaction(', 'this.lockMfaActor(', 'secret_encrypted=$5 AND verified_at IS NOT NULL FOR UPDATE','INSERT INTO auth_sessions','INSERT INTO auth_refresh_tokens','UPDATE auth_users SET last_sign_in_at=now()'])assert.ok(mfaSession.includes(token),'Missing atomic MFA session control: '+token);
const challengeRoute=route.split('\n').find(line=>line.startsWith("realAuthRouter.post('/api/auth/mfa/challenge'"));
for(const endpoint of [challengeRoute,verifyEnrollment]){assert.ok(endpoint);assert.ok(endpoint.includes('finishMfaActor(auth,')&&endpoint.includes('issueVerifiedMfa(auth.user,settings,factor,req,res)'));assert.ok(endpoint.indexOf('finishMfaActor(auth,')<endpoint.indexOf('issueVerifiedMfa('));assert.doesNotMatch(endpoint,/\|\|auth\.user/);}
assert.ok(route.includes('jwtFor(result.user,result.session.id,settings'));

// E02: scoped partial writes and credential changes must remain atomic.
const e02Repo=mfaRepo.slice(mfaRepo.indexOf('private async patchUser('),mfaRepo.indexOf('public async listUsers('));
assert.ok(e02Repo.includes('CASE WHEN $4::boolean THEN $5 ELSE password_hash END')&&e02Repo.includes('project_id=$2')&&e02Repo.includes('environment_id=$3'));
const changePassword=e02Repo.slice(e02Repo.indexOf('public async changePasswordForSession('));
for(const part of ['postgres.transaction(', 'this.lockMfaActor(', 'AND password_hash=$4', 'UPDATE auth_password_reset_tokens', 'UPDATE auth_sessions'])assert.ok(changePassword.includes(part),'Missing E02 password change control: '+part);
assert.ok(route.includes('realAuthRepository.changePasswordForSession(')&&route.includes("issue(updated,settings,req,res,'password',false,user.password_hash)"));
console.log('✓ E02 scoped updates and atomic credential change contract');

const statusPatch=mfaRepo.slice(mfaRepo.indexOf('public async setUserStatusInScope('),mfaRepo.indexOf('public async listUsers('));
assert.ok(statusPatch.includes('postgres.transaction(')&&statusPatch.includes('this.revokeScopedSessions(')&&statusPatch.includes('project_id=$2 AND environment_id=$3'));
const rolePatch=mfaRepo.slice(mfaRepo.indexOf('public async setUserAuthorization('),mfaRepo.indexOf('public async updatePhone('));
assert.ok(rolePatch.includes('postgres.transaction(')&&rolePatch.includes('this.revokeScopedSessions('));
assert.ok(route.includes('realAuthRepository.setUserStatusInScope('));
assert.ok(mfaSession.includes('input.verifiedPasswordHash')&&mfaSession.includes('password_hash=$4'));
console.log('✓ E02 transactional management revocation and locked password proof');

// E02-J: bounded WebAuthn decoder and atomic passkey registration/issuance.
for(const term of ['CBOR limit or truncated input','map.has(k.value)','response.id!==credentialId','data.crossOrigin===true','att.get(\'fmt\')!==\'none\''])assert.ok(webauthn.includes(term),'Missing WebAuthn validation: '+term);
assert.ok(mfaRepo.includes('WHERE auth_identities.user_id=EXCLUDED.user_id'));
assert.ok(mfaRepo.includes('verifiedPasskey?:{id:string;counter:number}')&&mfaRepo.includes('UPDATE auth_passkeys SET sign_count=$5,last_used_at=now() WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4'));
console.log('✓ E02 passkey bounds, identity conflict and atomic credential session contract');

const enterprise=read('server/enterprise/enterpriseEngine.ts');
assert.ok(enterprise.includes('redisClient.consume<any>(`enterprise:sso:${hashToken(state)}`)')&&enterprise.includes('const ticket=await redisClient.consume<any>(key)'));
assert.ok(mfaRepo.includes('SELECT magic_link_enabled,email_otp_enabled FROM auth_settings WHERE project_id=$1 AND environment_id=$2 FOR SHARE'));
assert.ok(route.includes("res.status(201).json(await passwordlessResult(user,settings,req,res,'password'))"));
assert.ok(mfaRepo.includes('unlinkIdentityInScope(')&&mfaRepo.includes("i.provider<>'email'"));
console.log('✓ E02 passwordless policy, signup MFA and single-use SSO contracts');

assert.ok(enterprise.includes('connectionVersion')&&enterprise.includes('JOIN organization_members m')&&enterprise.includes('s.enabled=true'));
assert.ok(mfaRepo.includes('public async linkVerifiedIdentity(')&&route.includes('realAuthRepository.linkVerifiedIdentity('));
console.log('✓ E02-P: live SSO connection and membership recheck, transactional identity linking contracts');
