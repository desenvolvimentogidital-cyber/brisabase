/** Explicitly malformed credentials must not silently become anonymous access.
 * Do not silently select a different principal when two credentials are sent.
 */
export function hasMalformedCredentialHeaders(headers:Record<string,unknown>):boolean {
  const validValue=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=65536&&/^[A-Za-z0-9._~-]+$/.test(value);
  const primary=headers.apikey, alternate=headers['x-apikey'], authorization=headers.authorization;
  if(primary!==undefined&&!validValue(primary))return true;
  if(alternate!==undefined&&!validValue(alternate))return true;
  if(primary!==undefined&&alternate!==undefined&&primary!==alternate)return true;
  if(authorization!==undefined&&(typeof authorization!=='string'||!authorization.startsWith('Bearer ')||!validValue(authorization.slice(7))))return true;
  const key=primary??alternate;
  if(key!==undefined&&typeof authorization==='string'&&authorization.slice(7)!==key)return true;
  return false;
}

/** One credential selection contract for gateways. Classification never grants authority. */
export type RequestCredential = {kind:'none'}|{kind:'invalid'}|{kind:'api_key';apiKey:string}|{kind:'bearer';bearerToken:string};
export function selectRequestCredential(headers:Record<string,unknown>):RequestCredential {
  if(hasMalformedCredentialHeaders(headers))return {kind:'invalid'};
  const key=headers.apikey??headers['x-apikey'];
  if(typeof key==='string')return {kind:'api_key',apiKey:key};
  if(typeof headers.authorization!=='string')return {kind:'none'};
  const value=headers.authorization.slice(7);
  if(/^(bb_pub_|bb_sec_|bb_srv_)/.test(value))return {kind:'api_key',apiKey:value};
  return {kind:'bearer',bearerToken:value};
}
