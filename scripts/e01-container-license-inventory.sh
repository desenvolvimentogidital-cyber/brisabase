#!/usr/bin/env bash
set -euo pipefail
test "${COMPOSE_PROJECT_NAME:-}" = brisabase-e01-disposable
test "${COMPOSE_FILE:-}" = docker-compose.local.yml:docker-compose.e01-isolated.yml
for service in postgres redis minio mailpit functions-executor brisabase; do
  cid="$(docker compose ps -q "$service")"
  test -n "$cid"
  image="$(docker inspect --format '{{.Image}}' "$cid")"
  echo "E01 image inventory: $service"
  docker image inspect --format 'id={{.Id}} digests={{json .RepoDigests}} licenseLabel={{json (index .Config.Labels "org.opencontainers.image.licenses")}}' "$image"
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
