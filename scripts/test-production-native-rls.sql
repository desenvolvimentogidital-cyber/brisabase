-- Executed using the real application login against the full production stack.
DO $proof$
DECLARE a record; b record; alt record; n integer;
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN RAISE EXCEPTION 'Unsafe runtime role'; END IF;
  IF has_schema_privilege(current_user,'public','CREATE') OR has_table_privilege(current_user,'public.brisabase_schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Runtime DDL/history privilege'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relname='auth_provider_configs' AND c.relrowsecurity AND c.relforcerowsecurity AND NOT pg_has_role(current_user,c.relowner,'MEMBER')) THEN RAISE EXCEPTION 'Native RLS ownership policy missing'; END IF;
  SELECT p.id AS project_id,e.id AS environment_id INTO STRICT a FROM projects p JOIN project_environments e ON e.project_id=p.id WHERE p.slug LIKE 'contract-a-%' AND e.type='production';
  SELECT p.id AS project_id,e.id AS environment_id INTO STRICT b FROM projects p JOIN project_environments e ON e.project_id=p.id WHERE p.slug LIKE 'contract-b-%' AND e.type='production';
  SELECT p.id AS project_id,e.id AS environment_id INTO alt FROM projects p JOIN project_environments e ON e.project_id=p.id WHERE p.id=a.project_id AND e.id<>a.environment_id AND e.id=(SELECT id FROM project_environments WHERE project_id=p.id AND id<>a.environment_id LIMIT 1);
  IF EXISTS(SELECT 1 FROM auth_provider_configs) THEN RAISE EXCEPTION 'Unscoped RLS read'; END IF;
  PERFORM set_config('brisabase.auth_project_id',a.project_id,true);
  PERFORM set_config('brisabase.auth_environment_id',a.environment_id,true);
  IF NOT EXISTS(SELECT 1 FROM auth_provider_configs WHERE provider='google' AND client_secret_encrypted IS NOT NULL) OR EXISTS(SELECT 1 FROM auth_provider_configs WHERE project_id<>a.project_id OR environment_id<>a.environment_id) THEN RAISE EXCEPTION 'Scope A is not isolated'; END IF;
  UPDATE auth_provider_configs SET enabled=false WHERE project_id=b.project_id;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Foreign update permitted'; END IF;
  BEGIN
    INSERT INTO auth_provider_configs(project_id,environment_id,provider,name,redirect_url) VALUES(b.project_id,b.environment_id,'native_rls_probe','probe','https://invalid.example');
    RAISE EXCEPTION 'Foreign insert permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('brisabase.auth_project_id',b.project_id,true);
  PERFORM set_config('brisabase.auth_environment_id',b.environment_id,true);
  IF NOT EXISTS(SELECT 1 FROM auth_provider_configs WHERE provider='google') OR EXISTS(SELECT 1 FROM auth_provider_configs WHERE project_id<>b.project_id OR environment_id<>b.environment_id OR client_secret_encrypted IS NOT NULL) THEN RAISE EXCEPTION 'Scope B is not isolated'; END IF;
  PERFORM set_config('brisabase.auth_project_id',a.project_id,true);
  PERFORM set_config('brisabase.auth_environment_id',alt.environment_id,true);
  IF EXISTS(SELECT 1 FROM auth_provider_configs WHERE environment_id<>alt.environment_id OR client_secret_encrypted IS NOT NULL) THEN RAISE EXCEPTION 'Environment scope leak'; END IF;
END
$proof$;
DO $proof$
BEGIN
  IF EXISTS(SELECT 1 FROM auth_provider_configs) THEN RAISE EXCEPTION 'Transaction-local RLS scope leaked'; END IF;
  RAISE NOTICE 'Full production stack: distinct non-owner runtime, native OAuth RLS, cross-tenant write denial and transaction scope reset: PASS';
END
$proof$;
