#!/usr/bin/env bash
set -Eeuo pipefail
# Official community source, not withdrawn tags or third-party mirrors.
[[ "$BRISABASE_DISPOSABLE_MINIO_TEST" == true ]] || exit 2
dir="$(mktemp -d)"
pid=""
cleanup(){
 local status=$?
 trap - EXIT
 if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
 rm -rf -- "$dir"
 exit "$status"
}
trap cleanup EXIT
export GOBIN="$dir/bin" GOTOOLCHAIN=auto
mkdir -p "$GOBIN" "$dir/data" "$dir/config"
go version
go install github.com/minio/minio@RELEASE.2025-10-15T17-29-55Z
go install github.com/minio/mc@RELEASE.2025-08-13T08-35-41Z
"$GOBIN/minio" --version
"$GOBIN/mc" --version
export MINIO_ROOT_USER=brisabase-ci-root
export MINIO_ROOT_PASSWORD="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
export MINIO_BROWSER=off MINIO_UPDATE=off
app_user=brisabase-ci-app
app_secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
port="$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
endpoint="http://127.0.0.1:$port"
start(){
 "$GOBIN/minio" server "$dir/data" --address "127.0.0.1:$port" --console-address "127.0.0.1:0" >"$dir/minio.log" 2>&1 &
 pid=$!
 for attempt in $(seq 1 90); do
  kill -0 "$pid" || return 1
  if curl --silent --fail --max-time 2 "$endpoint/minio/health/ready" >/dev/null; then return 0; fi
  sleep 1
 done
 return 1
}
start
mc(){ "$GOBIN/mc" --config-dir "$dir/config" "$@"; }
mc alias set ci "$endpoint" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
for bucket in brisabase brisabase-backups other-project; do mc mb "ci/$bucket"; done
cat >"$dir/policy.json" <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:GetBucketLocation","s3:ListBucket","s3:ListBucketMultipartUploads"],"Resource":["arn:aws:s3:::brisabase","arn:aws:s3:::brisabase-backups"]},{"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject","s3:ListMultipartUploadParts","s3:AbortMultipartUpload"],"Resource":["arn:aws:s3:::brisabase/*","arn:aws:s3:::brisabase-backups/*"]}]}
JSON
mc admin policy create ci brisabase-app "$dir/policy.json"
mc admin user add ci "$app_user" "$app_secret" >/dev/null
mc admin policy attach ci brisabase-app --user "$app_user"
export BRISABASE_S3_TEST_ENDPOINT="$endpoint" BRISABASE_S3_TEST_ACCESS_KEY="$app_user" BRISABASE_S3_TEST_SECRET_KEY="$app_secret" BRISABASE_S3_TEST_PROVIDER=MinIO
node --import tsx server/tests/rustfs-s3-qualification.test.ts
kill "$pid"; wait "$pid" || true; pid=""
BRISABASE_S3_TEST_UNAVAILABLE=true node --import tsx server/tests/rustfs-s3-qualification.test.ts
start
BRISABASE_S3_TEST_AFTER_RESTART=true node --import tsx server/tests/rustfs-s3-qualification.test.ts
echo 'E02-ST-D MinIO alternative: real scoped S3 compatibility and persistence: PASS'
