#!/usr/bin/env bash
set -euo pipefail
test "${COMPOSE_PROJECT_NAME:-}" = brisabase-e01-disposable
test "${COMPOSE_FILE:-}" = docker-compose.local.yml:docker-compose.e01-isolated.yml
test "${BRISABASE_EXTERNAL_PROVIDER_PROFILE:-}" = independent
case "${E01_CACHE_CLI:-}" in redis-cli|valkey-cli) ;; *) exit 1;; esac
case "${E01_CACHE_IMAGE:-}" in redis:7.4.5-alpine|valkey/valkey:8.1.13-alpine) ;; *) exit 1;; esac
cli() { docker compose exec -T redis "$E01_CACHE_CLI" --raw "$@"; }
info="$(cli INFO server)"
case "$E01_CACHE_IMAGE" in
  valkey/*) grep -q '^valkey_version:8\.1\.13' <<< "$info";;
  redis:*) grep -q '^redis_version:7\.4\.5' <<< "$info";;
esac
key="e01-disposable-cache-proof"
test "$(cli SET "$key" e01 NX EX 300)" = OK
test "$(cli GET "$key")" = e01
test "$(cli SET "$key" unexpected NX)" = ""
test "$(cli EVAL 'return redis.call("GET",KEYS[1])' 1 "$key")" = e01
docker compose restart redis
ready=0
for attempt in $(seq 1 60); do
  if test "$(cli PING 2>/dev/null || true)" = PONG; then ready=1;break;fi
  sleep 1
done
test "$ready" = 1
test "$(cli GET "$key")" = e01
ttl="$(cli TTL "$key")"
test "$ttl" -gt 0
test "$ttl" -le 300
test "$(cli DEL "$key")" = 1
test "$(cli EXISTS "$key")" = 0
# Require the real API to recover its cache connection, not just the CLI.
for attempt in $(seq 1 90); do
  if docker compose exec -T brisabase node -e 'fetch("http://127.0.0.1:3000/health/required",{signal:AbortSignal.timeout(3000)}).then(async r=>{if(!r.ok||(await r.json()).status!=="healthy")process.exit(1)}).catch(()=>process.exit(1))'; then
    echo "Cache engine $E01_CACHE_IMAGE: version, NX/TTL, atomic Lua, AOF restart persistence, delete and real API recovery passed."
    exit 0
  fi
  sleep 2
done
exit 1
