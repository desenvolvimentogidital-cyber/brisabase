#!/usr/bin/env bash
set -Eeuo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCAL_PROJECT="brisabase-release-local"
PRODUCTION_PROJECT="brisabase-release-production"
LOCAL_COMPOSE=(docker compose --project-name "$LOCAL_PROJECT" -f docker-compose.local.yml)
PRODUCTION_ENV=""
STORAGE_RESTART_FIXTURE=""
PRODUCTION_COMPOSE=()
LOCAL_STARTED=false
PRODUCTION_STARTED=false
RT_PEER_CONTAINER=""
SCAN_PROOF_CONTAINER=""
SCAN_PROOF_DIR=""

cd "$PROJECT_ROOT"
mkdir -p artifacts test-results
VALIDATION_TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
VALIDATION_LOG="$PROJECT_ROOT/test-results/release-validation-$VALIDATION_TIMESTAMP.log"
exec > >(tee "$VALIDATION_LOG") 2>&1

cleanup() {
  local exit_code=$?
  set +e
  if [[ -n "$RT_PEER_CONTAINER" ]]; then docker rm -f "$RT_PEER_CONTAINER" >/dev/null 2>&1; fi
  if [[ -n "$SCAN_PROOF_CONTAINER" ]]; then docker rm -f "$SCAN_PROOF_CONTAINER" >/dev/null 2>&1; fi
  if [[ -n "$SCAN_PROOF_DIR" ]]; then rm -rf -- "$SCAN_PROOF_DIR"; fi
  if [[ "$PRODUCTION_STARTED" == "true" && ${#PRODUCTION_COMPOSE[@]} -gt 0 ]]; then
    if [[ $exit_code -ne 0 ]]; then
      # Capture only container state/exit/OOM/restarts, not environment,
      # application logs or fixture credentials in the release evidence.
      "${PRODUCTION_COMPOSE[@]}" ps --all
      for service in brisabase minio postgres redis; do
        cid="$("${PRODUCTION_COMPOSE[@]}" ps --all --quiet "$service")"
        if [[ -n "$cid" ]]; then
          docker inspect --format 'container={{.Name}} status={{.State.Status}} oom={{.State.OOMKilled}} exit={{.State.ExitCode}} restarts={{.RestartCount}}' "$cid"
        fi
      done
    fi
    "${PRODUCTION_COMPOSE[@]}" down --volumes --remove-orphans
  fi
  if [[ "$LOCAL_STARTED" == "true" ]]; then
    "${LOCAL_COMPOSE[@]}" down --volumes --remove-orphans
  fi
  if [[ -n "$STORAGE_RESTART_FIXTURE" ]]; then rm -f -- "$STORAGE_RESTART_FIXTURE"; fi
  if [[ -n "$PRODUCTION_ENV" && -f "$PRODUCTION_ENV" ]]; then
    rm -f -- "$PRODUCTION_ENV"
  fi
  if [[ $exit_code -eq 0 ]]; then
    printf '\nBrisaBase release gates: PASSOU\nLog: %s\n' "$VALIDATION_LOG"
  else
    printf '\nBrisaBase release gates: FALHOU (exit %s)\nLog: %s\n' "$exit_code" "$VALIDATION_LOG"
  fi
  exit "$exit_code"
}
trap cleanup EXIT INT TERM

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    printf 'Comando obrigatório não encontrado: %s\n' "$1" >&2
    exit 127
  fi
}

assert_disposable_project() {
  case "$1" in
    brisabase-release-local|brisabase-release-production) ;;
    *)
      printf "Recusando limpeza destrutiva para projeto Compose não descartável: %s\n" "$1" >&2
      exit 1
      ;;
  esac
}

wait_for_readiness() {
  local url=$1
  local attempts=$2
  local label=$3
  for _ in $(seq 1 "$attempts"); do
    if curl --fail --silent --show-error "$url" >/dev/null 2>&1; then
      printf '%s pronto em %s\n' "$label" "$url"
      return 0
    fi
    sleep 2
  done
  printf 'Timeout aguardando %s em %s\n' "$label" "$url" >&2
  return 1
}

