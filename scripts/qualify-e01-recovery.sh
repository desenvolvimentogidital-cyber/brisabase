#!/usr/bin/env bash
set -euo pipefail
# Integration-only, destructive test: never point at a user stack.
test "${COMPOSE_PROJECT_NAME:-}" = brisabase-e01-disposable
test "${COMPOSE_FILE:-}" = docker-compose.local.yml:docker-compose.e01-isolated.yml
test "${BRISABASE_EXTERNAL_PROVIDER_PROFILE:-}" = independent
test "${BRISABASE_BACKUP_RESTORE_CERTIFIED:-}" = true
test "$(docker network inspect --format '{{.Internal}}' brisabase-e01-disposable_default)" = true
sql() { docker compose exec -T postgres psql -U brisabase -d brisabase -v ON_ERROR_STOP=1 "$@"; }
wait_ready() {
  for attempt in $(seq 1 90); do
    if docker compose exec -T brisabase node -e 'fetch("http://127.0.0.1:3000/health/required",{signal:AbortSignal.timeout(3000)}).then(async r=>{if(!r.ok||(await r.json()).status!=="healthy")process.exit(1)}).catch(()=>process.exit(1))'; then return 0; fi
    sleep 2
  done
  return 1
}
test "$(sql -tAc "SELECT count(*) FROM backup_recovery_drills")" = 0
test "$(sql -tAc "SELECT count(*) FROM enterprise_policies WHERE key='enforce_sso'")" = 0
docker compose exec -T brisabase sh -c 'cat > /tmp/e01-backup-persistence.cjs' < server/tests/e01-backup-persistence.test.cjs
# Retain the non-secret proof in the parent shell across the API restart.
# Quoted argument, never eval or a path; the Node test validates the shape.
proof="$(docker compose exec -T -e E01_DISPOSABLE_RECOVERY_TEST=true brisabase node /tmp/e01-backup-persistence.cjs before)"
test -n "$proof"
docker compose restart brisabase
wait_ready
docker compose exec -T -e E01_DISPOSABLE_RECOVERY_TEST=true brisabase node /tmp/e01-backup-persistence.cjs after "$proof"
unset proof
# Explicitly synthetic precondition, supported by the existing integration-only
# recovery guard. This row is NOT evidence that restoration has already passed.
# Actual restore must succeed below. Never change production certification.
cleanup() {
  sql -c "DELETE FROM backup_recovery_drills WHERE id='drill_e01_disposable_fixture' AND evidence->>'fixture'='true' AND evidence->>'disposable'='true'; DELETE FROM enterprise_policies WHERE organization_id='org_local_1' AND key='enforce_sso' AND value='true'::jsonb;" >/dev/null || true
}
trap cleanup EXIT
sql -c "INSERT INTO backup_recovery_drills(id,provider,status,evidence,started_at,completed_at,created_by) VALUES('drill_e01_disposable_fixture','local','passed','{\"fixture\":true,\"disposable\":true,\"source\":\"e01-recovery-exercise\"}'::jsonb,now(),now(),'e01-disposable-test');"
docker compose exec -T brisabase sh -c 'cat > /tmp/e01-restore-drill.ts' < server/tests/docker.restore-drill.test.ts
docker compose exec -T -e BRISABASE_RESTORE_DRILL=true -e BRISABASE_API_URL=http://127.0.0.1:3000 brisabase node --experimental-strip-types /tmp/e01-restore-drill.ts
sql -c "DELETE FROM backup_recovery_drills WHERE id='drill_e01_disposable_fixture';"
# Verify the real persisted mandatory SSO transition check, not just a mock.
docker compose stop brisabase
sql -c "INSERT INTO enterprise_policies(organization_id,key,value) VALUES('org_local_1','enforce_sso','true'::jsonb);"
docker compose run --rm --no-deps -T brisabase sh -ec '
  node dist/server/server.cjs >/tmp/e01-sso-preflight.log 2>&1 &
  pid=$!
  trap "kill $pid 2>/dev/null || true" EXIT
  for attempt in $(seq 1 30); do
    if grep -Fq "Independent profile activation refused: mandatory SSO exists" /tmp/e01-sso-preflight.log; then
      node -e "fetch(\"http://127.0.0.1:3000/health/required\",{signal:AbortSignal.timeout(1500)}).then(()=>process.exit(1)).catch(()=>process.exit(0))"
      echo "Mandatory SSO preflight refused startup; API did not listen."
      exit 0
    fi
    sleep 1
  done
  cat /tmp/e01-sso-preflight.log
  exit 1
'
test "$(sql -tAc "SELECT value::text FROM enterprise_policies WHERE organization_id='org_local_1' AND key='enforce_sso'")" = true
sql -c "DELETE FROM enterprise_policies WHERE organization_id='org_local_1' AND key='enforce_sso' AND value='true'::jsonb;"
docker compose start brisabase
wait_ready
test "$(sql -tAc "SELECT count(*) FROM backup_recovery_drills WHERE id='drill_e01_disposable_fixture'")" = 0
echo 'Disposable restoration and persisted SSO transition negative proof complete.'
