#!/usr/bin/env bash
set -Eeuo pipefail
# No deployment: exclusively a fresh disposable CI container, bound to loopback.
# Never mount any existing MinIO or user volume.
image=rustfs/rustfs:1.0.7
name="brisabase-s3-qualification-${RANDOM}-$$"
root_user=brisabase-ci-root
root_secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
app_user=brisabase-ci-app
app_secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
cleanup() {
  local status=$?
  trap - EXIT
  if ((status != 0)); then docker logs "$name" 2>/dev/null | tail -80 || true; fi
  docker rm -fv "$name" >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT
# Record the exact image identity used by the runner.
docker pull "$image"
docker image inspect --format '{{json .RepoDigests}}' "$image"
docker run -d --name "$name" -p 127.0.0.1::9000 \
  -e RUSTFS_VOLUMES=/data -e RUSTFS_ADDRESS=0.0.0.0:9000 \
  -e RUSTFS_CONSOLE_ENABLE=false \
  -e "RUSTFS_ACCESS_KEY=$root_user" -e "RUSTFS_SECRET_KEY=$root_secret" \
  "$image" >/dev/null
endpoint="http://$(docker port "$name" 9000/tcp | head -1)"
ready() {
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 3 "$endpoint/health/ready" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo 'RustFS readiness failed' >&2
  return 1
}
ready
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
docker restart "$name" >/dev/null
ready
BRISABASE_S3_TEST_AFTER_RESTART=true node --import tsx server/tests/rustfs-s3-qualification.test.ts