available_loopback_port() {
  node -e "const net=require('node:net'); const server=net.createServer(); server.listen(0,'127.0.0.1',()=>{console.log(server.address().port); server.close();});"
}

for command_name in docker node npm curl; do
  require_command "$command_name"
done
docker version
docker compose version

LOCAL_API_PORT="$(available_loopback_port)"
LOCAL_API_URL="http://127.0.0.1:$LOCAL_API_PORT"
export BRISABASE_PORT="$LOCAL_API_PORT"
export BRISABASE_POSTGRES_PORT="$(available_loopback_port)"
export BRISABASE_REDIS_PORT="$(available_loopback_port)"
export BRISABASE_MINIO_PORT="$(available_loopback_port)"
export BRISABASE_MINIO_CONSOLE_PORT="$(available_loopback_port)"
export BRISABASE_SMTP_PORT="$(available_loopback_port)"
export BRISABASE_MAILPIT_PORT="$(available_loopback_port)"
export BRISABASE_CORS_ALLOWED_ORIGIN="$LOCAL_API_URL"
export BRISABASE_PUBLIC_URL="$LOCAL_API_URL"
# localhost is the actual RP ID used by Chromium WebAuthn; the prior
# software fixture also requires the numeric-loopback API origin.
export BRISABASE_WEBAUTHN_ORIGINS="$LOCAL_API_URL,http://localhost:$LOCAL_API_PORT"
export BRISABASE_E02_BROWSER_PASSKEY=true
export BRISABASE_WEBAUTHN_RP_ID=localhost
export BRISABASE_PASSKEY_LAB_ENABLED=true
export BRISABASE_REALTIME_PUBLIC_URL="ws://127.0.0.1:$LOCAL_API_PORT/realtime/v1/websocket"
export ADMIN_UI_URL="$LOCAL_API_URL"
export BRISABASE_API_URL="$LOCAL_API_URL"
# Explicit opt-in only for this disposable local release stack. The Compose
# file defaults BACKUP_RESTORE_CERTIFIED to false outside this gate.
export BRISABASE_BACKUP_RESTORE_CERTIFIED=true

printf '\n[1/8] Instalação limpa e gates sem containers\n'
npm ci
npm run release:manifest:verify
npm run release:evidence
node scripts/generate-sbom.cjs --output artifacts/brisabase.cdx.json
npm audit --audit-level=low
npm audit --omit=dev --audit-level=low
npm run test:ci

printf '\n[2/8] Validação e inicialização da stack real local\n'
"${LOCAL_COMPOSE[@]}" config >/dev/null
# A prior interrupted run may leave named volumes behind. Reset only the fixed
# disposable certification project so the database is fresh on every run.
assert_disposable_project "$LOCAL_PROJECT"
"${LOCAL_COMPOSE[@]}" down --volumes --remove-orphans
LOCAL_STARTED=true
if ! COMPOSE_PROJECT_NAME="$LOCAL_PROJECT" "${LOCAL_COMPOSE[@]}" up --detach --build; then
  "${LOCAL_COMPOSE[@]}" ps --all
  "${LOCAL_COMPOSE[@]}" logs --no-color
  exit 1
fi
if ! wait_for_readiness "$LOCAL_API_URL/health/required" 90 'stack local'; then
  "${LOCAL_COMPOSE[@]}" logs brisabase
  exit 1
fi

