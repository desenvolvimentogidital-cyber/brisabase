/*
 * Real-stack password-recovery acceptance.
 *
 * The test uses the public BrisaBase Auth API plus Mailpit's HTTP API. It does
 * not read reset tokens from PostgreSQL, so the proof covers actual SMTP
 * delivery, token consumption, password replacement and session revocation.
 */
import assert from 'node:assert/strict';
import { createHash, createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const enabled = process.env.BRISABASE_REAL_E2E === 'true';
if (!enabled) {
  console.log('Password recovery real-stack test skipped. Set BRISABASE_REAL_E2E=true.');
  process.exit(0);
}

const apiUrl = (process.env.BRISABASE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const mailpitPort = process.env.BRISABASE_MAILPIT_PORT || '8025';
const mailpitUrl = (process.env.BRISABASE_MAILPIT_URL || `http://127.0.0.1:${mailpitPort}`).replace(/\/$/, '');
const projectId = process.env.BRISABASE_E2E_PROJECT_ID || 'proj_local_1';
const environmentId = process.env.BRISABASE_E2E_ENVIRONMENT_ID || 'env_proj_local_1_development';
const organizationId = process.env.BRISABASE_E2E_ORGANIZATION_ID || 'org_local_1';
const bootstrapToken = process.env.ADMIN_BOOTSTRAP_TOKEN || 'local-bootstrap-token-for-isolated-e2e-only-2026';
const adminEmail = 'owner@brisabase.local';
const adminPassword = 'SuperSecretSmokePassword123!';
const runId = `recovery_${Date.now().toString(36)}`;
const recoveryEmail = `${runId}@brisabase.local`;
const oldPassword = `Old-${runId}-Password!`;
const newPassword = `New-${runId}-Password!`;
const genericResetMessage = 'If the account exists, reset instructions were sent.';

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${apiUrl}${path}`, init);
}

async function payload(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

async function expectStatus(response: Response, expected: number, description: string): Promise<any> {
  const value = await payload(response);
  assert.equal(response.status, expected, `${description}: HTTP ${response.status} ${JSON.stringify(value)}`);
  return value;
}

async function adminLogin(): Promise<any> {
  const login = async () => request('/api/admin/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });

  let response = await login();
  if (response.status === 200) return payload(response);
  await payload(response);

  const bootstrap = await request('/api/admin/auth/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-bootstrap-token': bootstrapToken },
    body: JSON.stringify({ email: adminEmail, password: adminPassword, name: 'Password Recovery Owner' }),
  });
  if (![201, 409].includes(bootstrap.status)) {
    throw new Error(`Admin bootstrap failed: HTTP ${bootstrap.status} ${JSON.stringify(await payload(bootstrap))}`);
  }
  await payload(bootstrap);
  return expectStatus(await login(), 200, 'admin login');
}

async function waitForResetEmail(email: string): Promise<any> {
  const search = `to:"${email}"`;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(search)}&limit=20`);
    if (response.ok) {
      const result = await response.json() as { messages?: Array<{ ID?: string; Subject?: string }> };
      const summary = result.messages?.find((item) => item.ID && /redefini|reset/i.test(String(item.Subject || '')))
        || result.messages?.find((item) => item.ID);
      if (summary?.ID) {
        const detail = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(summary.ID)}`);
        if (detail.ok) return detail.json();
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Password reset email for ${email} was not captured by Mailpit.`);
}

function resetTokenFromMessage(message: any): string {
  assert.match(String(message.Subject || ''), /redefini|reset/i, 'reset email must have a password-reset subject');
  const addressed = Array.isArray(message.To)
    && message.To.some((entry: any) => String(entry?.Address || entry?.address || '').toLowerCase() === recoveryEmail.toLowerCase());
  assert.equal(addressed, true, 'reset email must be addressed to the recovery account');
  const content = `${String(message.Text || '')}\n${String(message.HTML || '')}`;
  const match = content.match(/[?&]token=([A-Za-z0-9_-]+)/);
  assert.ok(match?.[1], 'reset email must contain an opaque reset token');
  return match[1];
}

