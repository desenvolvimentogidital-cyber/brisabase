// Local, deterministic advisory signals. Not a classifier of people or attacks.
export const INSIGHT_SAMPLE_LIMIT=1000;
export type InsightAction='auth.login_failed'|'access.denied';
export function summarizeSecurityInsights(rows:ReadonlyArray<{action:string;recent?:boolean}>){
  const sample=rows.slice(0,INSIGHT_SAMPLE_LIMIT);
  const failedLogins=sample.filter(row=>row.action==='auth.login_failed').length;
  const accessDenied=sample.filter(row=>row.action==='access.denied').length;
  const signals:Array<{code:string;severity:'warning';observed:number;threshold:number;recommendation:string}>=[];
  if(failedLogins>=3)signals.push({code:'LOGIN_FAILURE_BURST',severity:'warning',observed:failedLogins,threshold:3,recommendation:'Review login rate limits and MFA settings. Confirm whether failed attempts are expected.'});
  if(accessDenied>=20)signals.push({code:'ACCESS_DENIAL_BURST',severity:'warning',observed:accessDenied,threshold:20,recommendation:'Review scoped RLS rules and client credentials. Do not weaken policy solely to clear denials.'});
  // Compare the latest ten minutes with the previous fifty minutes of the
  // same scoped audit stream. A minimum of six and a margin of three avoid
  // treating a single failed login as a spike. A truncated or incomplete
  // sample cannot establish the baseline; retain fixed advisories only.
  if(rows.length<=INSIGHT_SAMPLE_LIMIT&&sample.every(row=>typeof row.recent==='boolean')){
    const recent=sample.filter(row=>row.action==='auth.login_failed'&&row.recent===true).length;
    const baseline=failedLogins-recent;
    const threshold=Math.max(6,Math.ceil(2*baseline/5+3));
    if(recent>=threshold)signals.push({code:'LOGIN_FAILURE_RATE_SPIKE',severity:'warning',observed:recent,threshold,recommendation:'Review the recent increase relative to the preceding 50 minutes. Confirm expected activity and review MFA and rate limits; do not automatically block accounts based on this signal.'});
  }
  return {windowMinutes:60,sampleLimit:INSIGHT_SAMPLE_LIMIT,sampledEvents:sample.length,truncated:rows.length>INSIGHT_SAMPLE_LIMIT,counts:{failedLogins,accessDenied},signals,mode:'local-threshold-advisory' as const};
}