printf '\n[3/8] Integração multi-tenant e carga concorrente\n'
BRISABASE_REAL_E2E=true \
BRISABASE_DISPOSABLE_ENROLLMENT_EXPIRY_TEST=true \
ADMIN_BOOTSTRAP_TOKEN=local-bootstrap-token-for-isolated-e2e-only-2026 \
npm run test:docker
BRISABASE_DISPOSABLE_DATABASE_ROLES=true node --import tsx server/tests/database-role-separation.integration.test.ts
BRISABASE_E02_DISPOSABLE_SAML=true node --import tsx server/tests/e02-saml-gateway.integration.test.ts
BRISABASE_E02_DISPOSABLE_OIDC=true node --import tsx server/tests/e02-oidc-router.integration.test.ts
BRISABASE_E02_DISPOSABLE_LOCAL_OIDC=true node --import tsx server/tests/e02-local-oidc.integration.test.ts
BRISABASE_LOAD_SMOKE=true \
ADMIN_BOOTSTRAP_TOKEN=local-bootstrap-token-for-isolated-e2e-only-2026 \
npm run test:docker:load
BRISABASE_CLOUD09_DISPOSABLE=true node --import tsx server/tests/cloud09-mixed.integration.test.ts
BRISABASE_CLOUD09_DISPOSABLE=true node server/tests/cloud09-upgrade.integration.cjs

printf '\n[4/8] Restore destrutivo e persistência após restart\n'
COMPOSE_PROJECT_NAME="$LOCAL_PROJECT" node scripts/prepare-local-recovery-certification.cjs
BRISABASE_RESTORE_DRILL=true \
ADMIN_BOOTSTRAP_TOKEN=local-bootstrap-token-for-isolated-e2e-only-2026 \
npm run test:docker:restore
COMPOSE_PROJECT_NAME="$LOCAL_PROJECT" \
BRISABASE_REAL_RESTART_E2E=true \
ADMIN_BOOTSTRAP_TOKEN=local-bootstrap-token-for-isolated-e2e-only-2026 \
npm run test:docker:restart

printf '\n[5/8] Navegador contra o control plane real\n'
npx playwright install --with-deps chromium
BRISABASE_E02_DISPOSABLE_KEYCLOAK=true node --import tsx server/tests/e02-keycloak.integration.test.ts
ADMIN_BOOTSTRAP_TOKEN=local-bootstrap-token-for-isolated-e2e-only-2026 \
npm run test:browser

"${LOCAL_COMPOSE[@]}" down --volumes --remove-orphans
LOCAL_STARTED=false
unset BRISABASE_REAL_E2E BRISABASE_LOAD_SMOKE BRISABASE_RESTORE_DRILL BRISABASE_REAL_RESTART_E2E BRISABASE_TEST_RATE_LIMIT BRISABASE_API_URL BRISABASE_BACKUP_RESTORE_CERTIFIED ADMIN_UI_URL ADMIN_BOOTSTRAP_TOKEN

printf '\n[6/8] Imagens imutáveis e contrato de configuração de produção\n'
PRODUCTION_API_PORT="$(available_loopback_port)"
PRODUCTION_API_URL="http://127.0.0.1:$PRODUCTION_API_PORT"
export BRISABASE_HOMOLOGATION_PORT="$PRODUCTION_API_PORT"
PRODUCTION_ENV="$(mktemp "$PROJECT_ROOT/.env.homologation.validation.XXXXXX")"
sed "s|^BRISABASE_ENV_FILE=.*$|BRISABASE_ENV_FILE=$PRODUCTION_ENV|" .env.homologation.example > "$PRODUCTION_ENV"
node scripts/lock-container-images.cjs >> "$PRODUCTION_ENV"
node scripts/validate-production-env.cjs "$PRODUCTION_ENV"
# Explicit restore certification precondition in the fixed disposable stack only.
sed -i '/^BACKUP_RESTORE_CERTIFIED=/d' "$PRODUCTION_ENV"
printf '\nBACKUP_RESTORE_CERTIFIED=true\n' >> "$PRODUCTION_ENV"
# Generate a disposable distinct migration credential; do not commit or print it.
printf '\nDATABASE_MIGRATION_USER=brisabase_migrator\nDATABASE_MIGRATION_PASSWORD=%s\n' "$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")" >> "$PRODUCTION_ENV"
# Fixed isolated fixture cap: includes both staged and final bytes.
printf '\nBRISABASE_STORAGE_PHYSICAL_CAP_BYTES=268435456\nBRISABASE_STORAGE_ORPHAN_GRACE_SECONDS=0\n' >> "$PRODUCTION_ENV"
STORAGE_RESTART_FIXTURE="$(mktemp)"
PRODUCTION_COMPOSE=(docker compose --project-name "$PRODUCTION_PROJECT" --env-file "$PRODUCTION_ENV" -f docker-compose.production.yml -f docker-compose.database-roles.yml -f docker-compose.homologation.yml)
PRODUCTION_IMAGES="$("${PRODUCTION_COMPOSE[@]}" config --images)"
printf '%s\n' "$PRODUCTION_IMAGES"
printf '%s\n' "$PRODUCTION_IMAGES" > artifacts/container-images.txt
if [[ "$(grep -c '@sha256:' <<< "$PRODUCTION_IMAGES")" -lt 5 ]]; then
  printf 'O contrato exige pelo menos cinco imagens de serviço fixadas por digest.\n' >&2
  exit 1
