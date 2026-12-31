#!/usr/bin/env bash
set -euo pipefail
# Never operate on an existing stack. This script expects the dedicated
# disposable project and the CI-only isolated overlay.
test "${COMPOSE_PROJECT_NAME:-}" = brisabase-e01-disposable
test "${COMPOSE_FILE:-}" = docker-compose.local.yml:docker-compose.e01-isolated.yml
test "${BRISABASE_EXTERNAL_PROVIDER_PROFILE:-}" = independent
network="${COMPOSE_PROJECT_NAME}_default"
test "$(docker network inspect --format '{{.Internal}}' "$network")" = true
test "$(docker network inspect --format '{{.EnableIPv6}}' "$network")" = false
for service in postgres redis minio mailpit functions-executor brisabase; do
  cid="$(docker compose ps -q "$service")"
  test -n "$cid"
  test "$(docker inspect --format '{{len .NetworkSettings.Networks}}' "$cid")" = 1
  test "$(docker inspect --format '{{with index .NetworkSettings.Networks "brisabase-e01-disposable_default"}}{{.NetworkID}}{{end}}' "$cid")" = "$(docker network inspect --format '{{.Id}}' "$network")"
  test "$(docker inspect --format '{{len .HostConfig.PortBindings}}' "$cid")" = 0
  test "$(docker inspect --format '{{json .HostConfig.Dns}}' "$cid")" = '["127.0.0.1"]'
  printf '%s: single internal IPv4 network; no published ports; loopback DNS fallback\n' "$service"
done
# A harmless HTTP listener on a different, ordinary Docker bridge, using the
# already-built image. No request is sent to an Internet address.
sentinel="${COMPOSE_PROJECT_NAME}-sentinel-${GITHUB_RUN_ID:-$$}"
docker run --detach --name "$sentinel" --network bridge brisabase-local:dev node -e 'require("node:http").createServer((req,res)=>res.end("E01_SENTINEL")).listen(18080,"0.0.0.0")' >/dev/null
trap 'docker rm -f "$sentinel" >/dev/null 2>&1 || true' EXIT
ready=0
for attempt in $(seq 1 20); do
  if docker exec "$sentinel" node -e 'fetch("http://127.0.0.1:18080",{signal:AbortSignal.timeout(1000)}).then(async r=>{if(!r.ok||await r.text()!=="E01_SENTINEL")process.exit(1)}).catch(()=>process.exit(1))'; then ready=1; break; fi
  sleep 1
done
test "$ready" = 1
target="$(docker inspect --format '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$sentinel")"
test -n "$target"
# Positive control: a second container on the sentinel network can reach it.
docker run --rm --network bridge brisabase-local:dev node -e 'fetch("http://"+process.argv[1]+":18080",{signal:AbortSignal.timeout(5000)}).then(async r=>{if(!r.ok||await r.text()!=="E01_SENTINEL")process.exit(1)}).catch(()=>process.exit(1))' "$target"
for service in brisabase functions-executor; do
  docker compose exec -T "$service" node -e '
    const fs=require("node:fs"),assert=require("node:assert/strict"),net=require("node:net");
    const routes=fs.readFileSync("/proc/net/route","utf8").trim().split("\n").slice(1);
    assert.ok(!routes.some(line=>line.trim().split(/\s+/)[1]==="00000000"),"Unexpected IPv4 default route");
    const socket=net.createConnection({host:process.argv[1],port:18080});
    socket.setTimeout(3000);
    socket.once("connect",()=>{console.error("External bridge sentinel unexpectedly reachable");socket.destroy();process.exit(1)});
    socket.once("error",e=>{if(!["ENETUNREACH","EHOSTUNREACH","ETIMEDOUT"].includes(e.code)){console.error(e.code);process.exit(1)}console.log("Sentinel blocked:",e.code)});
    socket.once("timeout",()=>{socket.destroy();console.log("Sentinel blocked: connection timed out")});
  ' "$target"
done
# Positive local DNS and negative reserved-name DNS probe, using only the
# embedded resolver and a non-existent .invalid name (not a real domain).
for service in brisabase functions-executor; do
  docker compose exec -T "$service" node -e '
    const {Resolver}=require("node:dns/promises"),assert=require("node:assert/strict");
    const resolver=new Resolver({timeout:1500,tries:1});
    resolver.setServers(["127.0.0.11"]);
    (async()=>{
      for(const host of ["postgres","redis","minio","mailpit","functions-executor","brisabase"]){
        const addresses=await resolver.resolve4(host);assert.ok(addresses.length>0,"Local DNS failed: "+host);
      }
      await assert.rejects(resolver.resolve4("e01-nonexistent.invalid"),e=>["ENOTFOUND","ENODATA","ESERVFAIL","ETIMEOUT","ECONNREFUSED","EREFUSED"].includes(e.code));
      console.log("Embedded DNS: six local names resolved; reserved invalid name rejected.");
    })().catch(e=>{console.error(e.message);process.exitCode=1});
  '
done
printf '%s\n' 'Controlled cross-network IPv4 isolation, IPv6 disabled at Docker network and configured loopback DNS fallback checked. Reserved-name rejection alone does not prove absence of DNS forwarding. No host firewall or production certification.'
