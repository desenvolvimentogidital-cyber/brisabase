#!/usr/bin/env bash
set -euo pipefail
test "${COMPOSE_PROJECT_NAME:-}" = brisabase-e01-disposable
test "${COMPOSE_FILE:-}" = docker-compose.local.yml:docker-compose.e01-isolated.yml
for service in postgres redis minio mailpit functions-executor brisabase; do
  cid="$(docker compose ps -q "$service")"
  test -n "$cid"
  image="$(docker inspect --format '{{.Image}}' "$cid")"
  echo "E01 image inventory: $service"
  # Only selected metadata is printed, never the full environment.
  docker image inspect "$image" | python3 -c '
import json, sys
items=json.load(sys.stdin)
assert len(items)==1, "expected exactly one image"
item=items[0]
assert item.get("Id"), "missing image identity"
labels=(item.get("Config") or {}).get("Labels") or {}
print(json.dumps({"id":item["Id"],"digests":item.get("RepoDigests") or [],"licenseLabel":labels.get("org.opencontainers.image.licenses"),"licenseMetadataStatus":"present" if labels.get("org.opencontainers.image.licenses") else "not-declared-in-image-label"}))
'
  if ! docker compose exec -T "$service" sh -c '
    if test -f /etc/os-release; then grep -E "^(ID|VERSION_ID)=" /etc/os-release; fi
    if command -v apk >/dev/null 2>&1; then
      printf "apk installed package count: "; apk info | wc -l
      # APK installed database L: fields describe declared package licenses.
      if test -r /lib/apk/db/installed; then awk "/^L:/{print substr(\$0,3)}" /lib/apk/db/installed | sort | uniq -c; fi
    elif command -v dpkg-query >/dev/null 2>&1; then
      printf "dpkg installed package count: "; dpkg-query -W -f="\${Package}\n" | wc -l
      if test -d /usr/share/doc; then printf "copyright files: "; find /usr/share/doc -maxdepth 2 -name copyright | wc -l; fi
    else
      echo "No supported OS package database visible; manual review required."
    fi
  '; then
    echo "OS inventory unavailable for $service; manual review required."
  fi
done
echo 'Image identity and available OS metadata only; no conclusion about redistribution or complete license coverage.'