fi
"${PRODUCTION_COMPOSE[@]}" config | grep -E 'NODE_(BUILD|RUNTIME)_IMAGE: .*@sha256:'

printf '\n[7/8] Imagem final, role PostgreSQL sem privilégios e comportamento de produção\n'
assert_disposable_project "$PRODUCTION_PROJECT"
"${PRODUCTION_COMPOSE[@]}" down --volumes --remove-orphans
PRODUCTION_STARTED=true
if ! "${PRODUCTION_COMPOSE[@]}" build brisabase functions-executor || ! "${PRODUCTION_COMPOSE[@]}" up --detach postgres redis minio minio-init mailpit brisabase; then
  "${PRODUCTION_COMPOSE[@]}" ps --all
  "${PRODUCTION_COMPOSE[@]}" logs --no-color
  exit 1
fi
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'stack de produção'; then
  "${PRODUCTION_COMPOSE[@]}" logs brisabase
  exit 1
fi
ROLE_FLAGS="$("${PRODUCTION_COMPOSE[@]}" exec -T postgres psql -U brisabase_admin -d brisabase -tAc "SELECT concat(CASE WHEN rolsuper THEN 'true' ELSE 'false' END,':',CASE WHEN rolcreatedb THEN 'true' ELSE 'false' END,':',CASE WHEN rolcreaterole THEN 'true' ELSE 'false' END,':',CASE WHEN rolreplication THEN 'true' ELSE 'false' END) FROM pg_roles WHERE rolname='brisabase_app'")"
if [[ "$ROLE_FLAGS" != 'false:false:false:false' ]]; then
  printf 'Role da aplicação possui privilégios indevidos: %s\n' "$ROLE_FLAGS" >&2
  exit 1
fi
# The fixture authorizes only this disposable exercise, not a real deployment.
assert_disposable_project "$PRODUCTION_PROJECT"
"${PRODUCTION_COMPOSE[@]}" exec -T postgres psql -U brisabase_admin -d brisabase -v ON_ERROR_STOP=1 -c "INSERT INTO backup_recovery_drills(id,provider,status,evidence,started_at,completed_at,created_by) VALUES('drill_separate_roles_fixture','local','passed','{\"fixture\":true,\"disposable\":true}'::jsonb,now(),now(),'docker-release-gate')"
BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" \
BRISABASE_SEPARATED_ROLE_CONTRACT=true \
BRISABASE_PRODUCTION_CONTRACT=true \
BRISABASE_API_URL="$PRODUCTION_API_URL" \
ADMIN_BOOTSTRAP_TOKEN=ci_bootstrap_2026_homologation_E6u5N8r3T9y2W4m7Q1p0 \
npm run test:docker:production
# Prove the actual production-mode runtime has no migration credential.
"${PRODUCTION_COMPOSE[@]}" exec -T brisabase node -e "if(process.env.DATABASE_MIGRATION_URL||process.env.DATABASE_MIGRATION_PASSWORD||process.env.BRISABASE_EXTERNAL_MIGRATIONS!=='true')process.exit(1)"
"${PRODUCTION_COMPOSE[@]}" exec -T postgres sh -ec 'PGPASSWORD="$DATABASE_APP_PASSWORD" psql -h 127.0.0.1 -U "$DATABASE_APP_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < scripts/test-production-native-rls.sql
"${PRODUCTION_COMPOSE[@]}" exec -T postgres sh -ec 'PGPASSWORD="$DATABASE_APP_PASSWORD" psql -h 127.0.0.1 -U "$DATABASE_APP_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < scripts/test-production-project-rls.sql
# Recreate the application without re-running migrations: readiness must
# depend on the verified persistent history, not on an owner credential.
"${PRODUCTION_COMPOSE[@]}" up --detach --no-deps --force-recreate brisabase
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'runtime restrito após restart'; then
  "${PRODUCTION_COMPOSE[@]}" logs brisabase
  exit 1
