import assert from 'node:assert/strict';
import { parseExternalProviderProfile, externalProviderAllowed, assertExternalProviderAllowed, assertIndependentBilling, assertIndependentTelemetry, type DeferredProvider } from '../security/externalProviderPolicy';

async function main(): Promise<void> {
  const providers: DeferredProvider[] = ['fcm','sms','ai','oauth','neon','paddle','enterprise-sso','enterprise-scim','enterprise-siem','enterprise-dns','alert-webhook','otlp'];
  assert.equal(parseExternalProviderProfile(undefined), 'legacy');
  assert.equal(parseExternalProviderProfile('legacy'), 'legacy');
  assert.equal(parseExternalProviderProfile('independent'), 'independent');
  for (const invalid of ['', 'independant', 'INDEPENDENT']) assert.throws(() => parseExternalProviderProfile(invalid));
  for (const provider of providers) {
    assert.equal(externalProviderAllowed('legacy', provider), true);
    assert.doesNotThrow(() => assertExternalProviderAllowed('legacy', provider));
    assert.equal(externalProviderAllowed('independent', provider), false);
    assert.throws(() => assertExternalProviderAllowed('independent', provider), {code:'EXTERNAL_PROVIDER_DISABLED'});
  }
  assert.doesNotThrow(() => assertIndependentBilling('independent','disabled'));
  assert.doesNotThrow(() => assertIndependentBilling('legacy','paddle'));
  assert.throws(() => assertIndependentBilling('independent','paddle'), {code:'EXTERNAL_PROVIDER_DISABLED'});
  const noTelemetry = {alertEnabled:false,alertUrl:'',alertToken:'',otlpEndpoint:''};
  assert.doesNotThrow(()=>assertIndependentTelemetry('independent',noTelemetry));
  for (const settings of [{alertEnabled:true},{alertUrl:'https://example.invalid'},{alertToken:'synthetic'},{otlpEndpoint:'https://example.invalid'}]) {
    assert.throws(()=>assertIndependentTelemetry('independent',{...noTelemetry,...settings}),{code:'EXTERNAL_PROVIDER_DISABLED'});
    assert.doesNotThrow(()=>assertIndependentTelemetry('legacy',{...noTelemetry,...settings}));
  }
  process.env.ALERT_WEBHOOK_ENABLED = 'false';
  process.env.ALERT_WEBHOOK_URL = '';
  process.env.ALERT_WEBHOOK_TOKEN = '';
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = '';
  process.env.BRISABASE_EXTERNAL_PROVIDER_PROFILE = 'independent';
  process.env.BILLING_PROVIDER = 'disabled';
  process.env.TWILIO_ACCOUNT_SID = 'synthetic';
  process.env.TWILIO_AUTH_TOKEN = 'synthetic';
  process.env.TWILIO_FROM_NUMBER = '+15555550100';
  process.env.FCM_SERVICE_ACCOUNT_JSON = '{"project_id":"synthetic","client_email":"synthetic@example.invalid","private_key":"synthetic"}';
  let calls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error('Unexpected external fetch'); };
  try {
    const { config } = await import('../config');
    assert.equal(config.externalProviderProfile,'independent');
    const { smsService } = await import('../auth/smsService');
    const { messagingEngine } = await import('../platform/messagingEngine');
    const { advancedPlatformEngine } = await import('../platform/advancedPlatformEngine');
    const { getOAuthProvider, GoogleOAuthProvider } = await import('../auth/oauth');
    const { neonPitrProvider } = await import('../backup/neonPitrProvider');
    const ctx = {organizationId:'synthetic',projectId:'synthetic',environmentId:'synthetic',role:'owner'};
    const blocked = {code:'EXTERNAL_PROVIDER_DISABLED'};
    assert.equal(smsService.isConfigured(),false);
    await assert.rejects(smsService.sendMessage('+15555550100','test'),blocked);
    await assert.rejects(smsService.sendOtp('+15555550100','000000'),blocked);
    assert.equal(messagingEngine.configured(),false);
    await assert.rejects(messagingEngine.createMessage(ctx,{body:'test'}),blocked);
    await assert.rejects(messagingEngine.send(ctx,'synthetic'),blocked);
    await assert.rejects(advancedPlatformEngine.saveAiProvider(ctx,{}),blocked);
    await assert.rejects(advancedPlatformEngine.aiGenerate(ctx,'synthetic',{}),blocked);
    await assert.rejects(advancedPlatformEngine.aiEmbed(ctx,'synthetic',['test']),blocked);
    await assert.rejects(advancedPlatformEngine.rag(ctx,{}),blocked);
    await assert.rejects(advancedPlatformEngine.createCampaign(ctx,{channel:'sms'}),blocked);
    await assert.rejects(advancedPlatformEngine.createCampaign(ctx,{channel:'push'}),blocked);
    assert.throws(()=>getOAuthProvider('google','synthetic','synthetic'),blocked);
    const direct = new GoogleOAuthProvider('synthetic','synthetic');
    await assert.rejects(direct.getAuthorizationUrl('state','https://example.invalid'),blocked);
    await assert.rejects(direct.handleCallback('code','https://example.invalid'),blocked);
    assert.equal(neonPitrProvider.configured(),false);
    assert.equal((await neonPitrProvider.status()).configured,false);
    await assert.rejects(neonPitrProvider.restore('2020-01-01T00:00:00Z'),{code:'PITR_NOT_CONFIGURED'});
    const { enterpriseEngine } = await import('../enterprise/enterpriseEngine');
    const enterpriseCtx = {organizationId:'synthetic',userId:'synthetic',role:'owner'};
    await assert.rejects(enterpriseEngine.verifyDomain(enterpriseCtx,'synthetic'),blocked);
    await assert.rejects(enterpriseEngine.saveSso(enterpriseCtx,{}),blocked);
    await assert.rejects(enterpriseEngine.startSso('synthetic'),blocked);
    await assert.rejects(enterpriseEngine.finishSso('synthetic',{}),blocked);
    await assert.rejects(enterpriseEngine.consumeSsoTicket('synthetic'),blocked);
    await assert.rejects(enterpriseEngine.setPolicy(enterpriseCtx,'enforce_sso',true),blocked);
    await assert.rejects(enterpriseEngine.createScimToken(enterpriseCtx,'synthetic'),blocked);
    assert.equal(await enterpriseEngine.resolveScimToken('bb_scim_synthetic'),null);
    await assert.rejects(enterpriseEngine.saveSiem(enterpriseCtx,{}),blocked);
    await assert.rejects(enterpriseEngine.deliverSiem(enterpriseCtx,'synthetic'),blocked);
    const { AlertWebhookDispatcher } = await import('../observability/alertWebhook');
    const dispatcher = new AlertWebhookDispatcher('https://example.invalid','synthetic',100);
    dispatcher.start();
    try {
      dispatcher.enqueue({id:'synthetic'} as any);
      assert.equal(dispatcher.status().queued,0);
      assert.equal(dispatcher.status().delivered,0);
    } finally { dispatcher.stop(); }
    assert.equal(calls,0,'No fetch call may be attempted');
    console.log('E01 provider policy: legacy compatibility checks and direct denial checks passed; 0 fetch calls.');
  } finally { globalThis.fetch = originalFetch; }
}
main().catch(error => { console.error(error); process.exitCode=1; });
