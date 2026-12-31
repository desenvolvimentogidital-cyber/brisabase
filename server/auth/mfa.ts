import crypto from 'crypto';
import { generateRandomToken, hashToken } from './cryptoUtils';

/**
 * Generate a random 20-byte base32 TOTP secret
 */
export function generateTotpSecret(): { secret: string; otpauthUrl: string } {
  const bytes = crypto.randomBytes(20);
  const secret = base32Encode(bytes);
  return {
    secret,
    otpauthUrl: `otpauth://totp/BrisaBase?secret=${secret}&issuer=BrisaBase`,
  };
}

/**
 * Base32 Encoding for TOTP secrets
 */
function base32Encode(buffer: Buffer): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Base32 Decoding for TOTP secrets
 */
function base32Decode(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32.toUpperCase().replace(/=/g, '').replace(/[^A-Z2-7]/g, '');

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const index = alphabet.indexOf(cleaned[i]);
    if (index === -1) continue;

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Generate TOTP code for a secret at a specific timestamp counter
 */
export function generateTotpCode(secret: string, timeStepWindow = 0): string {
  return totpAtCounter(secret,Math.floor(Date.now()/30000)+timeStepWindow);
}

function totpAtCounter(secret:string,counter:number):string{
  const key=base32Decode(secret);
  const buffer = Buffer.alloc(8);
  buffer.writeBigInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binary % 1000000).toString().padStart(6, '0');
  return otp;
}

/**
 * Verify TOTP code allowing ±1 time window drift (30s before/after)
 */
export function verifyTotpCode(secret:string,code:string):boolean{
  return verifiedTotpCounter(secret,code)!==null;
}

/** Return the exact accepted time step, never the submitted code or secret. */
export function verifiedTotpCounter(secret:string,code:string):number|null{
  if(typeof code!=='string'||!(/^[0-9]{6}$/).test(code))return null;
  const counter=Math.floor(Date.now()/30000);
  for(const offset of [0,-1,1]){
    const step=counter+offset;
    if(crypto.timingSafeEqual(Buffer.from(totpAtCounter(secret,step)),Buffer.from(code)))return step;
  }
  return null;
}

/** A TOTP time step may establish at most one login per account/factor.
 * Dependency injected to keep the standalone TOTP utility usable by browser tests.
 */
export async function claimTotpLogin(secret:string,code:string,scope:string,claim:(key:string,ttl:number)=>Promise<boolean>):Promise<boolean>{
  const step=verifiedTotpCounter(secret,code);
  if(step===null)return false;
  return claim('auth:totp-login:'+scope+':'+step,120);
}

/**
 * Generate 128-bit random MFA recovery codes, four groups of eight hex digits.
 */
export function generateMfaRecoveryCodes(count = 10): { rawCodes: string[]; hashedCodes: string[] } {
  const rawCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    const token=generateRandomToken(16).toUpperCase();
    const code=token.match(/.{8}/g)!.join('-');
    rawCodes.push(code);
    hashedCodes.push(hashToken(code));
  }

  return { rawCodes, hashedCodes };
}

export type MfaProof = {kind:'totp'|'recovery';value:string};
export function parseMfaProof(code:unknown,recovery:unknown):MfaProof|null{
  const hasCode=code!==undefined&&code!==null&&code!=='';
  const hasRecovery=recovery!==undefined&&recovery!==null&&recovery!=='';
  if(hasCode===hasRecovery)return null;
  if(hasCode)return typeof code==='string'&&/^[0-9]{6}$/.test(code)?{kind:'totp',value:code}:null;
  return typeof recovery==='string'&&/^(?:[A-F0-9]{4}-[A-F0-9]{4}|[A-F0-9]{8}(?:-[A-F0-9]{8}){3})$/.test(recovery)?{kind:'recovery',value:recovery}:null;
}

/** Choose one enrollment credential; do not silently prefer a different identity. */
export function selectMfaEnrollmentCredential(authorization:unknown,ticket:unknown):'access'|'ticket'|null {
  const accessPresent=authorization!==undefined;
  const ticketPresent=ticket!==undefined&&ticket!==null&&ticket!=='';
  if(accessPresent&&ticketPresent)return null;
  if(accessPresent)return typeof authorization==='string'&&/^Bearer [A-Za-z0-9._~-]+$/.test(authorization)&&authorization.length<=65543?'access':null;
  return ticketPresent&&typeof ticket==='string'?'ticket':null;
}
