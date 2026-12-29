-- Cross-tenant references are database invariants, not only API checks.
-- Existing inconsistent data must fail the migration; never silently repair it.
ALTER TABLE project_environments ADD CONSTRAINT cloud_env_project_unique UNIQUE (id,project_id);
ALTER TABLE projects ADD CONSTRAINT cloud_project_org_unique UNIQUE (id,organization_id);
ALTER TABLE auth_users ADD CONSTRAINT cloud_auth_user_scope_unique UNIQUE (id,project_id,environment_id);
ALTER TABLE auth_sessions ADD CONSTRAINT cloud_auth_session_scope_unique UNIQUE (id,user_id,project_id,environment_id);
ALTER TABLE auth_mfa_factors ADD CONSTRAINT cloud_auth_factor_user_unique UNIQUE (id,user_id);
ALTER TABLE auth_users ADD CONSTRAINT cloud_auth_user_env_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE auth_sessions ADD CONSTRAINT cloud_auth_sessions_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_verification_tokens ADD CONSTRAINT cloud_auth_verification_tokens_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_password_reset_tokens ADD CONSTRAINT cloud_auth_password_reset_tokens_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_mfa_factors ADD CONSTRAINT cloud_auth_mfa_factors_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_identities ADD CONSTRAINT cloud_auth_identities_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_one_time_codes ADD CONSTRAINT cloud_auth_one_time_codes_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_passkeys ADD CONSTRAINT cloud_auth_passkeys_user_scope_fk FOREIGN KEY (user_id,project_id,environment_id) REFERENCES auth_users(id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_refresh_tokens ADD CONSTRAINT cloud_refresh_session_scope_fk FOREIGN KEY (session_id,user_id,project_id,environment_id) REFERENCES auth_sessions(id,user_id,project_id,environment_id) ON DELETE CASCADE;
ALTER TABLE auth_mfa_recovery_codes ADD CONSTRAINT cloud_recovery_factor_user_fk FOREIGN KEY (factor_id,user_id) REFERENCES auth_mfa_factors(id,user_id) ON DELETE CASCADE;
ALTER TABLE auth_settings ADD CONSTRAINT cloud_auth_settings_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE auth_provider_configs ADD CONSTRAINT cloud_auth_provider_configs_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE auth_custom_roles ADD CONSTRAINT cloud_auth_custom_roles_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE auth_one_time_codes ADD CONSTRAINT cloud_auth_one_time_codes_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE project_database_registry ADD CONSTRAINT cloud_project_database_registry_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE security_policies ADD CONSTRAINT cloud_security_policies_env_scope_fk FOREIGN KEY (environment_id,project_id) REFERENCES project_environments(id,project_id) ON DELETE CASCADE;
ALTER TABLE security_policies ADD CONSTRAINT cloud_policy_org_scope_fk FOREIGN KEY (project_id,organization_id) REFERENCES projects(id,organization_id) ON DELETE CASCADE;
