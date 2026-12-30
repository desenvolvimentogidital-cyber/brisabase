#!/usr/bin/env bash
set -Eeuo pipefail
# Explicitly opt in to a wholly disposable drill. No existing volumes, database URLs or credentials.
[[ "${BRISABASE_DISPOSABLE_BACKUP_DRILL:-}" == true ]] || { echo 'Disposable drill opt-in required' >&2; exit 1; }
image=rustfs/rustfs:1.0.7@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c
pg_image=postgres:16.10-alpine
prefix="bb-replica-ci-$RANDOM-$BASHPID"
scratch="$(mktemp -d)"
chmod 700 "$scratch"
containers=()
volumes=()
cleanup() {
  local status=$?
  trap - EXIT
  for container in "${containers[@]}"; do docker rm -fv "$container" >/dev/null 2>&1 || true; done
  for volume in "${volumes[@]}"; do docker volume rm "$volume" >/dev/null 2>&1 || true; done
  rm -rf -- "$scratch"
  exit "$status"
}
trap cleanup EXIT
secret() { node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'; }
export BACKUP_ENCRYPTION_KEY="$(secret)"
export DRILL_PRIMARY_SECRET="$(secret)" DRILL_REPLICA_SECRET="$(secret)" DRILL_TARGET_SECRET="$(secret)"
export DRILL_PRIMARY_USER=fixture-primary DRILL_REPLICA_USER=fixture-replica DRILL_TARGET_USER=fixture-target
start_s3() {
  local role=$1 user=$2 password=$3 bucket=$4
  local name="$prefix-$role" volume="$prefix-$role-data" logs="$prefix-$role-logs" address
  local root_secret; root_secret="$(secret)"
  containers+=("$name"); volumes+=("$volume" "$logs")
  docker volume create "$volume" >/dev/null
  docker volume create "$logs" >/dev/null
  docker run --rm --user 0 --entrypoint /bin/sh -v "$volume:/data" -v "$logs:/logs" "$image" -ec 'chown -R 10001:10001 /data /logs'
  docker run -d --name "$name" -p 127.0.0.1::9000 --stop-timeout 60 --security-opt no-new-privileges:true \
    -v "$volume:/data" -v "$logs:/logs" -e RUSTFS_VOLUMES=/data -e RUSTFS_ADDRESS=0.0.0.0:9000 \
    -e RUSTFS_CONSOLE_ENABLE=false -e RUSTFS_OBS_LOG_DIRECTORY=/logs \
    -e RUSTFS_ACCESS_KEY=fixture-root -e "RUSTFS_SECRET_KEY=$root_secret" "$image" >/dev/null
  address="$(docker port "$name" 9000/tcp | head -1)"
  [[ "$address" == 127.0.0.1:* ]]
  for attempt in $(seq 1 90); do
    if curl -fsS --max-time 2 "http://$address/health/ready" >/dev/null 2>&1; then break; fi
    sleep 2
  done
  curl -fsS --max-time 5 "http://$address/health/ready" >/dev/null
  docker exec "$name" rc alias set ci http://127.0.0.1:9000 fixture-root "$root_secret" >/dev/null
  docker exec "$name" rc mb "ci/$bucket"
  printf '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetBucketLocation","s3:ListBucket"],"Resource":["arn:aws:s3:::%s"]},{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject"],"Resource":["arn:aws:s3:::%s/*"]}]}' "$bucket" "$bucket" |
    docker exec -i "$name" sh -c 'umask 077; cat >/tmp/fixture-policy.json'
  docker exec "$name" rc admin policy create ci fixture-policy /tmp/fixture-policy.json >/dev/null
  docker exec "$name" rc admin user add ci "$user" "$password" >/dev/null
  docker exec "$name" rc admin policy attach ci fixture-policy --user "$user" >/dev/null
  printf -v "DRILL_${role^^}_ENDPOINT" '%s' "http://$address"
  export "DRILL_${role^^}_ENDPOINT"
}
start_pg() {
  local name="$prefix-$1" volume="$prefix-$1-data"
  containers+=("$name"); volumes+=("$volume")
  docker volume create "$volume" >/dev/null
  docker run -d --name "$name" --network none -v "$volume:/var/lib/postgresql/data" \
    -e POSTGRES_DB=fixture -e POSTGRES_USER=fixture_owner -e "POSTGRES_PASSWORD=$(secret)" "$pg_image" >/dev/null
  for attempt in $(seq 1 60); do
    if docker exec "$name" pg_isready -h 127.0.0.1 -U fixture_owner -d fixture >/dev/null 2>&1; then break; fi
    sleep 2
  done
  docker exec "$name" pg_isready -h 127.0.0.1 -U fixture_owner -d fixture
}
docker pull "$image"
docker pull "$pg_image"
docker image inspect --format '{{json .RepoDigests}}' "$image" "$pg_image"
start_s3 primary "$DRILL_PRIMARY_USER" "$DRILL_PRIMARY_SECRET" primary-fixtures
start_s3 replica "$DRILL_REPLICA_USER" "$DRILL_REPLICA_SECRET" replica-fixtures
start_s3 target "$DRILL_TARGET_USER" "$DRILL_TARGET_SECRET" target-fixtures
start_pg source-pg
start_pg target-pg
# Verify durable claim semantics against a real disposable PostgreSQL, with independent sessions.
docker exec -i "$prefix-target-pg" psql -v ON_ERROR_STOP=1 -U fixture_owner -d fixture <server/db/migrations/034_cloud_backup_operation_locks.sql
claim_sql="INSERT INTO public.backup_operation_locks(organization_id,project_id,environment_id,token,operation) VALUES ('org','proj','env','00000000-0000-4000-8000-000000000001','restore') ON CONFLICT (organization_id,project_id,environment_id) DO NOTHING RETURNING token"
test "$(docker exec "$prefix-target-pg" psql -qAt -v ON_ERROR_STOP=1 -U fixture_owner -d fixture -c "$claim_sql")" = '00000000-0000-4000-8000-000000000001'
test -z "$(docker exec "$prefix-target-pg" psql -qAt -v ON_ERROR_STOP=1 -U fixture_owner -d fixture -c "${claim_sql/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002}")"
test -z "$(docker exec "$prefix-target-pg" psql -qAt -v ON_ERROR_STOP=1 -U fixture_owner -d fixture -c "DELETE FROM public.backup_operation_locks WHERE organization_id='org' AND project_id='proj' AND environment_id='env' AND token='00000000-0000-4000-8000-000000000002' RETURNING token")"
test "$(docker exec "$prefix-target-pg" psql -qAt -v ON_ERROR_STOP=1 -U fixture_owner -d fixture -c "DELETE FROM public.backup_operation_locks WHERE organization_id='org' AND project_id='proj' AND environment_id='env' AND token='00000000-0000-4000-8000-000000000001' RETURNING token")" = '00000000-0000-4000-8000-000000000001'
echo 'Backup durable operation claim: separate PostgreSQL sessions, conflict and owner-only release PASS'
docker exec "$prefix-source-pg" psql -v ON_ERROR_STOP=1 -U fixture_owner -d fixture -c "CREATE TABLE proof (id integer primary key, value text not null); INSERT INTO proof VALUES (1,'replica-recovery-proof');"
docker exec "$prefix-source-pg" pg_dump -U fixture_owner -d fixture -Fc >"$scratch/source.dump"
export DRILL_DIR="$scratch"
node --import tsx server/tests/backup-replica-drill.test.ts capture
# Only stop the containers created by this invocation; never touch existing stacks.
docker stop --timeout 60 "$prefix-primary" "$prefix-source-pg" >/dev/null
for name in "$prefix-primary" "$prefix-source-pg"; do
  test "$(docker inspect --format '{{.State.Running}}' "$name")" = false
done
export DRILL_LOSS_MS="$(node -e 'console.log(Date.now())')"
node --import tsx server/tests/backup-replica-drill.test.ts recover
test "$(docker exec "$prefix-target-pg" psql -At -U fixture_owner -d fixture -c "SELECT to_regclass('public.proof') IS NULL")" = t
docker exec -i "$prefix-target-pg" pg_restore --exit-on-error --no-owner --no-privileges -U fixture_owner -d fixture <"$scratch/restored.dump"
test "$(docker exec "$prefix-target-pg" psql -At -U fixture_owner -d fixture -c 'SELECT id || chr(58) || value FROM proof')" = '1:replica-recovery-proof'
node --import tsx server/tests/backup-replica-drill.test.ts evidence
