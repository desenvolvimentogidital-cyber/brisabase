import crypto from 'node:crypto';
import { postgres } from '../db/postgres';
import type { PoolClient } from 'pg';
import { normalizeEmail } from './cryptoUtils';
import { config } from '../config';

export type RealAuthUser = {
  id: string; project_id: string; environment_id: string; email: string; email_verified: boolean; display_name: string; avatar_url?: string; phone?: string; phone_verified?: boolean;
  password_hash?: string; role: string; status: 'active' | 'disabled' | 'banned' | 'pending'; provider: string; is_anonymous?: boolean;
  user_metadata: Record<string, unknown>; app_metadata: Record<string, unknown>; custom_claims?: Record<string, unknown>; created_at: string; updated_at: string; last_sign_in_at?: string;
};
export type RealAuthSession = { id: string; user_id: string; project_id: string; environment_id: string; expires_at: string; revoked_at?: string; created_at: string; last_seen_at: string; auth_method?: string; mfa_verified_at?: string; ip_address?: string; user_agent?: string; device_name?: string };
export type RealAuthIdentity = { id:string; user_id:string; project_id:string; environment_id:string; provider:string; provider_user_id:string; provider_email?:string; metadata:Record<string,unknown>; created_at:string; updated_at:string };
export type AuthPasskey = { id:string; user_id:string; project_id:string; environment_id:string; credential_id:string; public_key_jwk:Record<string,unknown>; sign_count:number; transports:string[]; device_name?:string; created_at:string; last_used_at?:string };
export type AuthCustomRole = { id:string; project_id:string; environment_id:string; name:string; description:string; claims:Record<string,unknown>; created_at:string; updated_at:string };
export type RealAuthSettings = { project_id: string; environment_id: string; require_email_verification: boolean; allow_signups: boolean; minimum_password_length: number; require_mfa: boolean; maximum_sessions: number; session_lifetime_seconds: number; jwt_access_lifetime_seconds: number; refresh_token_lifetime_seconds: number; magic_link_enabled:boolean; email_otp_enabled:boolean; phone_otp_enabled:boolean; anonymous_auth_enabled:boolean; passkeys_enabled:boolean; password_require_uppercase:boolean; password_require_lowercase:boolean; password_require_number:boolean; password_require_symbol:boolean; otp_lifetime_seconds:number; login_attempt_limit:number; login_lockout_seconds:number; allowed_redirect_origins:string[] };
export type RealAuthProviderConfig = { project_id: string; environment_id: string; provider: string; name: string; enabled: boolean; client_id?: string; client_secret_encrypted?: string; redirect_url: string; created_at: string; updated_at: string };

const id = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
const defaults = (projectId: string, environmentId: string): RealAuthSettings => ({ project_id: projectId, environment_id: environmentId, require_email_verification: true, allow_signups: true, minimum_password_length: 8, require_mfa: false, maximum_sessions: 10, session_lifetime_seconds: 60 * 60 * 24 * 30, jwt_access_lifetime_seconds: config.auth.jwtAccessTokenTtlSeconds, refresh_token_lifetime_seconds: config.auth.jwtRefreshTokenTtlSeconds, magic_link_enabled:true, email_otp_enabled:true, phone_otp_enabled:false, anonymous_auth_enabled:false, passkeys_enabled:true, password_require_uppercase:false, password_require_lowercase:false, password_require_number:false, password_require_symbol:false, otp_lifetime_seconds:600, login_attempt_limit:10, login_lockout_seconds:900, allowed_redirect_origins:[] });
const providerDefinitions = [
  { provider: 'email', name: 'Email / Password', enabled: true },
  { provider: 'google', name: 'Google OAuth', enabled: false },
  { provider: 'github', name: 'GitHub OAuth', enabled: false },
  { provider: 'apple', name: 'Apple Sign-In', enabled: false },
  { provider: 'microsoft', name: 'Microsoft OAuth', enabled: false },
  { provider: 'discord', name: 'Discord OAuth', enabled: false },
] as const;

export class RealAuthRepository {
  // Bind the trusted API scope to this transaction, never the pooled session.
  // Native RLS denies unscoped access even when a query forgets its WHERE.
  private async withProviderScope<T>(projectId:string,environmentId:string,callback:(client:PoolClient)=>Promise<T>):Promise<T>{
    return postgres.transaction(async client=>{
      const valid=await client.query('SELECT 1 FROM project_environments WHERE project_id=$1 AND id=$2',[projectId,environmentId]);
      if(valid.rowCount!==1)throw new Error('Invalid provider scope.');
      await client.query("SELECT set_config('brisabase.auth_project_id',$1,true),set_config('brisabase.auth_environment_id',$2,true)",[projectId,environmentId]);
      return callback(client);
    });
  }

  private async ensureProviderConfigs(client:PoolClient,projectId:string,environmentId:string):Promise<void>{
    for(const item of providerDefinitions){
      await client.query('INSERT INTO auth_provider_configs(project_id,environment_id,provider,name,enabled,redirect_url) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(project_id,environment_id,provider) DO NOTHING',[projectId,environmentId,item.provider,item.name,item.enabled,config.publicUrl(`/api/auth/oauth/${item.provider}/callback`)]);
    }
  }

  public async listProviderConfigs(projectId:string,environmentId:string):Promise<RealAuthProviderConfig[]>{
    return this.withProviderScope(projectId,environmentId,async client=>{
      await this.ensureProviderConfigs(client,projectId,environmentId);
      return (await client.query<RealAuthProviderConfig>('SELECT * FROM auth_provider_configs WHERE project_id=$1 AND environment_id=$2 ORDER BY provider',[projectId,environmentId])).rows;
    });
  }

  public async getProviderConfig(projectId:string,environmentId:string,provider:string):Promise<RealAuthProviderConfig|null>{
    return this.withProviderScope(projectId,environmentId,async client=>{
      await this.ensureProviderConfigs(client,projectId,environmentId);
      return (await client.query<RealAuthProviderConfig>('SELECT * FROM auth_provider_configs WHERE project_id=$1 AND environment_id=$2 AND provider=$3',[projectId,environmentId,provider])).rows[0]||null;
    });
  }