// Use distinct disposable recipient addresses and actual SMTP, never database
// token reads. Do not return or log mail contents on an assertion failure.
async function waitForAuthMail(email:string,subject:RegExp):Promise<string>{
  for(let i=0;i<50;i++){
    const response=await fetch(mailpitUrl+'/api/v1/search?query='+encodeURIComponent('to:"'+email+'"')+'&limit=20');
    if(response.ok){
      const result=await response.json() as {messages?:Array<{ID?:string;Subject?:string}>};
      const item=result.messages?.find(m=>m.ID&&subject.test(String(m.Subject||'')));
      if(item?.ID){
        const detail=await fetch(mailpitUrl+'/api/v1/message/'+encodeURIComponent(item.ID));
        if(detail.ok){
          const message=await detail.json() as any;
          if(Array.isArray(message.To)&&message.To.some((recipient:any)=>String(recipient.Address||recipient.address||'').toLowerCase()===email.toLowerCase())){
            return String(message.Text||message.HTML||'');
          }
        }
      }
    }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Expected disposable authentication email was not captured.');
}
function authMailToken(content:string):string{
  const match=content.match(/[?&]token=([A-Za-z0-9_-]+)/);
  if(!match?.[1])throw new Error('Expected opaque authentication token.');
  return match[1];
}

// Software authenticator fixture: actual P-256 signature and WebAuthn wire
// format, not a claim of physical Android or hardware attestation.
function cbor(v:unknown):Buffer{
  const header=(major:number,n:number):Buffer=>{if(n<24)return Buffer.from([major*32+n]);if(n<=255)return Buffer.from([major*32+24,n]);if(n<=65535){const b=Buffer.alloc(3);b[0]=major*32+25;b.writeUInt16BE(n,1);return b;}throw new Error('Fixture CBOR length');};
  if(typeof v==='number')return v>=0?header(0,v):header(1,-1-v);
  if(typeof v==='string'){const b=Buffer.from(v);return Buffer.concat([header(3,b.length),b]);}
  if(Buffer.isBuffer(v))return Buffer.concat([header(2,v.length),v]);
  if(v instanceof Map)return Buffer.concat([header(5,v.size),...Array.from(v.entries()).flatMap(([k,value])=>[cbor(k),cbor(value)])]);
  throw new Error('Unsupported fixture CBOR type');
}
function totp(secret:string):string{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let n=0,bits=0;const bytes:number[]=[];
  for(const c of secret){const i=alphabet.indexOf(c);if(i<0)throw new Error('Invalid fixture TOTP secret');n=(n<<5)|i;bits+=5;if(bits>=8){bytes.push((n>>>(bits-8))&255);bits-=8;}}
  const t=Buffer.alloc(8);t.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const mac=createHmac('sha1',Buffer.from(bytes)).update(t).digest(),offset=mac[mac.length-1]&15;
  return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}

async function main(): Promise<void> {
  const admin = await adminLogin();
  const controlHeaders: Record<string, string> = {
    authorization: `Bearer ${admin.access_token}`,
    'x-organization-id': organizationId,
    'x-project-id': projectId,
    'x-environment-id': environmentId,
    'content-type': 'application/json',
  };

  let recoveryUserId: string | undefined;
  try {
    // Create an already-verified isolated user through the management plane so
    // this acceptance does not depend on signup rate limits or verification mail.
    const created = await expectStatus(await request(`/api/projects/${projectId}/environments/${environmentId}/auth/users`, {
      method: 'POST',
      headers: controlHeaders,
      body: JSON.stringify({ email: recoveryEmail, password: oldPassword, role: 'user', provider: 'email' }),
    }), 201, 'create password-recovery account');
    recoveryUserId = created.id;
    assert.ok(recoveryUserId);

    // Two simultaneous uses of the same refresh token must not create two
    // successors. Reuse invalidates even the winning session.
    const concurrentLogin=await expectStatus(await request('/api/auth/login',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({email:recoveryEmail,password:oldPassword,project_id:projectId,environment_id:environmentId}),
    }),200,'login for concurrent refresh');
    const refreshRequest=(token:string)=>request('/api/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refresh_token:token})});
    const original=concurrentLogin.session.refresh_token as string;
    assert.ok(original);
    const concurrent=await Promise.all([refreshRequest(original),refreshRequest(original)]);
    assert.deepEqual(concurrent.map(r=>r.status).sort((a,b)=>a-b),[200,401]);
    const winner=await payload(concurrent.find(r=>r.status===200)!);
    await payload(concurrent.find(r=>r.status===401)!);
    assert.ok(winner.access_token&&winner.refresh_token);
    await expectStatus(await request('/api/auth/user',{headers:{authorization:`Bearer ${winner.access_token}`}}),401,'concurrent refresh reuse revokes winning session');
    await expectStatus(await refreshRequest(winner.refresh_token),401,'concurrent refresh reuse revokes successor');
    console.log('Concurrent refresh rotation: exactly one successor, replay revokes session and successor: PASS');

    const loginBefore = await expectStatus(await request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail, password: oldPassword, project_id: projectId, environment_id: environmentId }),
    }), 200, 'login before password reset');
    const oldAccessToken = loginBefore.session?.access_token as string;
    const oldRefreshToken = loginBefore.session?.refresh_token as string;
    assert.ok(oldAccessToken && oldRefreshToken, 'pre-reset login must issue access and refresh tokens');

    // A real email OTP is exhausted by five concurrent wrong attempts. A
    // correct code after the shared budget is spent must still be rejected.
    const otpScope={email:recoveryEmail,project_id:projectId,environment_id:environmentId};
    const otpRequest=(path:string,body:unknown)=>request('/api/auth/email-otp/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    await expectStatus(await otpRequest('request',otpScope),200,'request email OTP');
    let otp='';
    for(let i=0;i<50&&!otp;i++){
      const response=await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent('to:"'+recoveryEmail+'"')}&limit=20`);
      if(response.ok){
        const result=await response.json() as {messages?:Array<{ID?:string;Subject?:string}>};
        const item=result.messages?.find(m=>m.ID&&/Código de acesso/i.test(String(m.Subject||'')));
        if(item?.ID){
          const detail=await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(item.ID)}`);
          if(detail.ok){const message=await detail.json() as any;otp=String(message.Text||message.HTML||'').match(/\b[0-9]{6}\b/)?.[0]||'';}
        }
      }
      if(!otp)await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.match(otp,/^[0-9]{6}$/);
    const wrong=otp==='000000'?'111111':'000000';
    const rejected=await Promise.all(Array.from({length:5},()=>otpRequest('verify',{...otpScope,code:wrong})));
    for(const response of rejected)await expectStatus(response,400,'concurrent invalid OTP');
    await expectStatus(await otpRequest('verify',{...otpScope,code:otp}),400,'correct OTP denied after shared attempt budget');
    console.log('Real email OTP concurrent attempt budget and rejection after exhaustion: PASS');

    // Unknown and existing accounts intentionally return the exact same public
    // response, preventing account discovery through this endpoint.
    const unknown = await expectStatus(await request('/api/auth/password-reset/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `missing-${runId}@brisabase.local`, project_id: projectId, environment_id: environmentId }),
    }), 200, 'request reset for unknown account');
    assert.equal(unknown.message, genericResetMessage);

    const requested = await expectStatus(await request('/api/auth/password-reset/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail, project_id: projectId, environment_id: environmentId }),
    }), 200, 'request password reset');
    assert.equal(requested.message, genericResetMessage);

    const mail = await waitForResetEmail(recoveryEmail);
    const resetToken = resetTokenFromMessage(mail);

    // A validation error must not burn the one-time token. This catches a subtle
    // UX/security regression where the token was consumed before password policy
    // validation and forced the user to request a second email.
    const shortPassword = await expectStatus(await request('/api/auth/password-reset/confirm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: resetToken, new_password: 'short' }),
    }), 400, 'reject too-short reset password');
    assert.equal(shortPassword.error?.code, 'PASSWORD_TOO_SHORT');

    const resetRequest=()=>request('/api/auth/password-reset/confirm',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({token:resetToken,new_password:newPassword}),
    });
    const resets=await Promise.all([resetRequest(),resetRequest()]);
    assert.equal(resets.filter(r=>r.status===200).length,1,'exactly one concurrent reset must commit');
    assert.ok(resets.every(r=>[200,400,409].includes(r.status)));
    const reset=await payload(resets.find(r=>r.status===200)!);
    await payload(resets.find(r=>r.status!==200)!);
    assert.equal(reset.message,'Password reset completed.');
    console.log('Concurrent password reset: one commit, atomic password replacement and session revocation: PASS');

    const oldSession = await expectStatus(await request('/api/auth/user', {
      headers: { authorization: `Bearer ${oldAccessToken}` },
    }), 401, 'old access token after password reset');
    assert.ok(
      ['SESSION_REVOKED', 'INVALID_TOKEN', 'UNAUTHORIZED'].includes(String(oldSession.error?.code)),
      `old access token must be rejected after reset, received code ${String(oldSession.error?.code)}`,
    );

    const oldRefresh = await expectStatus(await request('/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: oldRefreshToken }),
    }), 401, 'old refresh token after password reset');
    assert.ok(['SESSION_EXPIRED', 'INVALID_REFRESH_TOKEN'].includes(String(oldRefresh.error?.code)));

    const oldLogin = await expectStatus(await request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail, password: oldPassword, project_id: projectId, environment_id: environmentId }),
    }), 401, 'old password after reset');
    assert.equal(oldLogin.error?.code, 'INVALID_CREDENTIALS');

    const newLogin = await expectStatus(await request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail, password: newPassword, project_id: projectId, environment_id: environmentId }),
    }), 200, 'new password after reset');
    assert.equal(newLogin.user?.email, recoveryEmail);

    const replay = await expectStatus(await request('/api/auth/password-reset/confirm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: resetToken, new_password: `Replay-${runId}-Password!` }),
    }), 400, 'reject reset-token replay');
    assert.equal(replay.error?.code, 'INVALID_OR_EXPIRED_TOKEN');

    // Use the isolated test project's real settings; restore the original
    // value even if the assertion fails. Never run this against production.
    const settingsPath=`/api/projects/${projectId}/environments/${environmentId}/auth/settings`;
    const settingsBefore=await expectStatus(await request(settingsPath,{headers:controlHeaders}),200,'read session limit');
    const originalLimit=settingsBefore.maximum_sessions;
    assert.ok(Number.isSafeInteger(originalLimit)&&originalLimit>=1&&originalLimit<=100);
    const patchLimit=(maximum_sessions:number)=>request(settingsPath,{method:'PATCH',headers:controlHeaders,body:JSON.stringify({maximum_sessions})});
    try {
      await expectStatus(await patchLimit(2),200,'set disposable session limit');
      const logins=await Promise.all(Array.from({length:6},()=>request('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:recoveryEmail,password:newPassword,project_id:projectId,environment_id:environmentId})})));
      const sessions=await Promise.all(logins.map(r=>expectStatus(r,200,'concurrent login under limit')));
      const checks=await Promise.all(sessions.map(s=>request('/api/auth/user',{headers:{authorization:`Bearer ${s.session.access_token}`}})));
      assert.equal(checks.filter(r=>r.status===200).length,2,'exactly two of six concurrently issued sessions remain active');
      assert.equal(checks.filter(r=>r.status===401).length,4,'four sessions must be revoked');
      for(const r of checks)await payload(r);
      console.log('Concurrent session limit: six logins, exactly two active and four revoked: PASS');
      const active=sessions.filter((_,index)=>checks[index].status===200);
      const initiator=active[0].session.access_token as string;
      const peer=active[1].session.access_token as string;
      const alternatives=[`Change-A-${runId}-Password!`,`Change-B-${runId}-Password!`];
      const changes=await Promise.all(alternatives.map(password=>request('/api/auth/password/change',{
        method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${initiator}`},
        body:JSON.stringify({current_password:newPassword,new_password:password}),
      })));
      assert.equal(changes.filter(r=>r.status===200).length,1,'one password update may commit');
      assert.ok(changes.every(r=>[200,401,409].includes(r.status)),'other update must be rejected');
      const winnerIndex=changes.findIndex(r=>r.status===200);
      for(const r of changes)await payload(r);
      await expectStatus(await request('/api/auth/user',{headers:{authorization:`Bearer ${initiator}`}}),200,'initiating session preserved');
      await expectStatus(await request('/api/auth/user',{headers:{authorization:`Bearer ${peer}`}}),401,'other session revoked');
      const loginWith=(password:string)=>request('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:recoveryEmail,password,project_id:projectId,environment_id:environmentId})});
      await expectStatus(await loginWith(newPassword),401,'previous password denied');
      await expectStatus(await loginWith(alternatives[1-winnerIndex]),401,'losing concurrent password denied');
      const winning=await expectStatus(await loginWith(alternatives[winnerIndex]),200,'winning password accepted');
      console.log('Concurrent password change: one commit, initiating session preserved, peer revoked, only winning password accepted: PASS');
      const accountPath=`/api/projects/${projectId}/environments/${environmentId}/auth/users/${recoveryUserId}`;
      const patchAccount=(suffix:string,value:unknown)=>request(accountPath+'/'+suffix,{method:'PATCH',headers:controlHeaders,body:JSON.stringify(value)});
      const readUser=(token:string)=>request('/api/auth/user',{headers:{authorization:`Bearer ${token}`}});
      await expectStatus(await patchAccount('authorization',{role:'user',claims:{e02_fixture:true}}),200,'change account claims');
      await expectStatus(await readUser(winning.session.access_token),401,'previous claims session revoked');
      const newClaims=await expectStatus(await loginWith(alternatives[winnerIndex]),200,'login with new claims');
      const currentUser=await expectStatus(await readUser(newClaims.session.access_token),200,'current scoped claims');
      assert.equal(currentUser.custom_claims?.e02_fixture,true);
      const checkClaims=(token:string)=>{
        const decoded=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
        assert.equal(decoded.sub,recoveryUserId);
        assert.equal(decoded.project_id,projectId);
        assert.equal(decoded.environment_id,environmentId);
        assert.equal(decoded.role,'user');
        assert.equal(decoded.e02_fixture,true);
      };
      checkClaims(newClaims.session.access_token);
      const refreshedClaims=await expectStatus(await refreshRequest(newClaims.session.refresh_token),200,'refresh current claims');
      checkClaims(refreshedClaims.access_token);
      await expectStatus(await readUser(refreshedClaims.access_token),200,'refreshed claims token accepted');
      await expectStatus(await patchAccount('status',{status:'disabled'}),200,'disable account');
      await expectStatus(await readUser(newClaims.session.access_token),401,'disabled account token denied');
      await expectStatus(await readUser(refreshedClaims.access_token),401,'disabled refreshed claims token denied');
      await expectStatus(await refreshRequest(refreshedClaims.refresh_token),401,'disabled account refresh denied');
      await expectStatus(await loginWith(alternatives[winnerIndex]),403,'disabled account login denied');
      await expectStatus(await patchAccount('status',{status:'active'}),200,'reactivate account');
      await expectStatus(await readUser(newClaims.session.access_token),401,'reactivation must not revive old session');
      await expectStatus(await loginWith(alternatives[winnerIndex]),200,'reactivated account can log in again');
      console.log('Administrative claims/status: stale sessions revoked, disabled login denied, reactivation does not revive session: PASS');
    } finally {
      await expectStatus(await patchLimit(originalLimit),200,'restore disposable session limit');
    }
    // Qualify additional local authentication paths in this same disposable
    // stack, after the original recovery/session tests have finished.
    const authPost=(path:string,value:unknown,access?:string)=>request('/api/auth/'+path,{method:'POST',headers:{'content-type':'application/json',...(access?{authorization:'Bearer '+access}:{})},body:JSON.stringify(value)});
    const scope={project_id:projectId,environment_id:environmentId};
    const patchSettings=(value:unknown)=>request(settingsPath,{method:'PATCH',headers:controlHeaders,body:JSON.stringify(value)});
    const accountBase='/api/projects/'+projectId+'/environments/'+environmentId+'/auth/users/';
    let anonymousId:string|undefined;
    try {
      await expectStatus(await patchSettings({anonymous_auth_enabled:false}),200,'disable anonymous fixture');
      await expectStatus(await authPost('anonymous',scope),403,'anonymous disabled');
      await expectStatus(await patchSettings({anonymous_auth_enabled:true,magic_link_enabled:true,email_otp_enabled:true}),200,'enable local disposable auth paths');
      const revokedAnon=await expectStatus(await authPost('anonymous',scope),201,'create anonymous revocation fixture');
      try{
        await expectStatus(await authPost('logout-all',{},revokedAnon.session.access_token),200,'revoke anonymous session');
        await expectStatus(await request('/api/auth/user',{headers:{authorization:'Bearer '+revokedAnon.session.access_token}}),401,'anonymous access revoked');
        await expectStatus(await authPost('refresh',{refresh_token:revokedAnon.session.refresh_token}),401,'anonymous refresh revoked');
      }finally{await expectStatus(await request(accountBase+revokedAnon.user.id,{method:'DELETE',headers:controlHeaders}),204,'remove anonymous revocation fixture');}
      const anon=await expectStatus(await authPost('anonymous',scope),201,'create anonymous fixture');
      anonymousId=anon.user.id;
      assert.ok(anonymousId&&anon.session.access_token);
      assert.equal(anon.user.is_anonymous,true);
      assert.equal(anon.user.email,'');
      const convertedEmail='converted-'+runId+'@brisabase.local';
      const convertedPassword='Converted-'+runId+'-Password!';
      await expectStatus(await authPost('anonymous/convert',{email:recoveryEmail,password:convertedPassword},anon.session.access_token),409,'cannot take existing identity');
      const converted=await expectStatus(await authPost('anonymous/convert',{email:convertedEmail,password:convertedPassword},anon.session.access_token),200,'convert anonymous fixture');
      assert.equal(converted.user.id,anonymousId);
      assert.equal(converted.user.is_anonymous,false);
      assert.equal(converted.user.email_verified,false);
      await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),403,'unverified account login denied');
      const verifyToken=authMailToken(await waitForAuthMail(convertedEmail,/Confirme seu e-mail/i));
      await expectStatus(await authPost('verify-email',{token:verifyToken}),200,'verify converted email from SMTP');
      await expectStatus(await authPost('verify-email',{token:verifyToken}),400,'verification replay denied');
      const verified=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),200,'verified account login');
      assert.equal(verified.user.id,anonymousId);
      console.log('E02 anonymous conversion and verification: disabled mode, conflict, same identity, SMTP verification, replay denial: PASS');

      // Only the fixed disposable qualification project may exercise a
      // second environment; release jobs remove the whole test stack.
      assert.equal(projectId,'proj_local_1');
      assert.equal(environmentId,'env_proj_local_1_development');
      assert.ok(['127.0.0.1','localhost'].includes(new URL(apiUrl).hostname),'local isolation fixture only');
      const envPath='/api/projects/'+projectId+'/environments';
      const environments=await expectStatus(await request(envPath,{headers:controlHeaders}),200,'list disposable environments');
      const foreign=environments.find((e:any)=>e.id!==environmentId&&e.type==='staging')??await expectStatus(await request(envPath,{
        method:'POST',headers:controlHeaders,body:JSON.stringify({name:'Auth isolation '+runId,type:'staging'}),
      }),201,'create disposable auth isolation environment');
      assert.ok(foreign?.id&&foreign.id!==environmentId);
      const foreignHeaders={...controlHeaders,'x-environment-id':foreign.id};
      const foreignSettingsPath='/api/projects/'+projectId+'/environments/'+foreign.id+'/auth/settings';
      const foreignBefore=await expectStatus(await request(foreignSettingsPath,{headers:foreignHeaders}),200,'read foreign auth settings');
      const foreignPatch=(value:unknown)=>request(foreignSettingsPath,{method:'PATCH',headers:foreignHeaders,body:JSON.stringify(value)});
      const foreignScope={project_id:projectId,environment_id:foreign.id};
      // Restore settings after each negative assertion, even on failure.
      const denyForeign=async(path:string,body:Record<string,unknown>,code:string)=>{
        try{
          await expectStatus(await foreignPatch({magic_link_enabled:true,email_otp_enabled:true}),200,'enable both methods in other environment');
          const denied=await expectStatus(await authPost(path,{...body,...foreignScope}),400,'valid credential cannot cross environment');
          assert.equal(denied.error?.code,code);
        }finally{
          await expectStatus(await foreignPatch({magic_link_enabled:foreignBefore.magic_link_enabled,email_otp_enabled:foreignBefore.email_otp_enabled}),200,'restore foreign auth settings');
        }
      };
      // New recipient for OTP success: no ambiguity with exhausted earlier code.
      const otpInput={...scope,email:convertedEmail};
      await expectStatus(await authPost('email-otp/request',otpInput),200,'request fresh OTP');
      const otpCode=(await waitForAuthMail(convertedEmail,/Código de acesso/i)).match(/\b[0-9]{6}\b/)?.[0];
      if(!otpCode)throw new Error('Expected six digit email OTP.');
      await denyForeign('email-otp/verify',{email:convertedEmail,code:otpCode},'INVALID_OTP');
      const otpSession=await expectStatus(await authPost('email-otp/verify',{...otpInput,code:otpCode}),200,'consume valid OTP after foreign denial');
      assert.equal(otpSession.user.id,anonymousId);
      assert.ok(otpSession.session.access_token);
      await expectStatus(await authPost('email-otp/verify',{...otpInput,code:otpCode}),400,'OTP replay denied');
      console.log('E02 email OTP: actual SMTP, valid code, scoped identity and replay denial: PASS');

      const magicScope={...scope,email:recoveryEmail};
      await expectStatus(await authPost('magic-link/request',{...magicScope,redirect_url:'https://untrusted.invalid/redirect'}),200,'request local magic link');
      const magicToken=authMailToken(await waitForAuthMail(recoveryEmail,/Seu link de acesso/i));
      await denyForeign('magic-link/verify',{email:recoveryEmail,token:magicToken},'INVALID_OR_EXPIRED_TOKEN');
      const magicSession=await expectStatus(await authPost('magic-link/verify',{...magicScope,token:magicToken}),200,'consume valid magic link after foreign denial');
      assert.equal(magicSession.user.id,recoveryUserId);
      assert.ok(magicSession.session.access_token);
      assert.equal(magicSession.redirect_url,undefined,'untrusted redirect must not be reflected');
      await expectStatus(await authPost('magic-link/verify',{...magicScope,token:magicToken}),400,'magic link replay denied');
      console.log('E02 magic link: actual SMTP, valid token, untrusted redirect denied and replay rejected: PASS');
      await expectStatus(await authPost('logout-all',{},magicSession.session.access_token),200,'logout all via magic link session');
      await expectStatus(await authPost('refresh',{refresh_token:magicSession.session.refresh_token}),401,'magic link refresh revoked');
      console.log('E02 passwordless cross-environment: valid credentials denied in second enabled environment, original credentials still usable: PASS');

      await expectStatus(await patchSettings({passkeys_enabled:true}),200,'enable disposable passkey fixture');
      const access=verified.session.access_token as string;
      const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
      const jwk=publicKey.export({format:'jwk'});
      const cred=randomBytes(32),credId=cred.toString('base64url');
      const origin=new URL(process.env.BRISABASE_PUBLIC_URL||process.env.APP_URL||apiUrl).origin;
      const client=(type:string,challenge:string,clientOrigin=origin)=>Buffer.from(JSON.stringify({type,challenge,origin:clientOrigin,crossOrigin:false}));
      const authPrefix=(rp:string,flags:number,count:number)=>{const tail=Buffer.alloc(5);tail[0]=flags;tail.writeUInt32BE(count,1);return Buffer.concat([createHash('sha256').update(rp).digest(),tail]);};
      const registration=(options:any,identity=credId,clientOrigin=origin)=>{
        const length=Buffer.alloc(2);length.writeUInt16BE(cred.length);
        const cose=new Map<number,unknown>([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x!,'base64url')],[-3,Buffer.from(jwk.y!,'base64url')]]);
        const data=Buffer.concat([authPrefix(options.public_key.rp.id,0x45,0),Buffer.alloc(16),length,cred,cbor(cose)]);
        const att=cbor(new Map<string,unknown>([['fmt','none'],['attStmt',new Map()],['authData',data]]));
        return {flow_id:options.flow_id,credential:{id:identity,rawId:identity,response:{clientDataJSON:client('webauthn.create',options.public_key.challenge,clientOrigin).toString('base64url'),attestationObject:att.toString('base64url'),transports:['internal']}}};
      };
      const registerOptions=()=>authPost('passkeys/register/options',{},access);
      const wrong=await expectStatus(await registerOptions(),200,'register options for mismatched credential');
      await expectStatus(await authPost('passkeys/register/verify',registration(wrong,randomBytes(32).toString('base64url'))),400,'mismatched attested ID denied');
      const opts=await expectStatus(await registerOptions(),200,'passkey register options');
      const registered=await expectStatus(await authPost('passkeys/register/verify',registration(opts)),201,'register P-256 fixture');
      await expectStatus(await authPost('passkeys/register/verify',registration(opts)),400,'registration challenge replay denied');
      const authOpts=()=>authPost('passkeys/authenticate/options',{...scope,email:convertedEmail});
      const assertion=(options:any,count:number,clientOrigin=origin)=>{
        const raw=client('webauthn.get',options.public_key.challenge,clientOrigin);
        const data=authPrefix(options.public_key.rpId,0x05,count);
        const signature=sign('sha256',Buffer.concat([data,createHash('sha256').update(raw).digest()]),privateKey);
        return {flow_id:options.flow_id,credential:{id:credId,response:{clientDataJSON:raw.toString('base64url'),authenticatorData:data.toString('base64url'),signature:signature.toString('base64url')}}};
      };
      const bad=await expectStatus(await authOpts(),200,'passkey wrong origin options');
      await expectStatus(await authPost('passkeys/authenticate/verify',assertion(bad,1,'https://untrusted.invalid')),401,'passkey origin denied');
      const disabledReg=await expectStatus(await registerOptions(),200,'registration before disabling passkeys');
      const disabledAuth=await expectStatus(await authOpts(),200,'authentication before disabling passkeys');
      await expectStatus(await patchSettings({passkeys_enabled:false}),200,'disable passkeys after challenges issued');
      try{
        await expectStatus(await authPost('passkeys/register/verify',registration(disabledReg)),403,'disabled registration denied');
        await expectStatus(await authPost('passkeys/authenticate/verify',assertion(disabledAuth,1)),403,'disabled authentication denied');
        await expectStatus(await authOpts(),403,'new disabled authentication options denied');
      }finally{await expectStatus(await patchSettings({passkeys_enabled:true}),200,'restore enabled passkeys');}
      const correct=await expectStatus(await authOpts(),200,'passkey valid options');
      const proof=assertion(correct,1);
      const concurrent=await Promise.all([authPost('passkeys/authenticate/verify',proof),authPost('passkeys/authenticate/verify',proof)]);
      assert.deepEqual(concurrent.map(r=>r.status).sort((a,b)=>a-b),[200,400],'one passkey challenge can issue only one session');
      const authenticated=await payload(concurrent.find(r=>r.status===200)!);
      await payload(concurrent.find(r=>r.status===400)!);
      assert.equal(authenticated.user.id,anonymousId);
      await expectStatus(await authPost('passkeys/authenticate/verify',proof),400,'passkey assertion replay denied');
      const stale=await expectStatus(await authOpts(),200,'passkey stale counter options');
      await expectStatus(await authPost('passkeys/authenticate/verify',assertion(stale,1)),401,'passkey stale counter denied');
      const passkeyAccess=authenticated.session.access_token as string;
      const revokedFlow=await expectStatus(await authPost('passkeys/register/options',{},passkeyAccess),200,'registration before logout');
      const mixedSessions=[verified.session,otpSession.session,authenticated.session];
      for(const session of mixedSessions)await expectStatus(await request('/api/auth/user',{headers:{authorization:'Bearer '+session.access_token}}),200,'password, OTP and passkey sessions simultaneously active');
      await expectStatus(await authPost('logout-all',{},passkeyAccess),200,'logout all scoped sessions');
      for(const session of mixedSessions){
        await expectStatus(await request('/api/auth/user',{headers:{authorization:'Bearer '+session.access_token}}),401,'logout all rejects every previous access token');
        await expectStatus(await authPost('refresh',{refresh_token:session.refresh_token}),401,'logout all rejects every previous refresh token');
      }
      console.log('E02 mixed session revocation: password, OTP and passkey access and refresh all denied after logout-all: PASS');
      await expectStatus(await authPost('passkeys/register/verify',registration(revokedFlow)),401,'revoked registration session denied');
      const finalOpts=await expectStatus(await authOpts(),200,'passkey new challenge after logout');
      const current=await expectStatus(await authPost('passkeys/authenticate/verify',assertion(finalOpts,2)),200,'passkey new session');
      const currentAccess=current.session.access_token as string;
      await expectStatus(await request('/api/auth/passkeys/'+registered.passkey.id,{method:'DELETE',headers:{authorization:'Bearer '+currentAccess}}),204,'delete own passkey');
      const deleted=await expectStatus(await authOpts(),200,'deleted credential challenge');
      await expectStatus(await authPost('passkeys/authenticate/verify',assertion(deleted,3)),401,'deleted credential denied');
      console.log('E02 passkeys: P-256 real API registration/signature, ID/origin/counter/replay, logout and deletion: PASS (software authenticator)');

      const enroll=await expectStatus(await authPost('mfa/enroll',{},currentAccess),200,'enroll scoped TOTP');
      const factor=await expectStatus(await authPost('mfa/verify',{code:totp(enroll.secret)},currentAccess),200,'verify scoped TOTP');
      assert.equal(factor.recovery_codes.length,10);
      const challenged=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),200,'password requests MFA ticket');
      assert.equal(challenged.mfa_required,true);assert.ok(challenged.mfa_ticket);assert.equal(challenged.session,undefined);
      const mfaProof={mfa_ticket:challenged.mfa_ticket,recovery_code:factor.recovery_codes[0]};
      const mfaSession=await expectStatus(await authPost('mfa/challenge',mfaProof),200,'consume MFA recovery proof and ticket');
      assert.equal(mfaSession.user.id,anonymousId);
      await expectStatus(await authPost('mfa/challenge',mfaProof),401,'MFA ticket replay denied');
      const nextChallenge=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),200,'new MFA ticket');
      await expectStatus(await authPost('mfa/challenge',{mfa_ticket:nextChallenge.mfa_ticket,recovery_code:factor.recovery_codes[0]}),401,'MFA recovery code reuse denied');
      await expectStatus(await authPost('logout-all',{},mfaSession.session.access_token),200,'revoke MFA sessions');
      await expectStatus(await request('/api/auth/user',{headers:{authorization:'Bearer '+mfaSession.session.access_token}}),401,'MFA access revoked');
      await expectStatus(await authPost('refresh',{refresh_token:mfaSession.session.refresh_token}),401,'MFA refresh revoked');
      const freshChallenge=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),200,'fresh MFA challenge after revocation');
      const freshMfa=await expectStatus(await authPost('mfa/challenge',{mfa_ticket:freshChallenge.mfa_ticket,recovery_code:factor.recovery_codes[2]}),200,'fresh MFA session');
      await expectStatus(await authPost('mfa/disable',{recovery_code:factor.recovery_codes[1]},freshMfa.session.access_token),200,'disable MFA with unused recovery proof');
      const afterMfa=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),200,'password login after MFA disable');
      assert.ok(afterMfa.session.access_token);
      console.log('E02 data-plane MFA: enrollment, password challenge, recovery and ticket replay denial, disable: PASS');

      // Check current policy and real expiry using the minimum supported TTL.
      // Unique addresses ensure Mailpit never returns an older token.
      let signupId:string|undefined;
      const signupEmail='signup-'+runId+'@brisabase.local';
      const signupPassword='Signup-'+runId+'-Password!';
      const signupBody={...scope,email:signupEmail,password:signupPassword};
      for(const invalid of [{email:'not-an-email'},{email:{address:signupEmail}},{password:123456789012},{password:'A'.repeat(129)}]){
        const rejected=await expectStatus(await authPost('signup',{...signupBody,...invalid}),400,'invalid signup input rejected');
        assert.equal(rejected.error?.code,'INVALID_INPUT');
      }
      try {
        await expectStatus(await patchSettings({allow_signups:true,require_email_verification:false,require_mfa:true}),200,'require MFA for new verified signup fixture');
        const registrations=await Promise.all([authPost('signup',signupBody),authPost('signup',signupBody)]);
        assert.deepEqual(registrations.map(r=>r.status).sort((a,b)=>a-b),[201,409],'duplicate signup must produce one account');
        const created=await payload(registrations.find(r=>r.status===201)!);
        await payload(registrations.find(r=>r.status===409)!);
        signupId=created.user.id;
        assert.equal(created.mfa_enrollment_required,true);assert.ok(created.mfa_ticket);
        assert.equal(created.session,undefined,'signup must not bypass required MFA');
        const viaTicket=await expectStatus(await authPost('mfa/enroll',{mfa_ticket:created.mfa_ticket}),200,'signup MFA ticket enrollment');
        const viaProof=await expectStatus(await authPost('mfa/verify',{mfa_ticket:created.mfa_ticket,code:totp(viaTicket.secret)}),200,'signup MFA proof issues session');
        assert.equal(viaProof.user.id,signupId);assert.ok(viaProof.session.access_token);
        await expectStatus(await authPost('mfa/verify',{mfa_ticket:created.mfa_ticket,code:totp(viaTicket.secret)}),401,'consumed enrollment ticket denied');
        console.log('E02 signup concurrency and required MFA: one account, no premature session, ticket enrollment and replay denial: PASS');

        await expectStatus(await patchSettings({require_mfa:false,otp_lifetime_seconds:60,magic_link_enabled:true,email_otp_enabled:true}),200,'configure minimum expiry for disposable fixture');
        const expiryScope={...scope,email:signupEmail};
        await expectStatus(await authPost('magic-link/request',expiryScope),200,'issue expiring magic link');
        const expiringMagic=authMailToken(await waitForAuthMail(signupEmail,/Seu link de acesso/i));
        await expectStatus(await authPost('email-otp/request',expiryScope),200,'issue expiring OTP');
        const expiringOtp=(await waitForAuthMail(signupEmail,/Código de acesso/i)).match(/\b[0-9]{6}\b/)?.[0];
        if(!expiringOtp)throw new Error('Expected expiring OTP.');
        const issuedAt=Date.now();
        await expectStatus(await patchSettings({magic_link_enabled:false,email_otp_enabled:false}),200,'disable issued authentication methods');
        await expectStatus(await authPost('magic-link/verify',{...expiryScope,token:expiringMagic}),403,'disabled magic link denied');
        await expectStatus(await authPost('email-otp/verify',{...expiryScope,code:expiringOtp}),403,'disabled OTP denied');
        await expectStatus(await patchSettings({magic_link_enabled:true,email_otp_enabled:true}),200,'restore enabled fixture methods');
        await expectStatus(await authPost('magic-link/verify',{...scope,email:'missing-'+signupEmail,token:expiringMagic}),400,'magic link wrong email denied');
        await expectStatus(await authPost('email-otp/verify',{...scope,email:'missing-'+signupEmail,code:expiringOtp}),400,'OTP wrong email denied');
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,issuedAt+61500-Date.now())));
        await expectStatus(await authPost('magic-link/verify',{...expiryScope,token:expiringMagic}),400,'expired magic link denied');
        await expectStatus(await authPost('email-otp/verify',{...expiryScope,code:expiringOtp}),400,'expired OTP denied');
        console.log('E02 passwordless policy and expiry: actual SMTP, disabled methods, wrong recipient and expired credentials denied: PASS');

        const userView=await expectStatus(await request('/api/auth/user',{headers:{authorization:'Bearer '+afterMfa.session.access_token}}),200,'read scoped identity for unlink proof');
        const primary=userView.identities.find((identity:any)=>identity.provider==='email');
        assert.ok(primary?.id);
        await expectStatus(await request('/api/auth/identities/'+primary.id,{method:'DELETE',headers:{authorization:'Bearer '+afterMfa.session.access_token}}),400,'primary email unlink denied');
        await expectStatus(await request('/api/auth/identities/'+primary.id,{method:'DELETE',headers:{authorization:'Bearer '+viaProof.session.access_token}}),404,'foreign identity unlink denied');
        console.log('E02 identity ownership: primary and foreign unlink denied: PASS');
        // The independent jobs have their own fresh IP signup budget. The
        // historical stack has already consumed its five public attempts.
        // Never bypass or reset the public limiter to exercise this matrix.
        if(process.env.BRISABASE_E02_SIGNUP_MATRIX==='true'){
          assert.equal(process.env.BRISABASE_EXTERNAL_PROVIDER_PROFILE,'independent');
          const verifiedEmail='verified-'+runId+'@brisabase.local';
          const matrixBody={...scope,email:verifiedEmail,password:signupPassword};
          let verifiedId:string|undefined;
          const providerPath='/api/projects/'+projectId+'/environments/'+environmentId+'/auth/providers/email';
          const patchProvider=(enabled:boolean)=>request(providerPath,{method:'PATCH',headers:controlHeaders,body:JSON.stringify({enabled})});
          try{
            await expectStatus(await patchProvider(false),200,'disable email provider');
            try{
              const disabled=await expectStatus(await authPost('login',{...scope,email:convertedEmail,password:convertedPassword}),403,'disabled email login denied');
              assert.equal(disabled.error?.code,'EMAIL_PROVIDER_DISABLED');
            }finally{await expectStatus(await patchProvider(true),200,'restore email provider');}
            await expectStatus(await patchSettings({allow_signups:false,require_mfa:false}),200,'disable public signup');
            const blocked=await expectStatus(await authPost('signup',matrixBody),403,'disabled signup denied');
            assert.equal(blocked.error?.code,'SIGNUPS_DISABLED');
            await expectStatus(await patchSettings({allow_signups:true,require_email_verification:true,minimum_password_length:12}),200,'require email verification');
            const weak=await expectStatus(await authPost('signup',{...matrixBody,password:'short'}),400,'weak signup password denied');
            assert.equal(weak.error?.code,'WEAK_PASSWORD');
            const listPath=accountBase.slice(0,-1)+'?search='+encodeURIComponent(verifiedEmail);
            const before=await expectStatus(await request(listPath,{headers:controlHeaders}),200,'no account created by failed signup');
            assert.ok(!before.some((u:any)=>u.email===verifiedEmail));
            const registered=await expectStatus(await authPost('signup',matrixBody),201,'public signup requires verified email');
            verifiedId=registered.user.id;
            assert.equal(registered.user.email_verified,false);
            assert.equal(registered.session,undefined);
            await expectStatus(await authPost('login',matrixBody),403,'pending email cannot log in');
            const token=authMailToken(await waitForAuthMail(verifiedEmail,/Confirme seu e-mail/i));
            await expectStatus(await authPost('verify-email',{token}),200,'verify signup email through actual SMTP');
            await expectStatus(await authPost('verify-email',{token}),400,'signup verification replay denied');
            const signedIn=await expectStatus(await authPost('login',{...matrixBody,email:verifiedEmail.toUpperCase()}),200,'verified normalized email login');
            assert.equal(signedIn.user.id,verifiedId);
            assert.equal(signedIn.user.email_verified,true);
            await expectStatus(await authPost('logout-all',{},signedIn.session.access_token),200,'revoke verified signup session');
            await expectStatus(await authPost('refresh',{refresh_token:signedIn.session.refresh_token}),401,'verified signup refresh revoked');
            console.log('E02 signup policy matrix: provider disabled, signups disabled, weak password, SMTP verification, normalized login and revocation: PASS');
          }finally{
            try{if(verifiedId)await expectStatus(await request(accountBase+verifiedId,{method:'DELETE',headers:controlHeaders}),204,'remove verified signup fixture');}
            finally{await expectStatus(await patchSettings({minimum_password_length:settingsBefore.minimum_password_length}),200,'restore minimum password length');}
          }
        }
      }finally{
        try{if(signupId)await expectStatus(await request(accountBase+signupId,{method:'DELETE',headers:controlHeaders}),204,'remove signup fixture');}
        finally{await expectStatus(await patchSettings({allow_signups:settingsBefore.allow_signups,require_email_verification:settingsBefore.require_email_verification,require_mfa:settingsBefore.require_mfa,otp_lifetime_seconds:settingsBefore.otp_lifetime_seconds}),200,'restore signup and expiry settings');}
      }
    } finally {
      try {
        if(anonymousId)await expectStatus(await request(accountBase+anonymousId,{method:'DELETE',headers:controlHeaders}),204,'remove disposable anonymous fixture');
      } finally {
        await expectStatus(await patchSettings({anonymous_auth_enabled:settingsBefore.anonymous_auth_enabled,magic_link_enabled:settingsBefore.magic_link_enabled,email_otp_enabled:settingsBefore.email_otp_enabled,passkeys_enabled:settingsBefore.passkeys_enabled}),200,'restore auth fixture settings');
      }
    }
    console.log('✅ Password recovery E2E passed: SMTP delivery, privacy response, password policy, one-time token, session revocation, and new-password login.');
  } finally {
    if (recoveryUserId) {
      try {
        await request(`/api/projects/${projectId}/environments/${environmentId}/auth/users/${recoveryUserId}`, {
          method: 'DELETE', headers: controlHeaders,
        });
      } catch { /* best-effort E2E cleanup */ }
    }
  }
}

main().catch((error) => {
  console.error('Password recovery real-stack E2E failed:', error);
  process.exitCode = 1;
});
