import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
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
const provider=process.env.BRISABASE_S3_TEST_PROVIDER==='MinIO'?'MinIO':'RustFS';
async function main() {
  if(process.env.BRISABASE_S3_TEST_UNAVAILABLE==='true'){
    // Both operations must reject rather than silently report success or
    // substitute empty data. The caller has stopped only its CI container.
    await assert.rejects(()=>app.getObject('qualification/persistent'));
    await assert.rejects(()=>app.putObject('qualification/unavailable-write',payload,'text/plain'));
    console.log(provider+' unavailable: read and write failed closed: PASS');
    return;
  }
  if (process.env.BRISABASE_S3_TEST_AFTER_RESTART === 'true') {
    assert.deepEqual(await app.getObject('qualification/persistent'), payload);
    assert.deepEqual(await backup.getObject('qualification/persistent'), payload);
    assert.equal(await app.getObject('qualification/unavailable-write'),null,'Failed write must not appear after recovery.');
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
  const chunk=Buffer.alloc(1024*1024,83),hash=createHash('sha256');
  for(let i=0;i<12;i++)hash.update(chunk);
  const checksum=hash.digest('hex');
  await app.putObjectStream('qualification/streamed',Readable.from((function*(){for(let i=0;i<12;i++)yield chunk;})()),'application/octet-stream',12*chunk.length,checksum);
  assert.equal((await app.headObject('qualification/streamed'))?.size,12*chunk.length);
  const streamed=await app.getObjectStream('qualification/streamed');assert.ok(streamed);
  const actual=createHash('sha256');for await(const bytes of streamed)actual.update(bytes);
  assert.equal(actual.digest('hex'),checksum);
  await app.deleteObject('qualification/streamed');
  console.log(provider+' signed fixed-length streaming PUT/GET and SHA-256: PASS');
  const listed:string[]=[];
  for await(const entry of app.inventory('qualification/',1))listed.push(entry.key);
  assert.ok(listed.includes('qualification/persistent')&&listed.includes('qualification/copy'));
  assert.equal(new Set(listed).size,listed.length);
  console.log(provider+' paginated inventory with signed continuation token: PASS');
  await app.deleteObject('qualification/copy');
  assert.equal(await app.getObject('qualification/copy'), null);
  await backup.putObject('qualification/persistent', payload, 'text/plain');
  console.log('S3 qualification: CRUD, range, copy, list, signed URL, private buckets and scoped IAM passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
