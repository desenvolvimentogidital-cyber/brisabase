#!/bin/sh
# Every container boot creates a new disposable local database and Redis.
set -eu
test "${BRISABASE_DISPOSABLE_LAB:-}" = true
test "${RENDER:-}" = true
test "${#LAB_TEST_PASSWORD}" -ge 24
test -n "${RENDER_EXTERNAL_URL:-}"
test -n "${RENDER_EXTERNAL_HOSTNAME:-}"
export NODE_ENV=production
export BRISABASE_TEST_MODE=false
export BRISABASE_DEPLOYMENT_MODE=self-hosted
# This focused harness does not represent the independent full Compose topology.
export BRISABASE_EXTERNAL_PROVIDER_PROFILE=legacy
export APP_URL="$RENDER_EXTERNAL_URL" API_URL="$RENDER_EXTERNAL_URL" CORS_ALLOWED_ORIGINS="$RENDER_EXTERNAL_URL"
export AUTH_WEBAUTHN_RP_ID="$RENDER_EXTERNAL_HOSTNAME" AUTH_WEBAUTHN_ORIGINS="$RENDER_EXTERNAL_URL"
export SMTP_ENABLED=false STORAGE_ENABLED=false BACKUP_ENABLED=false FUNCTIONS_ENABLED=false REALTIME_ENABLED=false ENTERPRISE_ENABLED=false BILLING_PROVIDER=disabled
export OBSERVABILITY_ENABLED=true DATABASE_SSL=false DATABASE_POOL_MIN=0 DATABASE_POOL_MAX=4 COOKIE_SECURE=true COOKIE_HTTP_ONLY=true COOKIE_SAME_SITE=lax
secret(){ node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"; }
export JWT_SECRET="$(secret)" AUTH_ENCRYPTION_KEY="$(secret)" ADMIN_BOOTSTRAP_TOKEN="$(secret)"
MIGRATION_PASSWORD="$(secret)"
RUNTIME_PASSWORD="$(secret)"
REDIS_PASSWORD="$(secret)"
PGDIR="$(mktemp -d /tmp/brisabase-lab-pg.XXXXXX)"
chown postgres:postgres "$PGDIR"
gosu postgres initdb -D "$PGDIR" --auth-local=peer --auth-host=scram-sha-256 --no-locale -E UTF8 >/dev/null
gosu postgres pg_ctl -D "$PGDIR" -l "$PGDIR/postgres.log" -o "-h 127.0.0.1 -p 5432 -c shared_buffers=24MB -c max_connections=16 -c work_mem=1MB -c maintenance_work_mem=16MB -c unix_socket_directories=/tmp" -w start >/dev/null
gosu postgres psql -h /tmp -U postgres -d postgres -v ON_ERROR_STOP=1 -v ownerpass="$MIGRATION_PASSWORD" -v runtimepass="$RUNTIME_PASSWORD" <<'SQL'
CREATE ROLE lab_migration LOGIN PASSWORD :'ownerpass' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE lab_runtime LOGIN PASSWORD :'runtimepass' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE lab OWNER lab_migration;
SQL
gosu postgres psql -h /tmp -U postgres -d lab -v ON_ERROR_STOP=1 <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO lab_runtime;
GRANT CONNECT ON DATABASE lab TO lab_runtime;
SQL
DATABASE_URL="postgresql://lab_migration:$MIGRATION_PASSWORD@127.0.0.1:5432/lab" BRISABASE_MIGRATION_RUNTIME_ROLE=lab_runtime node server/db/migrate.cjs
unset MIGRATION_PASSWORD DATABASE_MIGRATION_URL BRISABASE_MIGRATION_RUNTIME_ROLE
export DATABASE_URL="postgresql://lab_runtime:$RUNTIME_PASSWORD@127.0.0.1:5432/lab"
export BRISABASE_EXTERNAL_MIGRATIONS=true
# No public DB or Redis port. Redis config is written to a private temp file.
REDISDIR="$(mktemp -d /tmp/brisabase-lab-redis.XXXXXX)"
chmod 700 "$REDISDIR"
printf 'bind 127.0.0.1\nprotected-mode yes\nport 6379\nrequirepass %s\nmaxmemory 24mb\nmaxmemory-policy noeviction\nsave ""\nappendonly no\ndaemonize yes\npidfile %s/redis.pid\nlogfile %s/redis.log\ndir %s\n' "$REDIS_PASSWORD" "$REDISDIR" "$REDISDIR" "$REDISDIR" > "$REDISDIR/redis.conf"
chown -R redis:redis "$REDISDIR"
gosu redis redis-server "$REDISDIR/redis.conf"
export REDIS_URL="redis://:$REDIS_PASSWORD@127.0.0.1:6379"
unset RUNTIME_PASSWORD REDIS_PASSWORD
exec gosu labapp node --max-old-space-size=192 dist/lab-server.cjs
