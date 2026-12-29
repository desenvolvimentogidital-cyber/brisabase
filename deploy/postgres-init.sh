#!/bin/sh
set -eu

: "${DATABASE_APP_USER:?DATABASE_APP_USER is required}"
: "${DATABASE_APP_PASSWORD:?DATABASE_APP_PASSWORD is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"

# Fresh-volume opt-in. Never transfer ownership of an existing deployment.
if [ "${BRISABASE_SEPARATE_DATABASE_ROLES:-false}" = true ]; then
  : "${DATABASE_MIGRATION_USER:?DATABASE_MIGRATION_USER is required}"
  : "${DATABASE_MIGRATION_PASSWORD:?DATABASE_MIGRATION_PASSWORD is required}"
  if [ "$DATABASE_MIGRATION_USER" = "$DATABASE_APP_USER" ] || [ "$DATABASE_MIGRATION_USER" = "$POSTGRES_USER" ] || [ "$DATABASE_APP_USER" = "$POSTGRES_USER" ] || [ "$DATABASE_MIGRATION_PASSWORD" = "$DATABASE_APP_PASSWORD" ] || [ "$DATABASE_MIGRATION_PASSWORD" = "$POSTGRES_PASSWORD" ] || [ "$DATABASE_APP_PASSWORD" = "$POSTGRES_PASSWORD" ]; then
    echo 'Database roles and passwords must be distinct.' >&2
    exit 1
  fi
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    --set=app_user="$DATABASE_APP_USER" --set=app_password="$DATABASE_APP_PASSWORD" \
    --set=migration_user="$DATABASE_MIGRATION_USER" --set=migration_password="$DATABASE_MIGRATION_PASSWORD" <<'SQL'
BEGIN;
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'migration_user', :'migration_password') \gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'app_user', :'app_password') \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', current_database(), :'migration_user') \gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user') \gexec
SELECT format('GRANT CONNECT, CREATE ON DATABASE %I TO %I', current_database(), :'app_user') \gexec
COMMIT;
SQL
else

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_user="$DATABASE_APP_USER" --set=app_password="$DATABASE_APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'app_user', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'app_user', :'app_password') \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', current_database(), :'app_user') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_user') \gexec
SQL
fi