fi

# The production contract and restart exercise share persistent Redis rate counters.
# Give the independent exercise a full fixed-window boundary, rather than
# clearing Redis, bypassing authentication, or raising the real 120/min limit.
printf '\nStorage restart: allowing the prior 60-second ingress window to expire.\n'
sleep 61
# Age only the disposable fixtures, then exercise lifecycle and resume by SDK.
"${PRODUCTION_COMPOSE[@]}" exec -T postgres psql -U brisabase_admin -d brisabase -v ON_ERROR_STOP=1 -c "UPDATE storage_multipart_uploads SET created_at=now()-interval '2 days' WHERE path LIKE 'old%/pending'; UPDATE storage_objects SET updated_at=now()-interval '2 days' WHERE path IN ('old_%/expire.txt','old_X/keep.txt')"
# Sample actual application process RSS during resumed transfer and pressure.
storage_rss() { "${PRODUCTION_COMPOSE[@]}" exec -T brisabase sh -ec 'awk "/^VmRSS:/ {print \$2}" /proc/1/status'; }
rss_baseline="$(storage_rss)"
[[ "$rss_baseline" =~ ^[0-9]+$ ]] && ((rss_baseline>0))
rss_peak="$rss_baseline"
BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" node --import tsx server/tests/storage-restart.integration.test.ts &
storage_test_pid=$!
while kill -0 "$storage_test_pid" 2>/dev/null; do
  rss_sample="$(storage_rss)"
  [[ "$rss_sample" =~ ^[0-9]+$ ]] && ((rss_sample>0))
  if ((rss_sample>rss_peak)); then rss_peak="$rss_sample"; fi
  sleep 0.2