  public async updateProviderConfig(projectId:string,environmentId:string,provider:string,updates:Partial<Pick<RealAuthProviderConfig,'enabled'|'client_id'|'client_secret_encrypted'>>):Promise<RealAuthProviderConfig|null>{
    if(!providerDefinitions.some(item=>item.provider===provider))return null;
    return this.withProviderScope(projectId,environmentId,async client=>{
      await this.ensureProviderConfigs(client,projectId,environmentId);
      const current=(await client.query<RealAuthProviderConfig>('SELECT * FROM auth_provider_configs WHERE project_id=$1 AND environment_id=$2 AND provider=$3 FOR UPDATE',[projectId,environmentId,provider])).rows[0];
      if(!current)return null;
      const next={...current,...updates};
      return (await client.query<RealAuthProviderConfig>('UPDATE auth_provider_configs SET enabled=$4,client_id=$5,client_secret_encrypted=$6,updated_at=GREATEST(clock_timestamp(),updated_at+interval \'1 millisecond\') WHERE project_id=$1 AND environment_id=$2 AND provider=$3 RETURNING *',[projectId,environmentId,provider,next.enabled,next.client_id||null,next.client_secret_encrypted||null])).rows[0]||null;
    });
  }

  public async settings(projectId: string, environmentId: string): Promise<RealAuthSettings> {
    const current = (await postgres.query<RealAuthSettings>('SELECT * FROM auth_settings WHERE project_id=$1 AND environment_id=$2', [projectId, environmentId]))[0];
    if (current) return current;
    const value = defaults(projectId, environmentId);
    return (await postgres.query<RealAuthSettings>(`INSERT INTO auth_settings(project_id,environment_id,require_email_verification,allow_signups,minimum_password_length,require_mfa,maximum_sessions,session_lifetime_seconds,jwt_access_lifetime_seconds,refresh_token_lifetime_seconds,magic_link_enabled,email_otp_enabled,phone_otp_enabled,anonymous_auth_enabled,passkeys_enabled,password_require_uppercase,password_require_lowercase,password_require_number,password_require_symbol,otp_lifetime_seconds,login_attempt_limit,login_lockout_seconds,allowed_redirect_origins) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb) ON CONFLICT(project_id,environment_id) DO UPDATE SET project_id=EXCLUDED.project_id RETURNING *`, [value.project_id,value.environment_id,value.require_email_verification,value.allow_signups,value.minimum_password_length,value.require_mfa,value.maximum_sessions,value.session_lifetime_seconds,value.jwt_access_lifetime_seconds,value.refresh_token_lifetime_seconds,value.magic_link_enabled,value.email_otp_enabled,value.phone_otp_enabled,value.anonymous_auth_enabled,value.passkeys_enabled,value.password_require_uppercase,value.password_require_lowercase,value.password_require_number,value.password_require_symbol,value.otp_lifetime_seconds,value.login_attempt_limit,value.login_lockout_seconds,JSON.stringify(value.allowed_redirect_origins)]))[0];
  }

  public async updateSettings(projectId: string, environmentId: string, updates: Partial<RealAuthSettings>): Promise<RealAuthSettings> {
    const current = await this.settings(projectId, environmentId);
    const next = { ...current, ...updates, project_id: projectId, environment_id: environmentId };
    return (await postgres.query<RealAuthSettings>(`UPDATE auth_settings SET require_email_verification=$3,allow_signups=$4,minimum_password_length=$5,require_mfa=$6,maximum_sessions=$7,session_lifetime_seconds=$8,jwt_access_lifetime_seconds=$9,refresh_token_lifetime_seconds=$10,magic_link_enabled=$11,email_otp_enabled=$12,phone_otp_enabled=$13,anonymous_auth_enabled=$14,passkeys_enabled=$15,password_require_uppercase=$16,password_require_lowercase=$17,password_require_number=$18,password_require_symbol=$19,otp_lifetime_seconds=$20,login_attempt_limit=$21,login_lockout_seconds=$22,allowed_redirect_origins=$23::jsonb WHERE project_id=$1 AND environment_id=$2 RETURNING *`, [projectId,environmentId,next.require_email_verification,next.allow_signups,next.minimum_password_length,next.require_mfa,next.maximum_sessions,next.session_lifetime_seconds,next.jwt_access_lifetime_seconds,next.refresh_token_lifetime_seconds,next.magic_link_enabled,next.email_otp_enabled,next.phone_otp_enabled,next.anonymous_auth_enabled,next.passkeys_enabled,next.password_require_uppercase,next.password_require_lowercase,next.password_require_number,next.password_require_symbol,next.otp_lifetime_seconds,next.login_attempt_limit,next.login_lockout_seconds,JSON.stringify(next.allowed_redirect_origins || [])]))[0];
  }

