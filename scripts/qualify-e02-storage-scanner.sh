#!/usr/bin/env bash
set -euo pipefail
test "${BRISABASE_DISPOSABLE_SCAN_TEST:-}" = true
command -v clamd >/dev/null
root="$(mktemp -d)"
pid=""
cleanup(){
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$root"
}
trap cleanup EXIT
mkdir "$root/db"
fixture='BrisaBase harmless scanner signature fixture 04-15'
hash="$(printf '%s' "$fixture" | md5sum | cut -d' ' -f1)"
printf '%s:%s:BrisaBase.Disposable.Test.Signature\n' "$hash" "${#fixture}" > "$root/db/fixture.hdb"
port="$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
cat > "$root/clamd.conf" <<EOF
Foreground yes
DatabaseDirectory $root/db
TCPSocket $port
TCPAddr 127.0.0.1
StreamMaxLength 512M
MaxFileSize 512M
MaxScanSize 1024M
AlertExceedsMax yes
MaxThreads 2
MaxQueue 4
ReadTimeout 120
CommandReadTimeout 10
EOF
clamd --config-file="$root/clamd.conf" > "$root/clamd.log" 2>&1 &
pid=$!
ready=0
for attempt in $(seq 1 40); do
  if SCAN_PORT="$port" node -e 'const s=require("node:net").connect(Number(process.env.SCAN_PORT),"127.0.0.1",()=>s.write("zPING\0"));s.setTimeout(500,()=>s.destroy());s.on("data",d=>{if(d.toString()==="PONG\0"){s.destroy();process.exit(0)}else{process.exit(1)}});s.on("error",()=>process.exit(1));s.on("close",()=>process.exit(1));'; then ready=1; break; fi
  kill -0 "$pid" 2>/dev/null || { cat "$root/clamd.log"; exit 1; }
  sleep 1
done
if [[ "$ready" != 1 ]]; then cat "$root/clamd.log"; exit 1; fi
clamd --version
BRISABASE_STORAGE_SCAN_HOST=127.0.0.1 BRISABASE_STORAGE_SCAN_PORT="$port" BRISABASE_STORAGE_SCAN_REQUIRED=true node --import tsx server/tests/storage-malware-scanner.integration.test.ts