done
wait "$storage_test_pid"
rss_delta=$((rss_peak-rss_baseline))
printf 'E02-ST-D multipart process RSS: baseline=%s KiB peak=%s KiB delta=%s KiB budget=163840 KiB\n' "$rss_baseline" "$rss_peak" "$rss_delta"
((rss_delta<=163840))
echo 'E02-ST-D multipart bounded memory qualification: PASS'
BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" node --import tsx server/tests/realtime-replay.integration.test.ts
# A second complete runtime shares only the disposable backend dependencies.
assert_disposable_project "$PRODUCTION_PROJECT"
RT_PEER_PORT="$(available_loopback_port)"
RT_PEER_CONTAINER="brisabase-release-production-realtime-peer"
"${PRODUCTION_COMPOSE[@]}" run --detach --no-deps --name "$RT_PEER_CONTAINER" --publish "127.0.0.1:$RT_PEER_PORT:3000" brisabase >/dev/null
if ! wait_for_readiness "http://127.0.0.1:$RT_PEER_PORT/health/required" 120 'Realtime peer runtime'; then exit 1; fi
BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" BRISABASE_RT_PEER_URL="http://127.0.0.1:$RT_PEER_PORT" node --import tsx server/tests/realtime-multi-runtime.integration.test.ts
docker rm -f "$RT_PEER_CONTAINER" >/dev/null
RT_PEER_CONTAINER=""
# Prove the existing lifecycle timer, not merely its manual HTTP operation.
# Prepare exact disposable fixtures, age them, then recreate the restricted
# runtime with the short interval allowed exclusively by the QA overlay.
assert_disposable_project "$PRODUCTION_PROJECT"
BRISABASE_STORAGE_SCHEDULER_STAGE=prepare BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" node --import tsx server/tests/storage-restart.integration.test.ts
"${PRODUCTION_COMPOSE[@]}" exec -T postgres psql -U brisabase_admin -d brisabase -v ON_ERROR_STOP=1 -c "UPDATE storage_multipart_uploads SET created_at=now()-interval '2 days' WHERE path IN ('old_%/scheduled-pending','old_X/scheduled-pending') AND status='pending'; UPDATE storage_objects SET updated_at=now()-interval '2 days' WHERE path IN ('old_%/scheduled-expire.txt','old_X/scheduled-keep.txt') AND deleted_at IS NULL"
BRISABASE_STORAGE_LIFECYCLE_TEST_INTERVAL_SECONDS=5 "${PRODUCTION_COMPOSE[@]}" up --detach --no-deps --force-recreate brisabase
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'runtime com scheduler descartável'; then exit 1; fi
BRISABASE_STORAGE_SCHEDULER_STAGE=verify BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" node --import tsx server/tests/storage-restart.integration.test.ts
# Restore the default hourly timer before the Redis outage qualification.
"${PRODUCTION_COMPOSE[@]}" up --detach --no-deps --force-recreate brisabase
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'runtime com scheduler padrão'; then exit 1; fi
# Replay path uses PostgreSQL and its own bounded recovery budget. Simulate
# loss of Redis after the runtime is ready, then restore the disposable service.
"${PRODUCTION_COMPOSE[@]}" stop redis
BRISABASE_REALTIME_REDIS_OUTAGE=true BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" BRISABASE_API_URL="$PRODUCTION_API_URL" node --import tsx server/tests/realtime-replay.integration.test.ts
"${PRODUCTION_COMPOSE[@]}" up --detach redis
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'stack após recuperação Redis'; then exit 1; fi
# Final gate runs only in GitHub's disposable release project; no real deployment.
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  BRISABASE_DISPOSABLE_CATALOG_TEST=true node --import tsx scripts/qualify-catalog-perimeter.ts \
    "$("${PRODUCTION_COMPOSE[@]}" ps --quiet brisabase)" \
    "$("${PRODUCTION_COMPOSE[@]}" ps --quiet postgres)" \
    "$("${PRODUCTION_COMPOSE[@]}" ps --quiet minio)" \
    "$("${PRODUCTION_COMPOSE[@]}" ps --quiet redis)" \
    "$("${PRODUCTION_COMPOSE[@]}" ps --quiet functions-executor)"