  public async findUserByEmail(projectId: string, environmentId: string, email: string): Promise<RealAuthUser | null> { return (await postgres.query<RealAuthUser>('SELECT * FROM auth_users WHERE project_id=$1 AND environment_id=$2 AND email=$3', [projectId, environmentId, normalizeEmail(email)]))[0] || null; }
  public async findUserByPhone(projectId: string, environmentId: string, phone: string): Promise<RealAuthUser | null> { return (await postgres.query<RealAuthUser>('SELECT * FROM auth_users WHERE project_id=$1 AND environment_id=$2 AND phone=$3', [projectId, environmentId, phone]))[0] || null; }
  public async findUserById(userId: string): Promise<RealAuthUser | null> { return (await postgres.query<RealAuthUser>('SELECT * FROM auth_users WHERE id=$1', [userId]))[0] || null; }
  /** MFA needs scoped identity/claims, never the stored password verifier. */
  public async findActiveMfaIdentity(userId:string,projectId:string,environmentId:string):Promise<RealAuthUser|null>{
    return (await postgres.query<RealAuthUser>("SELECT id,project_id,environment_id,email,email_verified,display_name,avatar_url,phone,phone_verified,role,status,provider,is_anonymous,user_metadata,app_metadata,custom_claims,created_at,updated_at,last_sign_in_at FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active'",[userId,projectId,environmentId]))[0]||null;
  }
  public async activateVerifiedIdentity(userId:string,projectId:string,environmentId:string,proof:{email?:boolean;phone?:string;signIn?:boolean}):Promise<RealAuthUser|null>{
    if(proof.email!==true&&typeof proof.phone!=='string')throw new Error('Identity proof is required.');
    return (await postgres.query<RealAuthUser>(`UPDATE auth_users SET email_verified=CASE WHEN $4::boolean THEN TRUE ELSE email_verified END,phone=COALESCE($5::text,phone),phone_verified=CASE WHEN $5::text IS NOT NULL THEN TRUE ELSE phone_verified END,status='active',last_sign_in_at=CASE WHEN $6::boolean THEN now() ELSE last_sign_in_at END,updated_at=now() WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status IN ('active','pending') RETURNING *`,[userId,projectId,environmentId,proof.email===true,proof.phone??null,proof.signIn===true]))[0]||null;
  }
  public async createUser(input: Omit<RealAuthUser, 'id' | 'created_at' | 'updated_at' | 'last_sign_in_at'>): Promise<RealAuthUser> {
    const user = { ...input, id: id('auth'), email: normalizeEmail(input.email) };
    return (await postgres.query<RealAuthUser>('INSERT INTO auth_users(id,project_id,environment_id,email,email_verified,display_name,avatar_url,password_hash,role,status,provider,user_metadata,app_metadata,phone,phone_verified,is_anonymous,custom_claims) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb) RETURNING *', [user.id,user.project_id,user.environment_id,user.email,user.email_verified,user.display_name,user.avatar_url || null,user.password_hash || null,user.role,user.status,user.provider,JSON.stringify(user.user_metadata || {}),JSON.stringify(user.app_metadata || {}),user.phone || null,Boolean(user.phone_verified),Boolean(user.is_anonymous),JSON.stringify(user.custom_claims || {})]))[0];
  }
  // Do not read then rewrite the whole account: a login timestamp or profile
  // update must never restore a concurrent password/status/verification change.
  private async patchUser(userId:string,projectId:string|null,environmentId:string|null,updates:Partial<Pick<RealAuthUser, 'password_hash' | 'status' | 'email_verified' | 'last_sign_in_at' | 'display_name' | 'avatar_url'>>):Promise<RealAuthUser|null>{
    return (await postgres.query<RealAuthUser>(`UPDATE auth_users SET
      password_hash=CASE WHEN $4::boolean THEN $5 ELSE password_hash END,
      status=CASE WHEN $6::boolean THEN $7 ELSE status END,
      email_verified=CASE WHEN $8::boolean THEN $9 ELSE email_verified END,
      last_sign_in_at=CASE WHEN $10::boolean THEN $11 ELSE last_sign_in_at END,
      display_name=CASE WHEN $12::boolean THEN $13 ELSE display_name END,
      avatar_url=CASE WHEN $14::boolean THEN $15 ELSE avatar_url END,
      updated_at=now()
      WHERE id=$1 AND ($2::text IS NULL OR project_id=$2) AND ($3::text IS NULL OR environment_id=$3)
      RETURNING *`,[userId,projectId,environmentId,
        updates.password_hash!==undefined,updates.password_hash||null,
        updates.status!==undefined,updates.status??null,
        updates.email_verified!==undefined,updates.email_verified??null,
        updates.last_sign_in_at!==undefined,updates.last_sign_in_at||null,
        updates.display_name!==undefined,updates.display_name??null,
        updates.avatar_url!==undefined,updates.avatar_url||null]))[0]||null;
  }
  public async updateUser(userId:string,updates:Partial<Pick<RealAuthUser, 'password_hash' | 'status' | 'email_verified' | 'last_sign_in_at' | 'display_name' | 'avatar_url'>>):Promise<RealAuthUser|null>{
    return this.patchUser(userId,null,null,updates);
  }
  public async updateUserInScope(projectId:string,environmentId:string,userId:string,updates:Partial<Pick<RealAuthUser, 'password_hash' | 'status' | 'email_verified' | 'last_sign_in_at' | 'display_name' | 'avatar_url'>>):Promise<RealAuthUser|null>{
    return this.patchUser(userId,projectId,environmentId,updates);
  }
  /** Bind a password change to the exact verified password and live session.
   * Serialize with issuance/reset and commit password, token invalidation and
   * other-session revocation together. Keep the initiating session.
   */
  public async changePasswordForSession(input:{userId:string;projectId:string;environmentId:string;sessionId:string;verifiedHash:string;newHash:string}):Promise<boolean>{
    return postgres.transaction(async client=>{
      const {userId,projectId,environmentId,sessionId}=input;
      if(!await this.lockMfaActor(client,userId,projectId,environmentId,sessionId))return false;
      const updated=await client.query(`UPDATE auth_users SET password_hash=$5,updated_at=now()
        WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active' AND password_hash=$4 RETURNING id`,[userId,projectId,environmentId,input.verifiedHash,input.newHash]);
      if(updated.rowCount!==1)return false;
      await client.query('UPDATE auth_password_reset_tokens SET used_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND used_at IS NULL',[userId,projectId,environmentId]);
      await client.query('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND id<>$4 AND revoked_at IS NULL',[userId,projectId,environmentId,sessionId]);
      return true;
    });
  }
  /** Management changes and revocation must become visible together. */
  public async setUserStatusInScope(projectId:string,environmentId:string,userId:string,status:RealAuthUser['status']):Promise<RealAuthUser|null>{
    return postgres.transaction(async client=>{
      const user=(await client.query<RealAuthUser>('UPDATE auth_users SET status=$4,updated_at=now() WHERE id=$1 AND project_id=$2 AND environment_id=$3 RETURNING *',[userId,projectId,environmentId,status])).rows[0];
      if(!user)return null;
      if(status!=='active')await this.revokeScopedSessions(client,userId,projectId,environmentId);
      return user;
    });
  }
  private async revokeScopedSessions(client:PoolClient,userId:string,projectId:string,environmentId:string):Promise<void>{
    await client.query('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND revoked_at IS NULL',[userId,projectId,environmentId]);
  }
  public async listUsers(projectId: string, environmentId: string, search = ''): Promise<RealAuthUser[]> { return postgres.query<RealAuthUser>('SELECT * FROM auth_users WHERE project_id=$1 AND environment_id=$2 AND ($3=\'\' OR email ILIKE $4 OR display_name ILIKE $4) ORDER BY created_at DESC', [projectId, environmentId, search, `%${search}%`]); }
  public async deleteUser(userId: string): Promise<boolean> { return (await postgres.query<{ id: string }>('DELETE FROM auth_users WHERE id=$1 RETURNING id', [userId])).length > 0; }
  public async deleteUserInScope(projectId: string, environmentId: string, userId: string): Promise<boolean> { return (await postgres.query<{ id: string }>('DELETE FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 RETURNING id', [userId, projectId, environmentId])).length > 0; }

