// Local, deterministic advisory signals. Not a classifier of people or attacks.
export const INSIGHT_SAMPLE_LIMIT=1000;
export type InsightAction='auth.login_failed'|'access.denied';
export function summarizeSecurityInsights(rows:ReadonlyArray<{action:string}>){
  const sample=rows.slice(0,INSIGHT_SAMPLE_LIMIT);
  const failedLogins=sample.filter(row=>row.action==='auth.login_failed').length;
  const accessDenied=sample.filter(row=>row.action==='access.denied').length;
  const signals:Array<{code:string;severity:'warning';observed:number;threshold:number;recommendation:string}>=[];
  if(failedLogins>=3)signals.push({code:'LOGIN_FAILURE_BURST',severity:'warning',observed:failedLogins,threshold:3,recommendation:'Review login rate limits and MFA settings. Confirm whether failed attempts are expected.'});
  if(accessDenied>=20)signals.push({code:'ACCESS_DENIAL_BURST',severity:'warning',observed:accessDenied,threshold:20,recommendation:'Review scoped RLS rules and client credentials. Do not weaken policy solely to clear denials.'});
  return {windowMinutes:60,sampleLimit:INSIGHT_SAMPLE_LIMIT,sampledEvents:sample.length,truncated:rows.length>INSIGHT_SAMPLE_LIMIT,counts:{failedLogins,accessDenied},signals,mode:'local-threshold-advisory' as const};
}