fi
# Integrated malware gate runs only against the fixed disposable stack.
# Existing cumulative gates above are preserved unchanged.
assert_disposable_project "$PRODUCTION_PROJECT"
printf '\nE02-ST-15: allow existing Storage rate window to expire.\n'
sleep 61
BRISABASE_DISPOSABLE_SCAN_HTTP=true BRISABASE_SCAN_HTTP_STAGE=prepare BRISABASE_API_URL="$PRODUCTION_API_URL" BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" node --import tsx server/tests/storage-malware-http.integration.test.ts
SCAN_PROOF_DIR="$(mktemp -d)"
chmod 755 "$SCAN_PROOF_DIR"
mkdir "$SCAN_PROOF_DIR/db"
chmod 755 "$SCAN_PROOF_DIR/db"
scan_fixture='BrisaBase harmless scanner signature fixture 04-15'
scan_hash="$(printf '%s' "$scan_fixture" | md5sum | cut -d' ' -f1)"
printf '%s:%s:BrisaBase.Disposable.Test.Signature\n' "$scan_hash" "${#scan_fixture}" > "$SCAN_PROOF_DIR/db/fixture.hdb"
chmod 644 "$SCAN_PROOF_DIR/db/fixture.hdb"
cat > "$SCAN_PROOF_DIR/clamd.conf" <<'CLAMD'
Foreground yes
DatabaseDirectory /proof/db
TemporaryDirectory /tmp
TCPSocket 3310
TCPAddr 0.0.0.0
StreamMaxLength 512M
MaxFileSize 512M
MaxScanSize 1024M
AlertExceedsMax yes
MaxThreads 2
MaxQueue 4
ReadTimeout 120
CommandReadTimeout 10
CLAMD
chmod 644 "$SCAN_PROOF_DIR/clamd.conf"
scan_base="$(sed -n 's/^NODE_IMAGE=//p' "$PRODUCTION_ENV" | tail -1)"
[[ "$scan_base" =~ @sha256:[0-9a-f]{64}$ ]]
docker build --build-arg "BASE_IMAGE=$scan_base" -t brisabase-storage-scan-proof:local - <<'DOCKERFILE'
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
USER root
RUN apt-get update && apt-get install -y --no-install-recommends clamav-daemon && rm -rf /var/lib/apt/lists/*
USER node
ENTRYPOINT ["/usr/sbin/clamd","--config-file=/proof/clamd.conf"]
DOCKERFILE
SCAN_PROOF_CONTAINER="brisabase-release-production-storage-scan"
docker run --detach --name "$SCAN_PROOF_CONTAINER" --network "${PRODUCTION_PROJECT}_backend" --network-alias storage-scan-proof --memory=768m --cpus=1 --pids-limit=64 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,noexec,nosuid,size=128m --mount "type=bind,src=$SCAN_PROOF_DIR,dst=/proof,readonly" brisabase-storage-scan-proof:local >/dev/null
scan_ready=0
for _ in $(seq 1 60); do
  if "${PRODUCTION_COMPOSE[@]}" exec -T brisabase node -e 'const s=require("node:net").connect(3310,"storage-scan-proof",()=>s.write("zPING\0"));s.setTimeout(1000,()=>s.destroy());s.on("data",d=>process.exit(d.toString()==="PONG\0"?0:1));s.on("error",()=>process.exit(1));s.on("close",()=>process.exit(1));'; then scan_ready=1; break; fi
  sleep 1
done
if [[ "$scan_ready" != 1 ]]; then docker logs "$SCAN_PROOF_CONTAINER"; exit 1; fi
export BRISABASE_STORAGE_SCAN_REQUIRED=true BRISABASE_STORAGE_SCAN_HOST=storage-scan-proof BRISABASE_STORAGE_SCAN_PORT=3310
"${PRODUCTION_COMPOSE[@]}" up --detach --no-deps --force-recreate brisabase
if ! wait_for_readiness "$PRODUCTION_API_URL/health/required" 120 'runtime com scanner obrigatório'; then exit 1; fi
BRISABASE_DISPOSABLE_SCAN_HTTP=true BRISABASE_SCAN_HTTP_STAGE=active BRISABASE_API_URL="$PRODUCTION_API_URL" BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" node --import tsx server/tests/storage-malware-http.integration.test.ts
docker stop "$SCAN_PROOF_CONTAINER" >/dev/null
BRISABASE_DISPOSABLE_SCAN_HTTP=true BRISABASE_SCAN_HTTP_STAGE=outage BRISABASE_API_URL="$PRODUCTION_API_URL" BRISABASE_STORAGE_RESTART_FIXTURE="$STORAGE_RESTART_FIXTURE" node --import tsx server/tests/storage-malware-http.integration.test.ts
docker rm "$SCAN_PROOF_CONTAINER" >/dev/null
SCAN_PROOF_CONTAINER=""
rm -rf -- "$SCAN_PROOF_DIR"
SCAN_PROOF_DIR=""
unset BRISABASE_STORAGE_SCAN_REQUIRED BRISABASE_STORAGE_SCAN_HOST BRISABASE_STORAGE_SCAN_PORT
rm -f -- "$STORAGE_RESTART_FIXTURE"
STORAGE_RESTART_FIXTURE=""

printf '\n[8/8] Encerramento limpo dos ambientes descartáveis\n'
"${PRODUCTION_COMPOSE[@]}" down --volumes --remove-orphans
PRODUCTION_STARTED=false
