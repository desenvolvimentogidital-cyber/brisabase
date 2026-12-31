/** E01: explicit provider policy. Not a network sandbox; legacy remains the default. */
export type ExternalProviderProfile = 'legacy' | 'independent';
export type DeferredProvider = 'fcm' | 'sms' | 'ai' | 'oauth' | 'neon' | 'paddle' | 'enterprise-sso' | 'enterprise-scim' | 'enterprise-siem' | 'enterprise-dns' | 'alert-webhook' | 'otlp' | 'application-webhook' | 'external-smtp' | 'hosting-dns';

export function parseExternalProviderProfile(value: string | undefined): ExternalProviderProfile {
  if (value === undefined || value === 'legacy') return 'legacy';
  if (value === 'independent') return 'independent';
  throw new Error('BRISABASE_EXTERNAL_PROVIDER_PROFILE must be legacy or independent.');
}

export function externalProviderAllowed(profile: ExternalProviderProfile, _provider: DeferredProvider): boolean {
  return profile === 'legacy';
}

export function assertExternalProviderAllowed(profile: ExternalProviderProfile, provider: DeferredProvider): void {
  if (!externalProviderAllowed(profile, provider)) {
    throw Object.assign(new Error('External provider is disabled by the independent profile: ' + provider), {
      code: 'EXTERNAL_PROVIDER_DISABLED',
    });
  }
}

export function assertIndependentBilling(profile: ExternalProviderProfile, billingProvider: string): void {
  if (profile === 'independent' && billingProvider !== 'disabled') {
    assertExternalProviderAllowed(profile, 'paddle');
  }
}

/** Refuse external telemetry settings rather than silently reporting delivery as healthy. */
export function assertIndependentTelemetry(profile: ExternalProviderProfile, settings: { alertEnabled: boolean; alertUrl: string; alertToken: string; otlpEndpoint: string }): void {
  if (settings.alertEnabled || settings.alertUrl || settings.alertToken) assertExternalProviderAllowed(profile, 'alert-webhook');
  if (settings.otlpEndpoint) assertExternalProviderAllowed(profile, 'otlp');
}

/** Until a local MTA is qualified, only the disposable Compose Mailpit endpoint is allowed. */
export function assertIndependentSmtp(profile: ExternalProviderProfile, smtp: { enabled: boolean; host: string; port: number; secure: boolean; user: string; password: string }): void {
  if (profile === 'legacy' || !smtp.enabled) return;
  if (smtp.host !== 'mailpit' || smtp.port !== 1025 || smtp.secure || smtp.user || smtp.password) {
    assertExternalProviderAllowed(profile, 'external-smtp');
  }
}
