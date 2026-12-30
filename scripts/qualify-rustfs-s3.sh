#!/usr/bin/env bash
set -Eeuo pipefail
# No deployment: exclusively a fresh disposable CI container, bound to loopback.
# Never mount any existing MinIO or user volume.
image=rustfs/rustfs:1.0.7@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c
name="brisabase-s3-qualification-${RANDOM}-${BASHPID}"
[[ "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]+$ ]] || { echo 'Invalid disposable resource name' >&2; exit 1; }
data_volume="$name-data"
log_volume="$name-logs"
root_user=brisabase-ci-root
root_secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
app_user=brisabase-ci-app
app_secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
cleanup() {
  local status=$?
  trap - EXIT
  if ((status != 0)); then
    docker inspect --format 'state={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}} health={{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name" 2>/dev/null || true
    docker port "$name" 9000/tcp 2>/dev/null || true
    docker logs "$name" 2>&1 | tail -80 | sed "s/$root_secret/[REDACTED]/g; s/$app_secret/[REDACTED]/g" || true
    docker exec "$name" sh -c 'find /logs -type f -name "*.log*" -exec tail -30 {} \;' 2>&1 | tail -100 | sed "s/$root_secret/[REDACTED]/g; s/$app_secret/[REDACTED]/g" || true
  fi
  docker rm -fv "$name" >/dev/null 2>&1 || true
  docker volume rm "$data_volume" "$log_volume" >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT
# Record the exact image identity used by the runner.
docker pull "$image"
docker image inspect --format '{{json .RepoDigests}}' "$image"
docker volume create "$data_volume" >/dev/null
docker volume create "$log_volume" >/dev/null
# Use named volumes and initialize ownership as documented by the image.
docker run --rm --user 0 --entrypoint /bin/sh \
  -v "$data_volume:/data" -v "$log_volume:/logs" "$image" \
  -ec 'chown -R 10001:10001 /data /logs'
docker run -d --name "$name" -p 127.0.0.1::9000 \
  --stop-timeout 60 --security-opt no-new-privileges:true \
  -v "$data_volume:/data" -v "$log_volume:/logs" \
  -e RUSTFS_VOLUMES=/data -e RUSTFS_ADDRESS=0.0.0.0:9000 \
  -e RUSTFS_CONSOLE_ENABLE=false -e RUSTFS_OBS_LOG_DIRECTORY=/logs \
  -e "RUSTFS_ACCESS_KEY=$root_user" -e "RUSTFS_SECRET_KEY=$root_secret" \
  "$image" >/dev/null
endpoint=""
ready() {
  local stage=$1 address inside outside
  for attempt in $(seq 1 120); do
    address="$(docker port "$name" 9000/tcp 2>/dev/null | head -1 || true)"
    inside="$(docker exec "$name" curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:9000/health/ready 2>/dev/null || true)"
    outside="unmapped"
    if [[ "$address" == 127.0.0.1:* ]]; then
      endpoint="http://$address"
      outside="$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' "$endpoint/health/ready" 2>/dev/null || true)"
    fi
    if [[ "$outside" == 200 ]]; then
      echo "$stage: RustFS ready at $endpoint (internal diagnostic=$inside)"
      return 0
    fi
    if (( attempt % 10 == 1 )); then
      echo "$stage: attempt=$attempt internal=$inside external=$outside address=$address"
      docker inspect --format 'state={{.State.Status}} exit={{.State.ExitCode}}' "$name"
    fi
    sleep 2
  done
  echo "$stage: RustFS readiness failed" >&2
  return 1
}
ready initial
# rc ships in the official server image. Root is used only in this isolated
# provisioning operation; the adapter below uses the restricted app identity.
docker exec "$name" rc --version
docker exec "$name" rc alias set ci http://127.0.0.1:9000 "$root_user" "$root_secret"
docker exec "$name" rc mb ci/brisabase
docker exec "$name" rc mb ci/brisabase-backups
docker exec "$name" rc mb ci/other-project
docker exec -i "$name" sh -c 'umask 077; cat > /tmp/brisabase-policy.json' <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetBucketLocation","s3:ListBucket","s3:ListBucketMultipartUploads"],"Resource":["arn:aws:s3:::brisabase","arn:aws:s3:::brisabase-backups"]},{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject","s3:ListMultipartUploadParts","s3:AbortMultipartUpload"],"Resource":["arn:aws:s3:::brisabase/*","arn:aws:s3:::brisabase-backups/*"]}]}
JSON
docker exec "$name" rc admin policy create ci brisabase-app /tmp/brisabase-policy.json
docker exec "$name" rc admin user add ci "$app_user" "$app_secret"
docker exec "$name" rc admin policy attach ci brisabase-app --user "$app_user"
export BRISABASE_S3_TEST_ENDPOINT="$endpoint" BRISABASE_S3_TEST_ACCESS_KEY="$app_user" BRISABASE_S3_TEST_SECRET_KEY="$app_secret"
node --import tsx server/tests/rustfs-s3-qualification.test.ts
# Exercise a real outage of this disposable provider before restarting it.
docker stop --timeout 60 "$name" >/dev/null
test "$(docker inspect --format '{{.State.Running}}' "$name")" = false
BRISABASE_S3_TEST_UNAVAILABLE=true node --import tsx server/tests/rustfs-s3-qualification.test.ts
docker start "$name" >/dev/null
ready after-restart
# Docker may remap an automatically allocated host port after restart.
export BRISABASE_S3_TEST_ENDPOINT="$endpoint"
BRISABASE_S3_TEST_AFTER_RESTART=true node --import tsx server/tests/rustfs-s3-qualification.test.ts