  public async createSession(input: { user_id: string; project_id: string; environment_id: string; expires_at: string; ip_address?: string; user_agent?: string; device_name?: string; auth_method?: string; mfa_verified_at?: string }): Promise<RealAuthSession> {
    const session = { ...input, id: id('sess') };
    return (await postgres.query<RealAuthSession>('INSERT INTO auth_sessions(id,user_id,project_id,environment_id,expires_at,ip_address,user_agent,device_name,auth_method,mfa_verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', [session.id,session.user_id,session.project_id,session.environment_id,session.expires_at,session.ip_address || null,session.user_agent || null,session.device_name || null,session.auth_method || 'password',session.mfa_verified_at || null]))[0];
  }
  /** Serialize ordinary session issuance with MFA issuance using the same user row.
   * Trimming and both credential records are atomic; failed inserts roll back.
   * This does not replace proof verification or change refresh reuse semantics.
   */
  public async createBoundedSession(input:{userId:string;projectId:string;environmentId:string;expiresAt:string;refreshExpiresAt:string;refreshHash:string;keepSessions:number;ip?:string;userAgent?:string;deviceName:string;method:string;mfaVerifiedAt?:string;verifiedPasswordHash?:string;verifiedPasskey?:{id:string;counter:number}}):Promise<{user:RealAuthUser;session:RealAuthSession}|null>{
    return postgres.transaction(async client=>{
      const {userId,projectId,environmentId}=input;
      if(!await this.lockMfaActor(client,userId,projectId,environmentId))return null;
      const user=(await client.query<RealAuthUser>("SELECT * FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active'",[userId,projectId,environmentId])).rows[0];
      if(!user)return null;
      if(input.verifiedPasswordHash!==undefined&&user.password_hash!==input.verifiedPasswordHash)return null;
      if(input.verifiedPasskey){
        const {id:passkeyId,counter}=input.verifiedPasskey;
        if(!Number.isSafeInteger(counter)||counter<0||counter>0xffffffff)return null;
        const settings=(await client.query<{passkeys_enabled:boolean}>('SELECT passkeys_enabled FROM auth_settings WHERE project_id=$1 AND environment_id=$2 FOR SHARE',[projectId,environmentId])).rows[0];
        if(!settings?.passkeys_enabled)return null;
        const advanced=await client.query('UPDATE auth_passkeys SET sign_count=$5,last_used_at=now() WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4 AND (($5=0 AND sign_count=0) OR $5>sign_count) RETURNING id',[passkeyId,userId,projectId,environmentId,counter]);
        if(advanced.rowCount!==1)return null;
      }
      await this.trimSessionsForIssue(client,userId,projectId,environmentId,input.keepSessions);
      const session=(await client.query<RealAuthSession>('INSERT INTO auth_sessions(id,user_id,project_id,environment_id,expires_at,ip_address,user_agent,device_name,auth_method,mfa_verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[id('sess'),userId,projectId,environmentId,input.expiresAt,input.ip||null,input.userAgent||null,input.deviceName,input.method,input.mfaVerifiedAt||null])).rows[0];
      await client.query('INSERT INTO auth_refresh_tokens(id,session_id,user_id,project_id,environment_id,token_hash,family_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id('rt'),session.id,userId,projectId,environmentId,input.refreshHash,'fam_'+crypto.randomUUID(),input.refreshExpiresAt]);
      return {user,session};
    });
  }
  private async trimSessionsForIssue(client:PoolClient,userId:string,projectId:string,environmentId:string,keep:number):Promise<void>{
    const current=(await client.query<{maximum_sessions:number}>('SELECT maximum_sessions FROM auth_settings WHERE project_id=$1 AND environment_id=$2 FOR SHARE',[projectId,environmentId])).rows[0];
    if(!current||!Number.isSafeInteger(current.maximum_sessions)||current.maximum_sessions<1||current.maximum_sessions>100)throw new Error('Invalid session limit.');
    if(!Number.isSafeInteger(keep))throw new Error('Invalid session limit.');
    const allowed=Math.max(0,Math.min(keep,current.maximum_sessions-1));
    await client.query(`WITH victims AS (SELECT id FROM auth_sessions WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND revoked_at IS NULL AND expires_at>clock_timestamp() ORDER BY created_at DESC,id DESC OFFSET $4) UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE id IN (SELECT id FROM victims) RETURNING id`,[userId,projectId,environmentId,allowed]);
  }
  public async findSession(sessionId: string): Promise<RealAuthSession | null> { return (await postgres.query<RealAuthSession>('SELECT * FROM auth_sessions WHERE id=$1 AND revoked_at IS NULL AND expires_at > now()', [sessionId]))[0] || null; }
  public async touchSession(sessionId: string): Promise<void> { await postgres.execute('UPDATE auth_sessions SET last_seen_at=now(),updated_at=now() WHERE id=$1 AND revoked_at IS NULL', [sessionId]); }
  public async revokeSession(sessionId: string): Promise<boolean> { return (await postgres.query<{ id: string }>('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id', [sessionId])).length > 0; }
  public async revokeSessionInScope(projectId: string, environmentId: string, sessionId: string): Promise<boolean> { return (await postgres.query<{ id: string }>('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND revoked_at IS NULL RETURNING id', [sessionId, projectId, environmentId])).length > 0; }
  public async revokeUserSessions(userId: string): Promise<number> {
    return postgres.transaction(async client=>{
      await client.query('SELECT id FROM auth_users WHERE id=$1 FOR UPDATE',[userId]);
      return (await client.query('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND revoked_at IS NULL RETURNING id',[userId])).rowCount||0;
    });
  }
  public async listSessions(projectId: string, environmentId: string): Promise<RealAuthSession[]> { return postgres.query<RealAuthSession>('SELECT * FROM auth_sessions WHERE project_id=$1 AND environment_id=$2 ORDER BY created_at DESC', [projectId, environmentId]); }

  public async createRefreshToken(input: { session_id: string; user_id: string; project_id: string; environment_id: string; token_hash: string; family_id: string; expires_at: string }): Promise<void> { await postgres.execute('INSERT INTO auth_refresh_tokens(id,session_id,user_id,project_id,environment_id,token_hash,family_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id('rt'),input.session_id,input.user_id,input.project_id,input.environment_id,input.token_hash,input.family_id,input.expires_at]); }
  public async findRefreshToken(tokenHash: string): Promise<any | null> { return (await postgres.query<any>('SELECT * FROM auth_refresh_tokens WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()', [tokenHash]))[0] || null; }
  public async findRefreshTokenAny(tokenHash: string): Promise<any | null> { return (await postgres.query<any>('SELECT * FROM auth_refresh_tokens WHERE token_hash=$1', [tokenHash]))[0] || null; }
  // Consume and replace the exact refresh token in one transaction. Concurrent
  // requests cannot both issue a successor; failed insertion rolls back consumption.
  public async rotateRefreshToken(input:{id:string;session_id:string;user_id:string;project_id:string;environment_id:string;family_id:string;token_hash:string;expires_at:string}):Promise<boolean>{
    return postgres.transaction(async client=>{
      const consumed=await client.query(`UPDATE auth_refresh_tokens t SET revoked_at=now()
        WHERE t.id=$1 AND t.session_id=$2 AND t.user_id=$3 AND t.project_id=$4 AND t.environment_id=$5 AND t.family_id=$6
          AND t.revoked_at IS NULL AND t.expires_at>clock_timestamp()
          AND EXISTS(SELECT 1 FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
            WHERE s.id=t.session_id AND s.user_id=t.user_id AND s.project_id=t.project_id AND s.environment_id=t.environment_id
              AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND u.status='active'
              AND u.project_id=t.project_id AND u.environment_id=t.environment_id)
        RETURNING t.id`,[input.id,input.session_id,input.user_id,input.project_id,input.environment_id,input.family_id]);
      if(consumed.rowCount!==1)return false;
      await client.query('INSERT INTO auth_refresh_tokens(id,session_id,user_id,project_id,environment_id,token_hash,family_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id('rt'),input.session_id,input.user_id,input.project_id,input.environment_id,input.token_hash,input.family_id,input.expires_at]);
      return true;
    });
  }
  public async revokeRefreshToken(tokenId: string): Promise<void> { await postgres.execute('UPDATE auth_refresh_tokens SET revoked_at=now() WHERE id=$1', [tokenId]); }
  public async revokeRefreshFamily(familyId: string): Promise<void> { await postgres.execute('UPDATE auth_refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND revoked_at IS NULL', [familyId]); }

  public async createVerificationToken(userId: string, projectId: string, environmentId: string, tokenHash: string, expiresAt: string): Promise<void> { await postgres.execute('INSERT INTO auth_verification_tokens(id,user_id,project_id,environment_id,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6)', [id('verify'),userId,projectId,environmentId,tokenHash,expiresAt]); }
  public async consumeVerificationToken(tokenHash: string): Promise<any | null> { return (await postgres.query<any>('UPDATE auth_verification_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING *', [tokenHash]))[0] || null; }
  public async createPasswordResetToken(userId: string, projectId: string, environmentId: string, tokenHash: string, expiresAt: string): Promise<void> { await postgres.execute('INSERT INTO auth_password_reset_tokens(id,user_id,project_id,environment_id,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6)', [id('reset'),userId,projectId,environmentId,tokenHash,expiresAt]); }
  public async findPasswordResetToken(tokenHash: string): Promise<any | null> { return (await postgres.query<any>('SELECT * FROM auth_password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now()', [tokenHash]))[0] || null; }
  public async completePasswordReset(input:{tokenHash:string;userId:string;projectId:string;environmentId:string;passwordHash:string}):Promise<RealAuthUser|null>{
    return postgres.transaction(async client=>{
      // Serialize reset requests for one account, including different tokens.
      const scope=[input.userId,input.projectId,input.environmentId];
      const locked=await client.query('SELECT id FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 FOR UPDATE',scope);
      if(locked.rowCount!==1)return null;
      const token=await client.query('UPDATE auth_password_reset_tokens SET used_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND token_hash=$4 AND used_at IS NULL AND expires_at>clock_timestamp() RETURNING id',[...scope,input.tokenHash]);
      if(token.rowCount!==1)return null;
      const user=(await client.query<RealAuthUser>('UPDATE auth_users SET password_hash=$4,updated_at=now() WHERE id=$1 AND project_id=$2 AND environment_id=$3 RETURNING *',[...scope,input.passwordHash])).rows[0];
      if(!user)throw new Error('Reset account disappeared.');
      await client.query('UPDATE auth_password_reset_tokens SET used_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND used_at IS NULL',scope);
      await client.query('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND revoked_at IS NULL',scope);
      await client.query('UPDATE auth_refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND project_id=$2 AND environment_id=$3 AND revoked_at IS NULL',scope);
      return user;
    });
  }
  public async consumePasswordResetToken(tokenHash: string): Promise<any | null> { return (await postgres.query<any>('UPDATE auth_password_reset_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING *', [tokenHash]))[0] || null; }

  public async countActiveSessions(userId:string):Promise<number>{ const rows=await postgres.query<{count:string}>('SELECT count(*)::text AS count FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',[userId]); return Number(rows[0]?.count||0); }
  public async revokeOldestSessions(userId:string, keep:number):Promise<number>{ if(keep<0) keep=0; const rows=await postgres.query<{id:string}>(`WITH victims AS (SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC OFFSET $2) UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE id IN (SELECT id FROM victims) RETURNING id`,[userId,keep]); return rows.length; }
  public async revokeUserSessionsExcept(userId:string, sessionId:string):Promise<number>{ const rows=await postgres.query<{id:string}>(`UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL RETURNING id`,[userId,sessionId]); return rows.length; }

  public async createIdentity(input:{user_id:string;project_id:string;environment_id:string;provider:string;provider_user_id:string;provider_email?:string;metadata?:Record<string,unknown>}):Promise<RealAuthIdentity>{
    const row=(await postgres.query<RealAuthIdentity>('INSERT INTO auth_identities(id,user_id,project_id,environment_id,provider,provider_user_id,provider_email,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(project_id,environment_id,provider,provider_user_id) DO UPDATE SET provider_email=EXCLUDED.provider_email,metadata=EXCLUDED.metadata,updated_at=now() WHERE auth_identities.user_id=EXCLUDED.user_id RETURNING *',[id('ident'),input.user_id,input.project_id,input.environment_id,input.provider,input.provider_user_id,input.provider_email||null,JSON.stringify(input.metadata||{})]))[0];
    if(!row)throw new Error('Identity already belongs to another account.');
    return row;
  }
  /** Serialize explicit OAuth linking with account/session revocation and unlink.
   * The provider proof is verified by the caller before entering this transaction. */
  public async linkVerifiedIdentity(input:{user_id:string;project_id:string;environment_id:string;provider:string;provider_user_id:string;provider_email?:string;metadata?:Record<string,unknown>},sessionId:string):Promise<RealAuthIdentity|null>{
    if(!sessionId)return null;
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,input.user_id,input.project_id,input.environment_id,sessionId))return null;
      const row=(await client.query<RealAuthIdentity>('INSERT INTO auth_identities(id,user_id,project_id,environment_id,provider,provider_user_id,provider_email,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(project_id,environment_id,provider,provider_user_id) DO UPDATE SET provider_email=EXCLUDED.provider_email,metadata=EXCLUDED.metadata,updated_at=now() WHERE auth_identities.user_id=EXCLUDED.user_id RETURNING *',[id('ident'),input.user_id,input.project_id,input.environment_id,input.provider,input.provider_user_id,input.provider_email||null,JSON.stringify(input.metadata||{})])).rows[0];
      if(!row)throw Object.assign(new Error('Identity already belongs to another account.'),{code:'OAUTH_IDENTITY_IN_USE'});
      return row;
    });
  }
  public async findIdentity(projectId:string,environmentId:string,provider:string,providerUserId:string):Promise<RealAuthIdentity|null>{ return (await postgres.query<RealAuthIdentity>('SELECT * FROM auth_identities WHERE project_id=$1 AND environment_id=$2 AND provider=$3 AND provider_user_id=$4',[projectId,environmentId,provider,providerUserId]))[0]||null; }
  public async listIdentities(userId:string):Promise<RealAuthIdentity[]>{ return postgres.query<RealAuthIdentity>('SELECT * FROM auth_identities WHERE user_id=$1 ORDER BY created_at',[userId]); }
  public async findIdentityById(userId:string,identityId:string):Promise<RealAuthIdentity|null>{ return (await postgres.query<RealAuthIdentity>('SELECT * FROM auth_identities WHERE id=$1 AND user_id=$2',[identityId,userId]))[0]||null; }
  public async deleteIdentity(userId:string,identityId:string):Promise<boolean>{ return (await postgres.query<{id:string}>('DELETE FROM auth_identities WHERE id=$1 AND user_id=$2 RETURNING id',[identityId,userId])).length>0; }
  /** Unlink under the same account/session lock as credential issuance.
   * Preserve a primary email identity and at least one identity. */
  public async unlinkIdentityInScope(userId:string,projectId:string,environmentId:string,sessionId:string,identityId:string):Promise<boolean>{
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,userId,projectId,environmentId,sessionId))return false;
      const removed=await client.query(`DELETE FROM auth_identities AS i
        WHERE i.id=$1 AND i.user_id=$2 AND i.project_id=$3 AND i.environment_id=$4 AND i.provider<>'email'
        AND EXISTS(SELECT 1 FROM auth_identities AS other WHERE other.user_id=$2 AND other.project_id=$3 AND other.environment_id=$4 AND other.id<>i.id)
        RETURNING i.id`,[identityId,userId,projectId,environmentId]);
      if(removed.rowCount!==1)return false;
      await this.revokeScopedSessions(client,userId,projectId,environmentId);
      return true;
    });
  }

  public async createOneTimeCode(input:{project_id:string;environment_id:string;user_id?:string;purpose:string;destination:string;code_hash:string;redirect_url?:string;expires_at:string;max_attempts?:number}):Promise<void>{ await postgres.execute('INSERT INTO auth_one_time_codes(id,project_id,environment_id,user_id,purpose,destination,code_hash,redirect_url,expires_at,max_attempts) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id('otc'),input.project_id,input.environment_id,input.user_id||null,input.purpose,input.destination,input.code_hash,input.redirect_url||null,input.expires_at,input.max_attempts||5]); }
  public async consumeOneTimeCode(projectId:string,environmentId:string,purpose:string,destination:string,codeHash:string):Promise<any|null>{
    return postgres.transaction(async client=>{
      if(purpose==='magic_link'||purpose==='email_otp'){
        const policy=(await client.query<{magic_link_enabled:boolean;email_otp_enabled:boolean}>('SELECT magic_link_enabled,email_otp_enabled FROM auth_settings WHERE project_id=$1 AND environment_id=$2 FOR SHARE',[projectId,environmentId])).rows[0];
        if(!policy||(purpose==='magic_link'?!policy.magic_link_enabled:!policy.email_otp_enabled))return null;
      }
      // Select the latest issued code even if it has been consumed or expired:
      // older codes must never become usable again after a newer code is used.
      // Lock the row so wrong and correct concurrent attempts share one budget.
      const current=(await client.query('SELECT * FROM auth_one_time_codes WHERE project_id=$1 AND environment_id=$2 AND purpose=$3 AND destination=$4 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE',[projectId,environmentId,purpose,destination])).rows[0];
      if(!current||current.used_at||current.attempts>=current.max_attempts)return null;
      if(current.code_hash!==codeHash){
        await client.query('UPDATE auth_one_time_codes SET attempts=attempts+1 WHERE id=$1 AND used_at IS NULL AND attempts<max_attempts AND expires_at>clock_timestamp()',[current.id]);
        return null;
      }
      return (await client.query('UPDATE auth_one_time_codes SET used_at=now() WHERE id=$1 AND used_at IS NULL AND attempts<max_attempts AND expires_at>clock_timestamp() RETURNING *',[current.id])).rows[0]||null;
    });
  }

  public async createMfaFactor(userId:string,projectId:string,environmentId:string,type:string,secretEncrypted:string):Promise<any>{ return (await postgres.query<any>('INSERT INTO auth_mfa_factors(id,user_id,project_id,environment_id,type,secret_encrypted) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[id('mfa'),userId,projectId,environmentId,type,secretEncrypted]))[0]; }
  private async lockMfaActor(client:PoolClient,userId:string,projectId:string,environmentId:string,sessionId?:string):Promise<boolean>{
    const user=await client.query<{id:string}>(`SELECT id FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active' FOR UPDATE`,[userId,projectId,environmentId]);
    if(user.rows.length!==1)return false;
    if(sessionId){
      const session=await client.query<{id:string}>(`SELECT id FROM auth_sessions WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE`,[sessionId,userId,projectId,environmentId]);
      if(session.rows.length!==1)return false;
    }
    return true;
  }
  /** After proof and one-time ticket consumption, bind session issuance to the exact verified factor.
   * The user lock serializes against MFA changes and prevents stale account writes.
   * Both credential records and the login timestamp commit together.
   */
  public async createVerifiedMfaSession(input:{userId:string;projectId:string;environmentId:string;factorId:string;verifiedCiphertext:string;expiresAt:string;refreshExpiresAt:string;refreshHash:string;keepSessions:number;ip?:string;userAgent?:string;deviceName:string;verifiedPasswordHash?:string}):Promise<{user:RealAuthUser;session:RealAuthSession}|null>{
    return postgres.transaction(async client=>{
      const {userId,projectId,environmentId,factorId,verifiedCiphertext}=input;
      if(!await this.lockMfaActor(client,userId,projectId,environmentId))return null;
      const factor=await client.query<{id:string}>('SELECT id FROM auth_mfa_factors WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4 AND secret_encrypted=$5 AND verified_at IS NOT NULL FOR UPDATE',[factorId,userId,projectId,environmentId,verifiedCiphertext]);
      if(factor.rows.length!==1)return null;
      if(input.verifiedPasswordHash!==undefined){
        const verified=await client.query('SELECT id FROM auth_users WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND password_hash=$4',[userId,projectId,environmentId,input.verifiedPasswordHash]);
        if(verified.rowCount!==1)return null;
      }
      const user=(await client.query<RealAuthUser>("UPDATE auth_users SET last_sign_in_at=now(),updated_at=now() WHERE id=$1 AND project_id=$2 AND environment_id=$3 AND status='active' RETURNING id,project_id,environment_id,email,email_verified,display_name,avatar_url,phone,phone_verified,role,status,provider,is_anonymous,user_metadata,app_metadata,custom_claims,created_at,updated_at,last_sign_in_at",[userId,projectId,environmentId])).rows[0];
      if(!user)throw new Error('MFA identity changed.');
      await client.query('UPDATE auth_mfa_factors SET last_used_at=now() WHERE id=$1',[factorId]);
      await this.trimSessionsForIssue(client,userId,projectId,environmentId,input.keepSessions);
      const session=(await client.query<RealAuthSession>("INSERT INTO auth_sessions(id,user_id,project_id,environment_id,expires_at,ip_address,user_agent,device_name,auth_method,mfa_verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'password',now()) RETURNING *",[id('sess'),userId,projectId,environmentId,input.expiresAt,input.ip||null,input.userAgent||null,input.deviceName])).rows[0];
      await client.query('INSERT INTO auth_refresh_tokens(id,session_id,user_id,project_id,environment_id,token_hash,family_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id('rt'),session.id,userId,projectId,environmentId,input.refreshHash,'fam_'+crypto.randomUUID(),input.refreshExpiresAt]);
      return {user,session};
    });
  }
  public async beginMfaEnrollment(userId:string,projectId:string,environmentId:string,encryptedSecret:string,sessionId?:string):Promise<{id:string}|null>{
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,userId,projectId,environmentId,sessionId))return null;
      if((await client.query('SELECT id FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NOT NULL LIMIT 1',[userId])).rows.length)return null;
      await client.query('DELETE FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NULL',[userId]);
      return (await client.query<{id:string}>('INSERT INTO auth_mfa_factors(id,user_id,project_id,environment_id,type,secret_encrypted) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[id('mfa'),userId,projectId,environmentId,'totp',encryptedSecret])).rows[0]||null;
    });
  }
  public async completeMfaEnrollment(userId:string,projectId:string,environmentId:string,factorId:string,verifiedCiphertext:string,hashes:string[],sessionId?:string):Promise<boolean>{
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,userId,projectId,environmentId,sessionId))return false;
      if((await client.query('SELECT id FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NOT NULL LIMIT 1',[userId])).rows.length)return false;
      const updated=await client.query<{id:string}>('UPDATE auth_mfa_factors SET verified_at=now(),last_used_at=now() WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4 AND secret_encrypted=$5 AND verified_at IS NULL RETURNING id',[factorId,userId,projectId,environmentId,verifiedCiphertext]);
      if(updated.rows.length!==1)return false;
      await client.query('DELETE FROM auth_mfa_recovery_codes WHERE user_id=$1',[userId]);
      await client.query('DELETE FROM auth_mfa_factors WHERE user_id=$1 AND id<>$2 AND verified_at IS NULL',[userId,factorId]);
      for(const codeHash of hashes)await client.query('INSERT INTO auth_mfa_recovery_codes(id,user_id,factor_id,code_hash) VALUES($1,$2,$3,$4)',[id('mrc'),userId,factorId,codeHash]);
      return true;
    });
  }
  public async disableVerifiedMfa(userId:string,projectId:string,environmentId:string,sessionId:string,factorId:string,verifiedCiphertext:string):Promise<boolean>{
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,userId,projectId,environmentId,sessionId))return false;
      const factor=await client.query<{id:string}>('SELECT id FROM auth_mfa_factors WHERE id=$1 AND user_id=$2 AND project_id=$3 AND environment_id=$4 AND secret_encrypted=$5 AND verified_at IS NOT NULL FOR UPDATE',[factorId,userId,projectId,environmentId,verifiedCiphertext]);
      if(factor.rows.length!==1)return false;
      await client.query('DELETE FROM auth_mfa_recovery_codes WHERE user_id=$1',[userId]);
      await client.query('DELETE FROM auth_mfa_factors WHERE user_id=$1',[userId]);
      await client.query('UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL',[userId,sessionId]);
      return true;
    });
  }
  public async getVerifiedMfaFactor(userId:string):Promise<any|null>{ return (await postgres.query<any>('SELECT * FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NOT NULL ORDER BY created_at DESC LIMIT 1',[userId]))[0]||null; }
  public async getPendingMfaFactor(userId:string):Promise<any|null>{ return (await postgres.query<any>('SELECT * FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1',[userId]))[0]||null; }
  public async verifyMfaFactor(factorId:string):Promise<void>{ await postgres.execute('UPDATE auth_mfa_factors SET verified_at=now(),last_used_at=now() WHERE id=$1',[factorId]); }
  public async touchMfaFactor(factorId:string):Promise<void>{ await postgres.execute('UPDATE auth_mfa_factors SET last_used_at=now() WHERE id=$1',[factorId]); }
  public async deleteMfaFactors(userId:string):Promise<void>{ await postgres.execute('DELETE FROM auth_mfa_factors WHERE user_id=$1',[userId]); }
  public async deletePendingMfaFactors(userId:string):Promise<void>{ await postgres.execute('DELETE FROM auth_mfa_factors WHERE user_id=$1 AND verified_at IS NULL',[userId]); }
  public async deleteOtherMfaFactors(userId:string, factorId:string):Promise<void>{ await postgres.execute('DELETE FROM auth_mfa_factors WHERE user_id=$1 AND id<>$2',[userId,factorId]); }
  public async replaceMfaRecoveryCodes(userId:string,factorId:string,hashes:string[]):Promise<void>{ await postgres.transaction(async(client)=>{ await client.query('DELETE FROM auth_mfa_recovery_codes WHERE user_id=$1',[userId]); for(const codeHash of hashes) await client.query('INSERT INTO auth_mfa_recovery_codes(id,user_id,factor_id,code_hash) VALUES($1,$2,$3,$4)',[id('mrc'),userId,factorId,codeHash]); }); }
  public async consumeMfaRecoveryCode(userId:string,codeHash:string):Promise<boolean>{ return (await postgres.query<{id:string}>('UPDATE auth_mfa_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING id',[userId,codeHash])).length>0; }

  public async createPasskey(input:{user_id:string;project_id:string;environment_id:string;credential_id:string;public_key_jwk:Record<string,unknown>;sign_count:number;transports?:string[];device_name?:string},sessionId?:string):Promise<AuthPasskey>{
    return postgres.transaction(async client=>{
      if(!await this.lockMfaActor(client,input.user_id,input.project_id,input.environment_id,sessionId))throw new Error('Registration session is unavailable.');
      const settings=(await client.query<{passkeys_enabled:boolean}>('SELECT passkeys_enabled FROM auth_settings WHERE project_id=$1 AND environment_id=$2 FOR SHARE',[input.project_id,input.environment_id])).rows[0];
      if(!settings?.passkeys_enabled)throw new Error('Passkeys are disabled.');
      return (await client.query<AuthPasskey>('INSERT INTO auth_passkeys(id,user_id,project_id,environment_id,credential_id,public_key_jwk,sign_count,transports,device_name) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb,$9) RETURNING *',[id('pk'),input.user_id,input.project_id,input.environment_id,input.credential_id,JSON.stringify(input.public_key_jwk),input.sign_count,JSON.stringify(input.transports||[]),input.device_name||null])).rows[0];
    });
  }
  public async findPasskey(projectId:string,environmentId:string,credentialId:string):Promise<AuthPasskey|null>{ return (await postgres.query<AuthPasskey>('SELECT * FROM auth_passkeys WHERE project_id=$1 AND environment_id=$2 AND credential_id=$3',[projectId,environmentId,credentialId]))[0]||null; }
  public async listPasskeys(userId:string):Promise<AuthPasskey[]>{ return postgres.query<AuthPasskey>('SELECT * FROM auth_passkeys WHERE user_id=$1 ORDER BY created_at DESC',[userId]); }
  public async updatePasskeyCounter(idValue:string,count:number):Promise<boolean>{if(!Number.isSafeInteger(count)||count<0||count>0xffffffff)return false;return (await postgres.query<{id:string}>('UPDATE auth_passkeys SET sign_count=$2,last_used_at=now() WHERE id=$1 AND (($2=0 AND sign_count=0) OR $2>sign_count) RETURNING id',[idValue,count])).length===1;}
  public async deletePasskey(userId:string,passkeyId:string):Promise<boolean>{ return (await postgres.query<{id:string}>('DELETE FROM auth_passkeys WHERE id=$1 AND user_id=$2 RETURNING id',[passkeyId,userId])).length>0; }

  public async listRoles(projectId:string,environmentId:string):Promise<AuthCustomRole[]>{ return postgres.query<AuthCustomRole>('SELECT * FROM auth_custom_roles WHERE project_id=$1 AND environment_id=$2 ORDER BY name',[projectId,environmentId]); }
  public async findRole(projectId:string,environmentId:string,name:string):Promise<AuthCustomRole|null>{ return (await postgres.query<AuthCustomRole>('SELECT * FROM auth_custom_roles WHERE project_id=$1 AND environment_id=$2 AND name=$3',[projectId,environmentId,name]))[0]||null; }
  public async countUsersByRole(projectId:string,environmentId:string,name:string):Promise<number>{ const rows=await postgres.query<{count:string}>('SELECT count(*)::text AS count FROM auth_users WHERE project_id=$1 AND environment_id=$2 AND role=$3',[projectId,environmentId,name]); return Number(rows[0]?.count||0); }
  public async upsertRole(projectId:string,environmentId:string,name:string,description:string,claims:Record<string,unknown>):Promise<AuthCustomRole>{ return (await postgres.query<AuthCustomRole>('INSERT INTO auth_custom_roles(id,project_id,environment_id,name,description,claims) VALUES($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(project_id,environment_id,name) DO UPDATE SET description=EXCLUDED.description,claims=EXCLUDED.claims,updated_at=now() RETURNING *',[id('role'),projectId,environmentId,name,description,JSON.stringify(claims||{})]))[0]; }
  public async deleteRole(projectId:string,environmentId:string,name:string):Promise<boolean>{ return (await postgres.query<{id:string}>('DELETE FROM auth_custom_roles WHERE project_id=$1 AND environment_id=$2 AND name=$3 RETURNING id',[projectId,environmentId,name])).length>0; }
  public async setUserAuthorization(projectId:string,environmentId:string,userId:string,role:string,claims:Record<string,unknown>):Promise<RealAuthUser|null>{
    return postgres.transaction(async client=>{
      const user=(await client.query<RealAuthUser>('UPDATE auth_users SET role=$4,custom_claims=$5::jsonb,updated_at=now() WHERE id=$3 AND project_id=$1 AND environment_id=$2 RETURNING *',[projectId,environmentId,userId,role,JSON.stringify(claims||{})])).rows[0];
      if(!user)return null;
      await this.revokeScopedSessions(client,userId,projectId,environmentId);
      return user;
    });
  }
  public async updatePhone(userId:string,phone:string,verified:boolean):Promise<RealAuthUser|null>{ return (await postgres.query<RealAuthUser>('UPDATE auth_users SET phone=$2,phone_verified=$3,updated_at=now() WHERE id=$1 RETURNING *',[userId,phone,verified]))[0]||null; }
  public async convertAnonymousUser(userId:string,email:string,passwordHash:string,displayName?:string):Promise<RealAuthUser|null>{
    return (await postgres.query<RealAuthUser>(`UPDATE auth_users SET email=$2,email_verified=FALSE,password_hash=$3,display_name=COALESCE(NULLIF($4,''),display_name),provider='email',is_anonymous=FALSE,status='pending',updated_at=now() WHERE id=$1 AND is_anonymous=TRUE RETURNING *`,[userId,normalizeEmail(email),passwordHash,displayName||'']))[0]||null;
  }

}


export const realAuthRepository = new RealAuthRepository();
