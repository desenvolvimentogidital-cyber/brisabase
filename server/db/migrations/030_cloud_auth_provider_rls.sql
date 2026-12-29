-- Database-enforced tenant isolation for OAuth provider configuration.
-- The API still checks caller authorization before setting transaction scope.
ALTER TABLE public.auth_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_provider_configs FORCE ROW LEVEL SECURITY;
CREATE POLICY cloud_auth_provider_scope ON public.auth_provider_configs
  USING (project_id=current_setting('brisabase.auth_project_id',true)
    AND environment_id=current_setting('brisabase.auth_environment_id',true))
  WITH CHECK (project_id=current_setting('brisabase.auth_project_id',true)
    AND environment_id=current_setting('brisabase.auth_environment_id',true));
