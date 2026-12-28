import assert from 'node:assert/strict';
import { S3StorageAdapter } from '../storage/s3StorageAdapter';

const endpoint = process.env.BRISABASE_S3_TEST_ENDPOINT;
const accessKey = process.env.BRISABASE_S3_TEST_ACCESS_KEY;
const secretKey = process.env.BRISABASE_S3_TEST_SECRET_KEY;
assert.ok(endpoint && accessKey && secretKey, 'Explicit disposable test credentials required');
const url = new URL(endpoint);
assert.equal(url.hostname, '127.0.0.1', 'Qualification may only target loopback');
const adapter = (bucket: string) => new S3StorageAdapter({ endpoint, region: 'us-east-1', bucket, accessKey, secretKey });
const app = adapter('brisabase');
const backup = adapter('brisabase-backups');
const outside = adapter('other-project');
const payload = Buffer.from('BrisaBase disposable S3 qualification');
async function main() {
  if (process.env.BRISABASE_S3_TEST_AFTER_RESTART === 'true') {
    assert.deepEqual(await app.getObject('qualification/persistent'), payload);
    assert.deepEqual(await backup.getObject('qualification/persistent'), payload);
    await assert.rejects(() => outside.putObject('forbidden', payload, 'text/plain'), /403/);
    await app.deleteObject('qualification/persistent');
    await backup.deleteObject('qualification/persistent');
    console.log('S3 qualification: restart persistence and authorization passed');
    return;
  }
  await app.putObject('qualification/persistent', payload, 'text/plain');
  assert.deepEqual(await app.getObject('qualification/persistent'), payload);
  assert.equal((await app.headObject('qualification/persistent'))?.size, payload.length);
  const stream = await app.getObjectStream('qualification/persistent', { start: 0, end: 4 });
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  assert.deepEqual(Buffer.concat(chunks), payload.subarray(0, 5));
  assert.ok((await app.listObjects('qualification/')).includes('qualification/persistent'));
  await app.copyObject('qualification/persistent', 'qualification/copy');
  assert.deepEqual(await app.getObject('qualification/copy'), payload);
  const signed = await app.createSignedUrl('qualification/persistent', 60);
  const response = await fetch(signed);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), payload);
  const unsigned = await fetch(new URL('/brisabase/qualification/persistent', endpoint));
  assert.equal(unsigned.status, 403, 'Anonymous object access must be denied');
  await assert.rejects(() => outside.putObject('forbidden', payload, 'text/plain'), /403/);
  await assert.rejects(() => outside.listObjects(''), /403/);
  await app.deleteObject('qualification/copy');
  assert.equal(await app.getObject('qualification/copy'), null);
  await backup.putObject('qualification/persistent', payload, 'text/plain');
  console.log('S3 qualification: CRUD, range, copy, list, signed URL, private buckets and scoped IAM passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
