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
