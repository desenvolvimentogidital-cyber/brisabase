#!/usr/bin/env bash
# Physical PostgreSQL recovery proof ONLY. Never target an existing database.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${BRISABASE_DISPOSABLE_PITR_TEST:-}" = true
test "${GITHUB_REPOSITORY:-}" = 'desenvolvimentogidital-cyber/brisabase'
image=postgres:16.10-alpine
suffix="$(cat /proc/sys/kernel/random/uuid)"
prefix="e02-pitr-$suffix"
source_id=""
target_id=""
granular_id=""
volumes=()
cleanup(){
  if test -n "$granular_id"; then docker rm -f "$granular_id" >/dev/null || true; fi
  if test -n "$target_id"; then docker rm -f "$target_id" >/dev/null || true; fi
  if test -n "$source_id"; then docker rm -f "$source_id" >/dev/null || true; fi
  for volume in "${volumes[@]}"; do docker volume rm "$volume" >/dev/null || true; done
}
trap cleanup EXIT
for kind in source archive restored granular; do
  name="$prefix-$kind"
  if docker volume inspect "$name" >/dev/null 2>&1; then echo 'Unexpected existing volume'; exit 1; fi
  docker volume create --label brisabase.disposable=e02-pitr "$name" >/dev/null
  volumes+=("$name")
done
docker pull "$image"
source_id="$(docker run -d --name "$prefix-source" --network none --label brisabase.disposable=e02-pitr \
  -e POSTGRES_PASSWORD=e02-disposable-fixture-only \
  -v "$prefix-source:/var/lib/postgresql/data" -v "$prefix-archive:/archive" -v "$prefix-restored:/restore" \
  "$image" -c listen_addresses='' -c wal_level=replica -c archive_mode=on \
  -c 'archive_command=if test -f /archive/%f; then cmp %p /archive/%f; else cp %p /archive/%f.tmp && mv /archive/%f.tmp /archive/%f; fi' )"
docker exec -u 0 "$source_id" chown postgres:postgres /archive /restore
sql(){ docker exec -u postgres "$1" psql -X -v ON_ERROR_STOP=1 -At -d postgres -c "$2"; }
ready=0
for i in $(seq 1 90); do
  if test "$(sql "$source_id" "SHOW archive_mode" 2>/dev/null || true)" = on; then
    # Entry point temporarily runs postgres during initialization. Wait for final PID 1.
    if docker exec "$source_id" sh -c 'test "$(cat /proc/1/comm)" = postgres'; then ready=1;break;fi
  fi
  sleep 1
done
test "$ready" = 1
sql "$source_id" "CREATE TABLE e02_pitr_proof(id integer PRIMARY KEY, value text); INSERT INTO e02_pitr_proof VALUES(1,'base'); CREATE TABLE e02_unselected(id integer PRIMARY KEY); INSERT INTO e02_unselected VALUES(7);"
docker exec -u postgres "$source_id" pg_basebackup -D /restore -X stream -c fast -U postgres -h /var/run/postgresql
docker exec -u postgres "$source_id" pg_verifybackup /restore
sql "$source_id" "INSERT INTO e02_pitr_proof VALUES(2,'recover-me');"
target="$(sql "$source_id" "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US') || '+00';")"
[[ "$target" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}\ [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}\+00$ ]]
sleep 1
sql "$source_id" "INSERT INTO e02_pitr_proof VALUES(3,'after-target');"
segment="$(sql "$source_id" "SELECT pg_walfile_name(pg_current_wal_lsn());")"
[[ "$segment" =~ ^[A-F0-9]{24}$ ]]
sql "$source_id" "SELECT pg_switch_wal();"
archived=0
for i in $(seq 1 90); do
  if docker exec "$source_id" test -s "/archive/$segment"; then archived=1;break;fi
  sleep 1
done
test "$archived" = 1
test "$(sql "$source_id" "SELECT string_agg(value,',' ORDER BY id) FROM e02_pitr_proof;")" = 'base,recover-me,after-target'
docker exec -u postgres "$source_id" touch /restore/recovery.signal
# Stop the original database before mounting the base backup on its own target.
# Its volume is never mounted on the restored container.
docker stop "$source_id" >/dev/null
target_id="$(docker run -d --name "$prefix-target" --network none --label brisabase.disposable=e02-pitr \
  -v "$prefix-restored:/var/lib/postgresql/data" -v "$prefix-archive:/archive:ro" \
  "$image" -c listen_addresses='' -c archive_mode=off -c "restore_command=cp /archive/%f %p" \
  -c "recovery_target_time=$target" -c recovery_target_action=promote -c recovery_target_timeline=current)"
recovered=0
for i in $(seq 1 120); do
  if test "$(sql "$target_id" "SELECT pg_is_in_recovery();" 2>/dev/null || true)" = f; then recovered=1;break;fi
  if test "$(docker inspect -f '{{.State.Running}}' "$target_id")" != true; then docker logs "$target_id";exit 1;fi
  sleep 1
done
if test "$recovered" != 1; then docker logs "$target_id";exit 1;fi
test "$(sql "$target_id" "SELECT string_agg(value,',' ORDER BY id) FROM e02_pitr_proof;")" = 'base,recover-me'
test "$(sql "$target_id" "SELECT count(*) FROM e02_pitr_proof WHERE id=3;")" = 0
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$target_id")" = none
printf 'E02 local PostgreSQL PITR: verified physical base, archived WAL, timestamp %s, two target rows restored and later row absent; original volume not mounted: PASS\n' "$target"

# Export exactly the chosen fixture table from recovered cluster into a fourth
# fresh volume. No source volume or archive is mounted in the extraction target.
granular_id="$(docker run -d --name "$prefix-granular" --network none --label brisabase.disposable=e02-pitr \
  -e POSTGRES_PASSWORD=e02-disposable-fixture-only \
  -v "$prefix-granular:/var/lib/postgresql/data" "$image" -c listen_addresses='')"
ready=0
for i in $(seq 1 90); do
  if test "$(sql "$granular_id" "SELECT 1;" 2>/dev/null || true)" = 1 && docker exec "$granular_id" sh -c 'test "$(cat /proc/1/comm)" = postgres'; then ready=1;break;fi
  sleep 1
done
test "$ready" = 1
sql "$granular_id" "CREATE TABLE e02_unselected(id integer PRIMARY KEY); INSERT INTO e02_unselected VALUES(99);"
docker exec -u postgres "$target_id" pg_dump -d postgres --table=public.e02_pitr_proof --no-owner --no-privileges | docker exec -i -u postgres "$granular_id" psql -X -v ON_ERROR_STOP=1 -1 -d postgres >/dev/null
test "$(sql "$granular_id" "SELECT string_agg(value,',' ORDER BY id) FROM e02_pitr_proof;")" = 'base,recover-me'
test "$(sql "$granular_id" "SELECT id FROM e02_unselected;")" = 99
test "$(sql "$target_id" "SELECT id FROM e02_unselected;")" = 7
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$granular_id")" = none
printf '%s\n' 'E02 granular PostgreSQL extraction: only selected table imported; unrelated table unchanged; fresh isolated volume: PASS'
