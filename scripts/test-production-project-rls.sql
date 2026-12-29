-- Prove PostgreSQL itself filters actual API/SQL-created tables after restore.
DO $proof$
DECLARE a text; b text; t text; r record; n integer; v text;
BEGIN
  SELECT registry.schema_name INTO STRICT a FROM project_database_registry registry JOIN projects p ON p.id=registry.project_id JOIN project_environments e ON e.id=registry.environment_id WHERE p.slug LIKE 'contract-a-%' AND e.type='production';
  SELECT registry.schema_name INTO STRICT b FROM project_database_registry registry JOIN projects p ON p.id=registry.project_id JOIN project_environments e ON e.id=registry.environment_id WHERE p.slug LIKE 'contract-b-%' AND e.type='production';
  FOR r IN SELECT c.relname AS name FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname=a AND c.relkind='r' AND (c.relname LIKE 'tenant_contract_%' OR c.relname LIKE 'sql_contract_%') LOOP
    t:=r.name;
    IF (SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname IN(a,b) AND c.relname=t AND c.relrowsecurity AND c.relforcerowsecurity AND EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='__brisabase_project_scope' AND NOT p.polpermissive))<>2 THEN RAISE EXCEPTION 'Actual project table guard missing'; END IF;
    PERFORM set_config('brisabase.project_schema','',true);
    EXECUTE format('SELECT count(*) FROM %I.%I',a,t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'Unscoped project read'; END IF;
    PERFORM set_config('brisabase.project_schema',a,true);
    EXECUTE format('SELECT tenant FROM %I.%I',a,t) INTO STRICT v;
    IF v<>'A' THEN RAISE EXCEPTION 'Restored data incorrect'; END IF;
    EXECUTE format('SELECT count(*) FROM %I.%I',b,t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'Foreign project read'; END IF;
    EXECUTE format('UPDATE %I.%I SET tenant=''bad''',b,t);
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>0 THEN RAISE EXCEPTION 'Foreign project update'; END IF;
    BEGIN
      EXECUTE format('INSERT INTO %I.%I(id,tenant) VALUES(''probe'',''bad'')',b,t);
      RAISE EXCEPTION 'Foreign project insert';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    PERFORM set_config('brisabase.project_schema',b,true);
    EXECUTE format('SELECT tenant FROM %I.%I',b,t) INTO STRICT v;
    IF v<>'B' THEN RAISE EXCEPTION 'Foreign project changed'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname=a AND c.relkind='r' AND (c.relname LIKE 'tenant_contract_%' OR c.relname LIKE 'sql_contract_%'))<>2 THEN RAISE EXCEPTION 'Expected two restored project tables'; END IF;
END
$proof$;
DO $proof$
DECLARE r record; n integer;
BEGIN
  FOR r IN SELECT ns.nspname AS schema_name,c.relname AS name FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname LIKE 'bb_%' AND c.relkind='r' AND (c.relname LIKE 'tenant_contract_%' OR c.relname LIKE 'sql_contract_%') LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I',r.schema_name,r.name) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'Project transaction scope leaked'; END IF;
  END LOOP;
  RAISE NOTICE 'Real restored project tables: forced RLS, cross-scope DML denial and transaction-local isolation: PASS';
END
$proof$;
