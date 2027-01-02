import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createReadStream } from 'node:fs';
import { mkdtemp, open, rm, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { PoolClient } from 'pg';
import { localBillingEngine } from '../billing/localBillingEngine';
import sharp from 'sharp';
import { postgres } from '../db/postgres';
import { config } from '../config';
import { S3StorageAdapter } from './s3StorageAdapter';
import { assertBackupSize, readBoundedBackupStream, MAX_BACKUP_CAPTURE_BYTES } from '../backup/backupLimits';
import { StoragePathUtils } from './pathUtils';
import {assertStorageBuffer,assertStorageFile} from './contentValidation';
import {scanStorageContent} from './malwareScanner';
import { StorageBucketDef, StorageObjectDef, StorageObjectVersionDef, StorageOpContext, StorageUploadOptions, StorageUsageDef, StorageCorsRule, StorageLifecycleRule, StorageImageTransformOptions, StorageMultipartUploadDef } from './types';

// Hosting artifacts are not general-purpose Storage objects. This capability
// is attached only by server code and cannot be supplied by a JSON/JWT/header.
const HOSTING_BUCKET = 'bb-hosting';
const hostingAccess = Symbol('internal-hosting-storage');
type HostingStorageContext = StorageOpContext & { [hostingAccess]: true };
export function hostingStorageContext(ctx: StorageOpContext): HostingStorageContext {
  return { ...ctx, [hostingAccess]: true };
}
function bucketAccessible(ctx: StorageOpContext, name: string): boolean {
  return typeof name === 'string' && (name.toLowerCase() !== HOSTING_BUCKET || (ctx as Partial<HostingStorageContext>)[hostingAccess] === true);
}
function requireBucketAccess(ctx: StorageOpContext, name: string): void {
  if (!bucketAccessible(ctx,name)) throw new Error('Reserved storage bucket is not accessible.');
}

const MAX_MULTIPART_BYTES=512*1024*1024;
const MAX_PART_BYTES=32*1024*1024;
const MAX_PART_RECEIVERS=4;
const MAX_COMPLETIONS=2;
const MAX_DIRECT_BYTES=100*1024*1024;
const MAX_TRANSFORM_BYTES=24*1024*1024;
const MAX_TRANSFORM_PIXELS=16_000_000;
const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
const adapter = new S3StorageAdapter({ endpoint: config.storage.s3Endpoint, region: config.storage.s3Region, bucket: config.storage.s3Bucket, accessKey: config.storage.s3AccessKey, secretKey: config.storage.s3SecretKey });

function bucket(row: any): StorageBucketDef { return { id: row.id, name: row.name, projectId: row.project_id, environmentId: row.environment_id, isPublic: row.is_public, fileSizeLimit: Number(row.file_size_limit), allowedMimeTypes: row.allowed_mime_types || undefined, versioningEnabled: row.versioning_enabled, fileCount: Number(row.file_count || 0), sizeBytes: Number(row.size_bytes || 0), createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by || undefined, corsConfig: row.cors_config || [], lifecycleRules: row.lifecycle_rules || [] }; }
function object(row: any): StorageObjectDef { return { id: row.id, bucketId: row.bucket_id, projectId: row.project_id, environmentId: row.environment_id, path: row.path, name: row.name, extension: row.extension, mimeType: row.mime_type, size: Number(row.size), etag: row.etag || undefined, checksum: row.checksum || undefined, storageKey: row.storage_key, metadata: row.metadata || {}, cacheControl: row.cache_control || undefined, contentDisposition: row.content_disposition, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by || undefined, updatedBy: row.updated_by || undefined, deletedAt: row.deleted_at || undefined, deletedBy: row.deleted_by || undefined }; }
function version(row: any): StorageObjectVersionDef { return { id: row.id, objectId: row.object_id, bucketId: row.bucket_id, projectId: row.project_id, environmentId: row.environment_id, path: row.path, version: Number(row.version), storageKey: row.storage_key, size: Number(row.size), mimeType: row.mime_type, etag: row.etag || undefined, checksum: row.checksum || undefined, metadata: row.metadata || {}, createdAt: row.created_at, createdBy: row.created_by || undefined }; }
function storageKey(ctx: StorageOpContext, bucketId: string, objectId: string, versionNumber: number): string { return `objects/${ctx.projectId}/${ctx.environmentId}/${bucketId}/${objectId}/v${versionNumber}`; }


function bucketSizeLimit(value:unknown):number{
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)throw new Error('Invalid bucket size limit.');
 return value;
}
function bucketMimeTypes(value:unknown):string[]|null{
 if(value===undefined||value===null)return null;
 if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||v.length>255||!(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i).test(v)))throw new Error('Invalid bucket MIME types.');
 return [...new Set(value.map(v=>v.toLowerCase()))];
}
function normalizeCorsRules(input?: StorageCorsRule[]): StorageCorsRule[] {
  if (!input) return [];
  if (!Array.isArray(input) || input.length > 20) throw new Error('A bucket may define at most 20 CORS rules.');
  const allowedMethods = new Set(['GET','HEAD','POST','PUT','DELETE']);
  return input.map((rule) => {
    if(!rule||!Array.isArray(rule.allowedOrigins)||!Array.isArray(rule.allowedMethods)||rule.allowedOrigins.length>50||rule.allowedMethods.length>5)throw new Error('Invalid bucket CORS rule.');
    const origins = [...new Set(rule.allowedOrigins.map(String).map((value) => value.trim()).filter(Boolean))];
    const methods = [...new Set((rule.allowedMethods || []).map((value) => String(value).toUpperCase()))];
    if (!origins.length || !methods.length || methods.some((method) => !allowedMethods.has(method))) throw new Error('Invalid bucket CORS rule.');
    if (origins.some((origin) => origin !== '*' && (() => { try { const url = new URL(origin); return (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== ''; } catch { return true; } })())) throw new Error('Bucket CORS origins must be HTTP(S) origins without path/query/fragment, or * .');
    const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/;
    if((rule.allowedHeaders!==undefined&&(!Array.isArray(rule.allowedHeaders)||rule.allowedHeaders.length>50))||(rule.exposedHeaders!==undefined&&(!Array.isArray(rule.exposedHeaders)||rule.exposedHeaders.length>50)))throw new Error('Invalid bucket CORS header list.');
    const allowedHeaders = [...new Set((rule.allowedHeaders || []).map(String))];
    const exposedHeaders = [...new Set((rule.exposedHeaders || []).map(String))];
    if ([...allowedHeaders, ...exposedHeaders].some((header) => header !== '*' && !headerName.test(header))) throw new Error('Invalid bucket CORS header name.');
    const maxAge=rule.maxAgeSeconds??3600;
    if(!Number.isSafeInteger(maxAge)||maxAge<0||maxAge>86400)throw new Error('Invalid bucket CORS max age.');
    return { allowedOrigins: origins.map(origin=>origin==='*'?'*':new URL(origin).origin), allowedMethods: methods as StorageCorsRule['allowedMethods'], allowedHeaders, exposedHeaders, maxAgeSeconds: maxAge };
  });
}

function normalizeLifecycleRules(input?: StorageLifecycleRule[]): StorageLifecycleRule[] {
  if (!input) return [];
  if (!Array.isArray(input) || input.length > 20) throw new Error('A bucket may define at most 20 lifecycle rules.');
  const ids = new Set<string>();
  return input.map((rule, index) => {
    if(!rule||typeof rule!=='object'||(rule.enabled!==undefined&&typeof rule.enabled!=='boolean')||(rule.prefix!==undefined&&typeof rule.prefix!=='string'))throw new Error('Invalid lifecycle rule.');
    const ruleId = String(rule.id || `rule-${index + 1}`).trim();
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(ruleId) || ids.has(ruleId)) throw new Error('Lifecycle rule IDs must be unique and safe.');
    ids.add(ruleId);
    const prefix = rule.prefix ? StoragePathUtils.normalizePrefix(rule.prefix) : '';
    if (rule.prefix && prefix === null) throw new Error('Lifecycle rule prefix is invalid.');
    const expireAfterDays = rule.expireAfterDays;
    const abortIncompleteMultipartAfterDays = rule.abortIncompleteMultipartAfterDays;
    if (expireAfterDays !== undefined && (!Number.isSafeInteger(expireAfterDays) || expireAfterDays < 1 || expireAfterDays > 36500)) throw new Error('Lifecycle expiration must be between 1 and 36500 days.');
    if (abortIncompleteMultipartAfterDays !== undefined && (!Number.isSafeInteger(abortIncompleteMultipartAfterDays) || abortIncompleteMultipartAfterDays < 1 || abortIncompleteMultipartAfterDays > 365)) throw new Error('Multipart lifecycle expiration must be between 1 and 365 days.');
    if (expireAfterDays === undefined && abortIncompleteMultipartAfterDays === undefined) throw new Error('Lifecycle rule must define an action.');
    return { id: ruleId, enabled: Boolean(rule.enabled), prefix: prefix || undefined, expireAfterDays, abortIncompleteMultipartAfterDays };
  });
}

export class RealStorageEngine {
  public async health() { const health = await adapter.getHealth(); return { status: health.status === 'ok' ? 'ok' : 'degraded', provider: 'minio', database: health.status === 'ok', storage: health.status === 'ok' }; }
  private async getBucket(ctx: StorageOpContext, name: string): Promise<StorageBucketDef | null> { if (!bucketAccessible(ctx,name)) return null; const row = (await postgres.query('SELECT b.*,count(o.id) FILTER (WHERE o.deleted_at IS NULL) AS file_count,coalesce(sum(o.size) FILTER (WHERE o.deleted_at IS NULL),0) AS size_bytes FROM storage_buckets b LEFT JOIN storage_objects o ON o.bucket_id=b.id WHERE b.project_id=$1 AND b.environment_id=$2 AND b.name=$3 GROUP BY b.id', [ctx.projectId,ctx.environmentId,name.toLowerCase()]))[0]; return row ? bucket(row) : null; }
  public async listBuckets(ctx: StorageOpContext): Promise<StorageBucketDef[]> { const rows = await postgres.query('SELECT b.*,count(o.id) FILTER (WHERE o.deleted_at IS NULL) AS file_count,coalesce(sum(o.size) FILTER (WHERE o.deleted_at IS NULL),0) AS size_bytes FROM storage_buckets b LEFT JOIN storage_objects o ON o.bucket_id=b.id WHERE b.project_id=$1 AND b.environment_id=$2 GROUP BY b.id ORDER BY b.name', [ctx.projectId,ctx.environmentId]); return rows.map(bucket).filter(value=>bucketAccessible(ctx,value.name)); }
  public async createBucket(ctx: StorageOpContext, data: { name: string; isPublic?: boolean; fileSizeLimit?: number; allowedMimeTypes?: string[]; versioningEnabled?: boolean; corsConfig?: StorageCorsRule[]; lifecycleRules?: StorageLifecycleRule[] }): Promise<StorageBucketDef> { if (!['owner','admin','developer','service'].includes(ctx.role)) throw new Error('Bucket creation is not allowed.'); if (!StoragePathUtils.isValidBucketName(data.name)) throw new Error('Invalid bucket name.'); requireBucketAccess(ctx,data.name); const corsConfig=normalizeCorsRules(data.corsConfig); const lifecycleRules=normalizeLifecycleRules(data.lifecycleRules); const row = (await postgres.query('INSERT INTO storage_buckets(id,project_id,environment_id,name,is_public,file_size_limit,allowed_mime_types,versioning_enabled,created_by,cors_config,lifecycle_rules) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *,0::bigint AS file_count,0::bigint AS size_bytes', [id('bkt'),ctx.projectId,ctx.environmentId,data.name.toLowerCase(),Boolean(data.isPublic),bucketSizeLimit(data.fileSizeLimit??100*1024*1024),JSON.stringify(bucketMimeTypes(data.allowedMimeTypes)),data.versioningEnabled || false,ctx.userId || null,JSON.stringify(corsConfig),JSON.stringify(lifecycleRules)]))[0]; return bucket(row); }
  public async updateBucket(ctx: StorageOpContext, name: string, data: { isPublic?: boolean; fileSizeLimit?: number; allowedMimeTypes?: string[]; versioningEnabled?: boolean; corsConfig?: StorageCorsRule[]; lifecycleRules?: StorageLifecycleRule[] }): Promise<StorageBucketDef | null> { if (!['owner','admin','developer','service'].includes(ctx.role)) throw new Error('Bucket update is not allowed.'); const current = await this.getBucket(ctx,name); if (!current) return null; const corsConfig=normalizeCorsRules(data.corsConfig ?? current.corsConfig); const lifecycleRules=normalizeLifecycleRules(data.lifecycleRules ?? current.lifecycleRules); const row = (await postgres.query('UPDATE storage_buckets SET is_public=$2,file_size_limit=$3,allowed_mime_types=$4,versioning_enabled=$5,cors_config=$6,lifecycle_rules=$7,updated_at=now() WHERE id=$1 RETURNING *,0::bigint AS file_count,0::bigint AS size_bytes', [current.id,data.isPublic ?? current.isPublic,bucketSizeLimit(data.fileSizeLimit??current.fileSizeLimit),JSON.stringify(bucketMimeTypes(data.allowedMimeTypes===undefined?current.allowedMimeTypes:data.allowedMimeTypes)),data.versioningEnabled ?? current.versioningEnabled,JSON.stringify(corsConfig),JSON.stringify(lifecycleRules)]))[0]; return bucket(row); }
  public async deleteBucket(ctx:StorageOpContext,name:string):Promise<boolean>{
    requireBucketAccess(ctx,name);
    if(!['owner','admin','developer','service'].includes(ctx.role))throw new Error('Bucket deletion is not allowed.');
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=(await client.query('SELECT id FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,name.toLowerCase()])).rows[0];
      if(!row)return false;
      const active=(await client.query("SELECT EXISTS(SELECT 1 FROM storage_objects WHERE bucket_id=$1 AND deleted_at IS NULL) OR EXISTS(SELECT 1 FROM storage_multipart_uploads WHERE bucket_id=$1 AND parts_cleaned_at IS NULL) AS busy",[row.id])).rows[0];
      if(active.busy)throw new Error('Bucket is not empty or has pending uploads.');
      await client.query('DELETE FROM storage_buckets WHERE id=$1',[row.id]);return true;
    });
  }
  private allowed(bucketDef: StorageBucketDef, mime: string, size: number): void { if (size > (bucketDef.fileSizeLimit || 0)) throw new Error('File exceeds the bucket size limit.'); if (bucketDef.allowedMimeTypes?.length && !bucketDef.allowedMimeTypes.includes(mime)) throw new Error('MIME type is not allowed by this bucket.'); }
  // All object publication and multipart reservation mutations take this
  // transaction lock in the same order; no stale quota check can race a commit.
  private async lockOrganization(client:PoolClient,ctx:StorageOpContext):Promise<void>{
    const result=await client.query('SELECT id FROM projects WHERE id=$1 AND organization_id=$2',[ctx.projectId,ctx.organizationId]);
    if(result.rowCount!==1)throw new Error('Invalid storage organization scope.');
    // Fixed global lock precedes tenant lock for all managed byte mutations.
    // The inventory cap includes temporary and orphan bytes, even on DB failure.
    await client.query('SELECT pg_advisory_xact_lock(1111901778,5)');
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1),4)",['brisabase-storage:'+ctx.organizationId]);
  }
  private async assertPhysicalCapacity(delta:number):Promise<void>{
    const cap=Number(process.env.BRISABASE_STORAGE_PHYSICAL_CAP_BYTES||10*1024**3);
    if(!Number.isSafeInteger(cap)||cap<=0||!Number.isSafeInteger(delta)||delta<0)throw new Error('Invalid physical storage cap.');
    let used=0;
    for await(const entry of adapter.inventory('')){
      used+=entry.size;
      if(!Number.isSafeInteger(used)||used+delta>cap)throw Object.assign(new Error('Physical storage capacity exceeded, including staged and orphan bytes.'),{code:'PLAN_LIMIT_EXCEEDED'});
    }
    if(used+delta>cap)throw Object.assign(new Error('Physical storage capacity exceeded.'),{code:'PLAN_LIMIT_EXCEEDED'});
  }
  private async reconcileScope(ctx:StorageOpContext):Promise<{deleted:number;bytes:number}>{
    const grace=Number(process.env.BRISABASE_STORAGE_ORPHAN_GRACE_SECONDS??3600);
    if(!Number.isSafeInteger(grace)||grace<0)throw new Error('Invalid orphan grace period.');
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const valid=await client.query('SELECT 1 FROM project_environments WHERE id=$1 AND project_id=$2',[ctx.environmentId,ctx.projectId]);
      if(valid.rowCount!==1)throw new Error('Invalid storage environment scope.');
      const refs=(await client.query('SELECT storage_key FROM storage_objects WHERE project_id=$1 AND environment_id=$2 UNION SELECT storage_key FROM storage_object_versions WHERE project_id=$1 AND environment_id=$2',[ctx.projectId,ctx.environmentId])).rows;
      const keep=new Set<string>(refs.map(r=>r.storage_key));
      const pending=(await client.query('SELECT parts,obsolete_parts FROM storage_multipart_uploads WHERE project_id=$1 AND environment_id=$2 AND parts_cleaned_at IS NULL',[ctx.projectId,ctx.environmentId])).rows;
      for(const row of pending){for(const part of row.parts||[])keep.add(part.storageKey);for(const key of row.obsolete_parts||[])keep.add(key);}
      let deleted=0,bytes=0;const cutoff=Date.now()-grace*1000;
      // Only sweep known project/environment namespaces. Unknown namespaces
      // are intentionally not deleted; their bytes still count against the cap.
      for(const prefix of [`objects/${ctx.projectId}/${ctx.environmentId}/`,`multipart/${ctx.projectId}/${ctx.environmentId}/`]){
        const candidates:{key:string;size:number}[]=[];
        for await(const item of adapter.inventory(prefix)){if(!keep.has(item.key)&&item.lastModified<=cutoff)candidates.push(item);if(candidates.length>=100)break;}
        for(const item of candidates){await adapter.deleteObject(item.key);deleted++;bytes+=item.size;}
      }
      return {deleted,bytes};
    });
  }
  public async reconcileOrphans(ctx:StorageOpContext):Promise<{deleted:number;bytes:number}>{
    if(!['owner','admin'].includes(ctx.role)||ctx.apiKeyType)throw new Error('Orphan reconciliation requires a control-plane administrator.');
    return this.reconcileScope(ctx);
  }
  private async publishObject(client:PoolClient,ctx:StorageOpContext,bucketDef:StorageBucketDef,normalized:string,mime:string,size:number,checksum:string,options:StorageUploadOptions,writer:(key:string)=>Promise<{etag?:string}>,uploadId?:string):Promise<StorageObjectDef>{
    this.allowed(bucketDef,mime,size);
    const current=(await client.query('SELECT * FROM storage_objects WHERE bucket_id=$1 AND path=$2 FOR UPDATE',[bucketDef.id,normalized])).rows[0];
    if(options.signedUploadBucketId&&(options.signedUploadBucketId!==bucketDef.id||current))throw Object.assign(new Error('Signed upload may only create a new object in its original bucket.'),{code:'SIGNED_UPLOAD_CONFLICT'});
    options.authorizeWrite?.(current?object(current):null);
    const delta=bucketDef.versioningEnabled?size:Math.max(0,size-Number(current?.size||0));
    await localBillingEngine.assertStorageReservation(client,ctx.organizationId,delta,uploadId,ctx.projectId);
    const objectId=current?.id||id('obj'),objectVersion=current?Number(current.version)+1:1;
    // Immutable unique key: an aborted or ambiguous DB commit cannot replace
    // bytes referenced by an already-published metadata row.
    const key=storageKey(ctx,bucketDef.id,objectId,objectVersion)+'-'+randomUUID();
    await this.assertPhysicalCapacity(size);
    const uploaded=await writer(key);
    if(current&&bucketDef.versioningEnabled)await client.query('INSERT INTO storage_object_versions(id,object_id,bucket_id,project_id,environment_id,path,version,storage_key,size,mime_type,etag,checksum,metadata,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())',[id('ver'),current.id,current.bucket_id,current.project_id,current.environment_id,current.path,current.version,current.storage_key,current.size,current.mime_type,current.etag,current.checksum,JSON.stringify(current.metadata||{}),current.created_by]);
    const filename=path.posix.basename(normalized),extension=path.posix.extname(filename).replace(/^\./,'').toLowerCase();
    const row=current?(await client.query('UPDATE storage_objects SET storage_key=$2,mime_type=$3,size=$4,etag=$5,checksum=$6,metadata=$7,cache_control=$8,content_disposition=$9,version=$10,updated_by=$11,updated_at=now(),deleted_at=NULL,deleted_by=NULL WHERE id=$1 RETURNING *',[current.id,key,mime,size,uploaded.etag||null,checksum,JSON.stringify(options.metadata||{}),options.cacheControl||null,options.contentDisposition||'inline',objectVersion,ctx.userId||null])).rows[0]:(await client.query('INSERT INTO storage_objects(id,bucket_id,project_id,environment_id,path,name,extension,mime_type,size,etag,checksum,storage_key,metadata,cache_control,content_disposition,version,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,1,$16,$16) RETURNING *',[objectId,bucketDef.id,ctx.projectId,ctx.environmentId,normalized,filename,extension,mime,size,uploaded.etag||null,checksum,key,JSON.stringify(options.metadata||{}),options.cacheControl||null,options.contentDisposition||'inline',ctx.userId||null])).rows[0];
    await client.query('INSERT INTO storage_usage(project_id,environment_id,uploaded_bytes,uploads_count) VALUES($1,$2,$3,1) ON CONFLICT(project_id,environment_id) DO UPDATE SET uploaded_bytes=storage_usage.uploaded_bytes+EXCLUDED.uploaded_bytes,uploads_count=storage_usage.uploads_count+1',[ctx.projectId,ctx.environmentId,size]);
    return object(row);
  }
  public async upload(ctx:StorageOpContext,bucketName:string,rawPath:string,content:Buffer,mime:string,options:StorageUploadOptions={},transactionClient?:PoolClient):Promise<StorageObjectDef>{
    if (!Buffer.isBuffer(content)) throw new Error('Invalid storage content: Buffer required.');
    const fileSize = Buffer.byteLength(content);
    if (typeof bucketName !== 'string' || typeof rawPath !== 'string') throw new Error('Invalid storage path or bucket.');
    requireBucketAccess(ctx,bucketName);
    if (transactionClient && (bucketName.toLowerCase() !== HOSTING_BUCKET || (ctx as Partial<HostingStorageContext>)[hostingAccess] !== true)) throw new Error('Invalid internal storage transaction.');
    if (typeof mime !== 'string' || !mime || /[\r\n\x00]/.test(mime)) throw new Error('Invalid storage MIME type.');
    const normalized=StoragePathUtils.normalizePath(rawPath);
    if(!normalized)throw new Error('Invalid object path.');
    if(fileSize>MAX_DIRECT_BYTES)throw Object.assign(new Error('Direct upload exceeds 100 MiB; use multipart.'),{code:'UPLOAD_TOO_LARGE'});
    assertStorageBuffer(normalized,mime,content);
    await scanStorageContent(fileSize,()=>Readable.from([content]));
    const write=async (client:PoolClient)=>{
      await this.lockOrganization(client,ctx);
      const row=(await client.query('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase()])).rows[0];
      if(!row)throw new Error('Bucket not found.');
      return this.publishObject(client,ctx,bucket(row),normalized,mime,fileSize,createHash('sha256').update(content).digest('hex'),options,key=>adapter.putObject(key,content,mime));
    };
    return transactionClient ? write(transactionClient) : postgres.transaction(write);
  }

  /** Remove only the exact release namespace while the caller holds the site
   * and deployment locks. Physical objects are reconciled after DB commit. */
  public async pruneHostingObjects(client:PoolClient,ctx:StorageOpContext,siteId:string,deploymentId:string):Promise<number>{
    requireBucketAccess(ctx,HOSTING_BUCKET);
    if(!/^site_[a-f0-9]{20}$/.test(siteId)||!/^deploy_[a-f0-9]{20}$/.test(deploymentId))throw new Error('Invalid hosting cleanup scope.');
    await this.lockOrganization(client,ctx);
    const prefix=`sites/${siteId}/${deploymentId}/`;
    const result=await client.query(
      'DELETE FROM storage_objects o USING storage_buckets b,projects p WHERE o.bucket_id=b.id AND p.id=b.project_id AND p.organization_id=$1 AND b.project_id=$2 AND b.environment_id=$3 AND b.name=$4 AND o.project_id=b.project_id AND o.environment_id=b.environment_id AND left(o.path,length($5))=$5',
      [ctx.organizationId,ctx.projectId,ctx.environmentId,HOSTING_BUCKET,prefix]);
    return result.rowCount||0;
  }

  /** Read and hash the actual immutable S3 bytes before sealing/activating a
   * Hosting release. No nested pool checkout or public download accounting. */
  public async verifyHostingObject(client:PoolClient,ctx:StorageOpContext,rawPath:string,size:number,expected?:string):Promise<string>{
    requireBucketAccess(ctx,HOSTING_BUCKET);
    const normalized=StoragePathUtils.normalizePath(rawPath);
    if(!normalized||!Number.isSafeInteger(size)||size<=0||size>10*1024*1024)throw new Error('Invalid hosting artifact size or path.');
    const row=(await client.query('SELECT o.size,o.checksum,o.storage_key FROM storage_objects o JOIN storage_buckets b ON b.id=o.bucket_id JOIN projects p ON p.id=b.project_id WHERE p.organization_id=$1 AND b.project_id=$2 AND b.environment_id=$3 AND b.name=$4 AND o.path=$5 AND o.deleted_at IS NULL',[ctx.organizationId,ctx.projectId,ctx.environmentId,HOSTING_BUCKET,normalized])).rows[0];
    if(!row||Number(row.size)!==size||typeof row.checksum!=='string'||!/^[a-f0-9]{64}$/.test(row.checksum)||(expected!==undefined&&expected!==row.checksum))throw new Error('Hosting artifact metadata verification failed.');
    const stream=await adapter.getObjectStream(row.storage_key);
    if(!stream)throw new Error('Hosting artifact bytes not found.');
    const digest=createHash('sha256');let seen=0;
    try{
      for await(const chunk of stream){
        const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
        seen+=bytes.length;
        if(seen>size)throw new Error('Hosting artifact exceeds declared size.');
        digest.update(bytes);
      }
      if(seen!==size||digest.digest('hex')!==row.checksum)throw new Error('Hosting artifact checksum verification failed.');
      return row.checksum;
    }finally{stream.destroy();}
  }
  public async listObjects(ctx: StorageOpContext, bucketName: string, options: { prefix?: string; limit?: number; offset?: number } = {}): Promise<{ objects: StorageObjectDef[]; total: number }> { const bucketDef = await this.getBucket(ctx,bucketName); if (!bucketDef) throw new Error('Bucket not found.'); const prefix = options.prefix ? StoragePathUtils.normalizePrefix(options.prefix) : ''; if (options.prefix && prefix === null) throw new Error('Invalid object prefix.'); const count = await postgres.query<{ count: string }>('SELECT count(*)::text AS count FROM storage_objects WHERE bucket_id=$1 AND deleted_at IS NULL AND left(path,length($2))=$2',[bucketDef.id,prefix]); const rows = await postgres.query('SELECT * FROM storage_objects WHERE bucket_id=$1 AND deleted_at IS NULL AND left(path,length($2))=$2 ORDER BY path LIMIT $3 OFFSET $4',[bucketDef.id,prefix,Math.min(Math.max(options.limit || 100,1),1000),Math.max(options.offset || 0,0)]); return { objects: rows.map(object), total: Number(count[0]?.count || 0) }; }
  public async object(ctx: StorageOpContext, bucketName: string, rawPath: string): Promise<StorageObjectDef | null> { const bucketDef = await this.getBucket(ctx,bucketName); const normalized = StoragePathUtils.normalizePath(rawPath); if (!bucketDef || !normalized) return null; const row = (await postgres.query('SELECT * FROM storage_objects WHERE bucket_id=$1 AND path=$2 AND deleted_at IS NULL',[bucketDef.id,normalized]))[0]; return row ? object(row) : null; }
  public async stream(ctx: StorageOpContext, bucketName: string, rawPath: string, range?: { start: number; end?: number },expected?:{id:string;version:number}): Promise<{ object: StorageObjectDef; stream: Readable } | null> { const found = await this.object(ctx,bucketName,rawPath); if (!found||(expected&&(found.id!==expected.id||found.version!==expected.version))) return null; const stream = await adapter.getObjectStream(found.storageKey,range); if (!stream) return null; await postgres.execute('INSERT INTO storage_usage(project_id,environment_id,downloaded_bytes,downloads_count) VALUES($1,$2,$3,1) ON CONFLICT(project_id,environment_id) DO UPDATE SET downloaded_bytes=storage_usage.downloaded_bytes+EXCLUDED.downloaded_bytes,downloads_count=storage_usage.downloads_count+1',[ctx.projectId,ctx.environmentId,range?.end!==undefined ? range.end-range.start+1 : found.size]); return { object: found, stream }; }
  public async remove(ctx:StorageOpContext,bucketName:string,rawPath:string,soft=true,expected?:{id:string;version:number}):Promise<boolean>{
    requireBucketAccess(ctx,bucketName);
    const normalized=StoragePathUtils.normalizePath(rawPath);if(!normalized)return false;
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=(await client.query('SELECT o.id,o.version FROM storage_objects o JOIN storage_buckets b ON b.id=o.bucket_id WHERE b.project_id=$1 AND b.environment_id=$2 AND b.name=$3 AND o.path=$4 AND o.deleted_at IS NULL FOR UPDATE OF o',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase(),normalized])).rows[0];
      if(!row)return false;
      if(expected&&(row.id!==expected.id||Number(row.version)!==expected.version))throw Object.assign(new Error('Object version changed; reload before deleting.'),{code:'STORAGE_VERSION_CONFLICT'});
      if(soft)await client.query('UPDATE storage_objects SET deleted_at=now(),deleted_by=$2 WHERE id=$1',[row.id,ctx.userId||null]);
      else await client.query('DELETE FROM storage_objects WHERE id=$1',[row.id]);
      // Physical deletion is deferred to inventory reconciliation after commit.
      return true;
    });
  }
  public async restore(ctx:StorageOpContext,bucketName:string,rawPath:string,authorizeWrite?:StorageUploadOptions['authorizeWrite']):Promise<StorageObjectDef|null>{
    requireBucketAccess(ctx,bucketName);
    const normalized=StoragePathUtils.normalizePath(rawPath);if(!normalized)return null;
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const deleted=(await client.query('SELECT o.* FROM storage_objects o JOIN storage_buckets b ON b.id=o.bucket_id WHERE b.project_id=$1 AND b.environment_id=$2 AND b.name=$3 AND o.path=$4 AND o.deleted_at IS NOT NULL FOR UPDATE OF o',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase(),normalized])).rows[0];
      if(!deleted)return null;
      authorizeWrite?.(object(deleted));
      await scanStorageContent(Number(deleted.size),()=>adapter.getObjectStream(deleted.storage_key));
      const row=(await client.query('UPDATE storage_objects SET deleted_at=NULL,deleted_by=NULL,updated_at=now() WHERE id=$1 RETURNING *',[deleted.id])).rows[0];
      return row?object(row):null;
    });
  }
  public async versions(ctx: StorageOpContext, bucketName: string, rawPath: string): Promise<StorageObjectVersionDef[]> { const found = await this.object(ctx,bucketName,rawPath); if (!found) throw new Error('Object not found.'); return (await postgres.query('SELECT * FROM storage_object_versions WHERE object_id=$1 ORDER BY version DESC',[found.id])).map(version); }
  /** Restore an immutable retained revision as a NEW version. Compare-and-swap
   * prevents two callers authorizing the same stale revision from overwriting
   * each other. Historical bytes are checksummed before publishing. */
  public async restoreVersion(ctx:StorageOpContext,bucketName:string,rawPath:string,targetVersion:number,expected:{id:string;version:number}):Promise<StorageObjectDef>{
    requireBucketAccess(ctx,bucketName);
    const normalized=StoragePathUtils.normalizePath(rawPath);
    if(!normalized||!Number.isSafeInteger(targetVersion)||targetVersion<1||!Number.isSafeInteger(expected.version)||targetVersion>=expected.version)throw new Error('Invalid version restoration input.');
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const b=(await client.query('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase()])).rows[0];
      if(!b||!b.versioning_enabled)throw new Error('Versioned bucket not found.');
      const current=(await client.query('SELECT * FROM storage_objects WHERE bucket_id=$1 AND path=$2 AND deleted_at IS NULL FOR UPDATE',[b.id,normalized])).rows[0];
      if(!current||current.id!==expected.id||Number(current.version)!==expected.version)throw Object.assign(new Error('Object version changed; reload before restoring.'),{code:'STORAGE_VERSION_CONFLICT'});
      const old=(await client.query('SELECT * FROM storage_object_versions WHERE object_id=$1 AND bucket_id=$2 AND project_id=$3 AND environment_id=$4 AND path=$5 AND version=$6',[current.id,b.id,ctx.projectId,ctx.environmentId,normalized,targetVersion])).rows[0];
      if(!old)throw Object.assign(new Error('Historical object version not found.'),{code:'STORAGE_VERSION_NOT_FOUND'});
      const size=Number(old.size),checksum=String(old.checksum||'');
      if(!Number.isSafeInteger(size)||size<0||size>MAX_MULTIPART_BYTES||!(/^[a-f0-9]{64}$/).test(checksum))throw new Error('Historical version cannot be verified.');
      this.allowed(bucket(b),old.mime_type,size);
      const disk=await statfs(tmpdir());
      if(disk.bavail*disk.bsize<size+64*1024*1024)throw new Error('Insufficient staging disk capacity.');
      const dir=await mkdtemp(path.join(tmpdir(),'brisabase-version-')),file=path.join(dir,'object');
      try{
        const handle=await open(file,'wx',0o600),hash=createHash('sha256');
        let seen=0;
        try{
          const source=await adapter.getObjectStream(old.storage_key);if(!source)throw new Error('Historical object bytes are missing.');
          try{for await(const chunk of source){const bytes=Buffer.from(chunk);seen+=bytes.length;if(seen>size)throw new Error('Historical object size mismatch.');hash.update(bytes);await handle.writeFile(bytes);}}finally{source.destroy();}
        }finally{await handle.close();}
        if(seen!==size||hash.digest('hex')!==checksum)throw new Error('Historical object checksum mismatch.');
        await assertStorageFile(normalized,old.mime_type,file,size);
        await scanStorageContent(size,()=>createReadStream(file));
        return await this.publishObject(client,ctx,bucket(b),normalized,old.mime_type,size,checksum,{metadata:old.metadata||{},cacheControl:current.cache_control||undefined,contentDisposition:current.content_disposition||'inline'},key=>adapter.putObjectStream(key,createReadStream(file),old.mime_type,size,checksum));
      }finally{await rm(dir,{recursive:true,force:true});}
    });
  }
  public async usage(ctx: StorageOpContext): Promise<StorageUsageDef> { const buckets = await this.listBuckets(hostingStorageContext(ctx)); const usage = (await postgres.query<any>('SELECT * FROM storage_usage WHERE project_id=$1 AND environment_id=$2',[ctx.projectId,ctx.environmentId]))[0] || {}; return { projectId: ctx.projectId, environmentId: ctx.environmentId, totalFiles: buckets.reduce((total,item) => total+item.fileCount,0), totalBytes: buckets.reduce((total,item) => total+item.sizeBytes,0), bucketCount: buckets.length, uploadedBytes: Number(usage.uploaded_bytes || 0), downloadedBytes: Number(usage.downloaded_bytes || 0), uploadsCount: Number(usage.uploads_count || 0), downloadsCount: Number(usage.downloads_count || 0) }; }
  /** Copy/move only the authorized immutable source revision. Destination
   * conflicts, including tombstones, are decided within the same lock. */
  private async transferObject(ctx:StorageOpContext,bucketName:string,fromRaw:string,toRaw:string,move:boolean,expected?:{id:string;version:number},authorize?:(source:StorageObjectDef,destination:string)=>void):Promise<StorageObjectDef>{
    requireBucketAccess(ctx,bucketName);
    const from=StoragePathUtils.normalizePath(fromRaw),to=StoragePathUtils.normalizePath(toRaw);
    if(!from||!to||from===to)throw new Error('Source object or destination path is invalid.');
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const b=(await client.query('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase()])).rows[0];
      if(!b)throw Object.assign(new Error('Bucket not found.'),{code:'OBJECT_NOT_FOUND'});
      const source=(await client.query('SELECT * FROM storage_objects WHERE bucket_id=$1 AND path=$2 AND deleted_at IS NULL FOR UPDATE',[b.id,from])).rows[0];
      if(!source)throw Object.assign(new Error('Source object not found.'),{code:'OBJECT_NOT_FOUND'});
      if(expected&&(source.id!==expected.id||Number(source.version)!==expected.version))throw Object.assign(new Error('Source version changed; reload before transferring.'),{code:'STORAGE_VERSION_CONFLICT'});
      authorize?.(object(source),to);
      const destination=(await client.query('SELECT id FROM storage_objects WHERE bucket_id=$1 AND path=$2 FOR UPDATE',[b.id,to])).rows[0];
      if(destination)throw Object.assign(new Error('Destination object already exists.'),{code:'STORAGE_VERSION_CONFLICT'});
      if(move){
        await scanStorageContent(Number(source.size),()=>adapter.getObjectStream(source.storage_key));
        // A rename preserves the object ID, physical key, owner and all
        // historical revisions. No duplicate bytes or intermediate state.
        const filename=path.posix.basename(to),extension=path.posix.extname(filename).replace(/^\./,'').toLowerCase();
        await client.query('UPDATE storage_object_versions SET path=$2 WHERE object_id=$1',[source.id,to]);
        const renamed=(await client.query('UPDATE storage_objects SET path=$2,name=$3,extension=$4,updated_by=$5,updated_at=now() WHERE id=$1 RETURNING *',[source.id,to,filename,extension,ctx.userId||null])).rows[0];
        return object(renamed);
      }
      const size=Number(source.size),checksum=String(source.checksum||'');
      if(!Number.isSafeInteger(size)||size<0||size>MAX_MULTIPART_BYTES||!(/^[a-f0-9]{64}$/).test(checksum))throw new Error('Source object cannot be verified.');
      this.allowed(bucket(b),source.mime_type,size);
      const disk=await statfs(tmpdir());
      if(disk.bavail*disk.bsize<size+64*1024*1024)throw new Error('Insufficient staging disk capacity.');
      const dir=await mkdtemp(path.join(tmpdir(),'brisabase-copy-')),file=path.join(dir,'object');
      try{
        const handle=await open(file,'wx',0o600),hash=createHash('sha256');let seen=0;
        try{
          const stream=await adapter.getObjectStream(source.storage_key);if(!stream)throw new Error('Source object bytes are unavailable.');
          try{for await(const chunk of stream){const bytes=Buffer.from(chunk);seen+=bytes.length;if(seen>size)throw new Error('Source object size mismatch.');hash.update(bytes);await handle.writeFile(bytes);}}finally{stream.destroy();}
        }finally{await handle.close();}
        if(seen!==size||hash.digest('hex')!==checksum)throw new Error('Source object checksum mismatch.');
        await assertStorageFile(to,source.mime_type,file,size);
        await scanStorageContent(size,()=>createReadStream(file));
        return await this.publishObject(client,ctx,bucket(b),to,source.mime_type,size,checksum,{metadata:source.metadata||{},cacheControl:source.cache_control||undefined,contentDisposition:source.content_disposition||'inline'},key=>adapter.putObjectStream(key,createReadStream(file),source.mime_type,size,checksum));
      }finally{await rm(dir,{recursive:true,force:true});}
    });
  }
  public async copyObject(ctx:StorageOpContext,bucketName:string,from:string,to:string,expected?:{id:string;version:number},authorize?:(source:StorageObjectDef,destination:string)=>void):Promise<StorageObjectDef>{return this.transferObject(ctx,bucketName,from,to,false,expected,authorize);}
  public async moveObject(ctx:StorageOpContext,bucketName:string,from:string,to:string,expected?:{id:string;version:number},authorize?:(source:StorageObjectDef,destination:string)=>void):Promise<StorageObjectDef>{return this.transferObject(ctx,bucketName,from,to,true,expected,authorize);}
  private lifecycleTimer:NodeJS.Timeout|null=null;
  private reconciliationCursor='';
  private lifecycleRunning=false;
  public startLifecycleScheduler():void{
    if(this.lifecycleTimer)return;
    // Production remains hourly. A shorter interval is only available in
    // the already explicitly disposable release qualification environment.
    const seconds=Number(process.env.BRISABASE_STORAGE_LIFECYCLE_TEST_INTERVAL_SECONDS??3600);
    if(!Number.isSafeInteger(seconds)||seconds<5||seconds>3600||(seconds!==3600&&process.env.BRISABASE_DISPOSABLE_RECOVERY_FIXTURE!=='true'))throw new Error('Invalid lifecycle scheduler interval.');
    this.lifecycleTimer=setInterval(()=>{
      if(this.lifecycleRunning)return;
      this.lifecycleRunning=true;
      void this.sweepLifecycle().catch(()=>{console.warn('Storage lifecycle sweep failed; retry on next interval.');}).finally(()=>{this.lifecycleRunning=false;});
    },seconds*1000);
    this.lifecycleTimer.unref?.();
  }
  public stopLifecycleScheduler():void{if(this.lifecycleTimer)clearInterval(this.lifecycleTimer);this.lifecycleTimer=null;}
  public async sweepLifecycle():Promise<{buckets:number;expiredObjects:number;abortedMultipart:number}>{
    const expired=await postgres.query<any>("SELECT m.id,m.project_id,m.environment_id,p.organization_id FROM storage_multipart_uploads m JOIN projects p ON p.id=m.project_id WHERE m.status='pending' AND m.expires_at<=now() ORDER BY m.expires_at LIMIT 100");
    let expiredUploads=0;
    for(const row of expired)if(await this.abortMultipart(hostingStorageContext({organizationId:row.organization_id,projectId:row.project_id,environmentId:row.environment_id,role:'service',userId:'storage-lifecycle',bypassRls:true}),row.id))expiredUploads++;
    const cleanup=await postgres.query<{id:string}>("SELECT id FROM storage_multipart_uploads WHERE status IN ('completed','aborted') AND parts_cleaned_at IS NULL ORDER BY updated_at LIMIT 100");
    for(const row of cleanup)await this.cleanupMultipart(row.id).catch(()=>undefined);
    const scopes=await postgres.query<any>("SELECT e.id AS environment_id,e.project_id,p.organization_id FROM project_environments e JOIN projects p ON p.id=e.project_id WHERE e.id>$1 ORDER BY e.id LIMIT 20",[this.reconciliationCursor]);
    for(const scope of scopes){await this.reconcileScope({organizationId:scope.organization_id,projectId:scope.project_id,environmentId:scope.environment_id,role:'service',userId:'storage-lifecycle',bypassRls:true}).catch(()=>undefined);this.reconciliationCursor=scope.environment_id;}
    if(scopes.length<20)this.reconciliationCursor='';
    const rows=await postgres.query<any>("SELECT b.name,b.project_id,b.environment_id,p.organization_id FROM storage_buckets b JOIN projects p ON p.id=b.project_id WHERE b.lifecycle_rules<>'[]'::jsonb AND b.name<>'bb-hosting'");let expiredObjects=0,abortedMultipart=expiredUploads;for(const row of rows){const result=await this.applyLifecycle({organizationId:row.organization_id,projectId:row.project_id,environmentId:row.environment_id,role:'service',userId:'storage-lifecycle',bypassRls:true},row.name);expiredObjects+=result.expiredObjects;abortedMultipart+=result.abortedMultipart;}return{buckets:rows.length,expiredObjects,abortedMultipart};}

  private async lockedMultipart(client:PoolClient,ctx:StorageOpContext,uploadId:string):Promise<any>{
    const row=(await client.query('SELECT m.*,b.name AS bucket_name,b.file_size_limit,b.allowed_mime_types,b.versioning_enabled FROM storage_multipart_uploads m JOIN storage_buckets b ON b.id=m.bucket_id AND b.project_id=m.project_id AND b.environment_id=m.environment_id WHERE m.id=$1 AND m.project_id=$2 AND m.environment_id=$3 AND (m.created_by IS NOT DISTINCT FROM $4 OR $5) FOR UPDATE OF m,b',[uploadId,ctx.projectId,ctx.environmentId,ctx.userId||null,ctx.bypassRls===true&&ctx.role==='service'])).rows[0];
    return row&&bucketAccessible(ctx,row.bucket_name)?row:null;
  }
  private async cleanupMultipart(uploadId:string):Promise<void>{
    const row=(await postgres.query<any>("SELECT parts,obsolete_parts,storage_key FROM storage_multipart_uploads WHERE id=$1 AND status IN ('completed','aborted') AND parts_cleaned_at IS NULL",[uploadId]))[0];
    if(!row)return;
    const keys=[...(row.parts||[]).map((p:any)=>p.storageKey),...(row.obsolete_parts||[])];
    for(const key of new Set<string>(keys)){
      if(typeof key!=='string'||!key.startsWith(row.storage_key+'/'))throw new Error('Invalid multipart cleanup key.');
      await adapter.deleteObject(key);
    }
    await postgres.execute("UPDATE storage_multipart_uploads SET parts_cleaned_at=now() WHERE id=$1 AND status IN ('completed','aborted')",[uploadId]);
  }
  public async initiateMultipart(ctx:StorageOpContext,bucketName:string,rawPath:string,mimeType:string,options:StorageUploadOptions={},expiresInSeconds=86400):Promise<StorageMultipartUploadDef>{
    requireBucketAccess(ctx,bucketName);
    const normalized=StoragePathUtils.normalizePath(rawPath);
    if(!normalized||!ctx.userId)throw new Error('Object path or upload owner is invalid.');
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=(await client.query('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase()])).rows[0];
      if(!row)throw new Error('Bucket not found.');
      this.allowed(bucket(row),mimeType,0);
      const count=(await client.query("SELECT count(*)::int AS count FROM storage_multipart_uploads m JOIN projects p ON p.id=m.project_id WHERE p.organization_id=$1 AND m.status='pending'",[ctx.organizationId])).rows[0];
      if(Number(count.count)>=32)throw new Error('Too many pending multipart uploads.');
      const uploadId=id('mpu'),expiresAt=new Date(Date.now()+Math.min(Math.max(expiresInSeconds,900),7*86400)*1000).toISOString();
      await client.query("INSERT INTO storage_multipart_uploads(id,bucket_id,project_id,environment_id,path,storage_key,status,expires_at,created_by,mime_type,metadata,cache_control,content_disposition,parts,uploaded_bytes,updated_at) VALUES($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10,$11,$12,'[]'::jsonb,0,now())",[uploadId,row.id,ctx.projectId,ctx.environmentId,normalized,`multipart/${ctx.projectId}/${ctx.environmentId}/${uploadId}`,expiresAt,ctx.userId,mimeType,JSON.stringify(options.metadata||{}),options.cacheControl||null,options.contentDisposition||'inline']);
      return {id:uploadId,bucketId:row.id,projectId:ctx.projectId,environmentId:ctx.environmentId,path:normalized,mimeType,expiresAt,createdAt:new Date().toISOString(),createdBy:ctx.userId};
    });
  }
  public async multipartStatus(ctx:StorageOpContext,uploadId:string):Promise<any|null>{
    const row=(await postgres.query<any>('SELECT m.*,b.name AS bucket_name FROM storage_multipart_uploads m JOIN storage_buckets b ON b.id=m.bucket_id AND b.project_id=m.project_id AND b.environment_id=m.environment_id WHERE m.id=$1 AND m.project_id=$2 AND m.environment_id=$3 AND (m.created_by IS NOT DISTINCT FROM $4 OR $5)',[uploadId,ctx.projectId,ctx.environmentId,ctx.userId||null,ctx.bypassRls===true&&ctx.role==='service']))[0];
    return row&&bucketAccessible(ctx,row.bucket_name)?{id:row.id,bucketId:row.bucket_id,bucketName:row.bucket_name,projectId:row.project_id,environmentId:row.environment_id,path:row.path,mimeType:row.mime_type,status:row.status,expiresAt:row.expires_at,createdAt:row.created_at,createdBy:row.created_by,parts:(row.parts||[]).map((p:any)=>({partNumber:p.partNumber,size:p.size,etag:p.etag,checksum:p.checksum})),uploadedBytes:Number(row.uploaded_bytes||0)}:null;
  }
  private activePartReceivers=0;
  public async uploadMultipartPart(ctx:StorageOpContext,uploadId:string,partNumber:number,content:Buffer,expectedChecksum?:string):Promise<{partNumber:number;size:number;etag?:string;checksum:string}>{
    return this.receiveMultipartPart(ctx,uploadId,partNumber,Readable.from([content]),expectedChecksum,content.length);
  }
  // Authenticate at the route before consuming the request body. Bound disk
  // staging and concurrency before reading, and hash while streaming.
  public async receiveMultipartPart(ctx:StorageOpContext,uploadId:string,partNumber:number,source:Readable,expectedChecksum?:string,declaredSize?:number):Promise<{partNumber:number;size:number;etag?:string;checksum:string}>{
    if(!Number.isInteger(partNumber)||partNumber<1||partNumber>10000)throw new Error('Invalid multipart part number.');
    if(declaredSize!==undefined&&(!Number.isSafeInteger(declaredSize)||declaredSize<=0||declaredSize>MAX_PART_BYTES))throw Object.assign(new Error('Multipart part size exceeds allowed limit or is empty.'),{code:declaredSize>MAX_PART_BYTES?'PART_TOO_LARGE':'INVALID_PART'});
    if(expectedChecksum!==undefined&&!/^[a-f0-9]{64}$/i.test(expectedChecksum))throw new Error('Invalid multipart checksum.');
    if(this.activePartReceivers>=MAX_PART_RECEIVERS)throw Object.assign(new Error('Too many active multipart part receivers; retry this part.'),{code:'PART_RECEIVERS_BUSY'});
    this.activePartReceivers++;
    let dir:string|undefined;
    try{
      const disk=await statfs(tmpdir());
      if(disk.bavail*disk.bsize<MAX_PART_RECEIVERS*MAX_PART_BYTES+64*1024*1024)throw new Error('Insufficient multipart staging disk capacity.');
      dir=await mkdtemp(path.join(tmpdir(),'brisabase-part-'));
      const file=path.join(dir,'part');
      const handle=await open(file,'wx',0o600);
      const hash=createHash('sha256');let size=0;
      try{
        // Stop reading on oversize without automatically destroying the
        // HTTP socket, so the route can return an explicit 413 response.
        for await(const chunk of source.iterator({destroyOnReturn:false})){
          const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
          size+=bytes.length;
          if(size>MAX_PART_BYTES||(declaredSize!==undefined&&size>declaredSize))throw Object.assign(new Error('Multipart part exceeds allowed size.'),{code:'PART_TOO_LARGE'});
          hash.update(bytes);
          await handle.writeFile(bytes);
        }
      }finally{await handle.close();}
      if(size===0||(declaredSize!==undefined&&size!==declaredSize))throw new Error('Multipart part is empty or incomplete.');
      const checksum=hash.digest('hex');
      if(expectedChecksum!==undefined&&expectedChecksum.toLowerCase()!==checksum)throw new Error('Multipart part checksum mismatch.');
      return await this.commitMultipartPart(ctx,uploadId,partNumber,file,size,checksum);
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true});}finally{this.activePartReceivers--;}
    }
  }
  private async commitMultipartPart(ctx:StorageOpContext,uploadId:string,partNumber:number,file:string,size:number,checksum:string):Promise<{partNumber:number;size:number;etag?:string;checksum:string}>{
    return postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=await this.lockedMultipart(client,ctx,uploadId);
      if(!row||row.status!=='pending'||new Date(row.expires_at).getTime()<=Date.now())throw new Error('Multipart upload not found or expired.');
      const parts:any[]=row.parts||[],previous=parts.find(p=>Number(p.partNumber)===partNumber);
      if(previous?.checksum===checksum&&Number(previous.size)===size)return {partNumber,size:size,etag:previous.etag||undefined,checksum};
      const uploaded=Number(row.uploaded_bytes||0)-Number(previous?.size||0)+size;
      if(uploaded>Math.min(Number(row.file_size_limit),MAX_MULTIPART_BYTES))throw new Error('Multipart upload exceeds the bucket or staging size limit.');
      // Replaced bytes are retained until terminal cleanup; count them against
      // the quota as well. Identical retries do not create new bytes.
      await localBillingEngine.assertStorageReservation(client,ctx.organizationId,size,undefined,ctx.projectId);
      const key=`${row.storage_key}/part-${String(partNumber).padStart(5,'0')}-${randomUUID()}`;
      await this.assertPhysicalCapacity(size);
      const result=await adapter.putObjectStream(key,createReadStream(file),'application/octet-stream',size,checksum);
      const next=parts.filter(p=>Number(p.partNumber)!==partNumber);
      next.push({partNumber,size:size,etag:result.etag||null,checksum,storageKey:key});next.sort((a,b)=>a.partNumber-b.partNumber);
      const obsolete=[...(row.obsolete_parts||[]),...(previous?[previous.storageKey]:[])];
      await client.query('UPDATE storage_multipart_uploads SET parts=$2,uploaded_bytes=$3,obsolete_parts=$4,obsolete_bytes=obsolete_bytes+$5,updated_at=now() WHERE id=$1',[uploadId,JSON.stringify(next),uploaded,JSON.stringify(obsolete),Number(previous?.size||0)]);
      return {partNumber,size:size,etag:result.etag,checksum};
    });
  }
  private activeCompletions=0;
  public async completeMultipart(ctx:StorageOpContext,uploadId:string,expectedChecksum?:string,authorizeWrite?:StorageUploadOptions['authorizeWrite']):Promise<StorageObjectDef>{
    if(this.activeCompletions>=MAX_COMPLETIONS)throw Object.assign(new Error('Too many multipart completions; retry.'),{code:'COMPLETIONS_BUSY'});
    this.activeCompletions++;
    try{return await this.assembleMultipart(ctx,uploadId,expectedChecksum,authorizeWrite);}finally{this.activeCompletions--;}
  }
  private async assembleMultipart(ctx:StorageOpContext,uploadId:string,expectedChecksum?:string,authorizeWrite?:StorageUploadOptions['authorizeWrite']):Promise<StorageObjectDef>{
    if(expectedChecksum!==undefined&&!/^[a-f0-9]{64}$/i.test(expectedChecksum))throw new Error('Invalid multipart checksum.');
    const result=await postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=await this.lockedMultipart(client,ctx,uploadId);
      if(!row)throw new Error('Multipart upload not found.');
      if(row.status==='completed'&&row.completed_object){
        if(expectedChecksum&&row.completed_object.checksum!==expectedChecksum.toLowerCase())throw new Error('Multipart checksum mismatch.');
        return row.completed_object as StorageObjectDef;
      }
      if(row.status!=='pending'||new Date(row.expires_at).getTime()<=Date.now())throw new Error('Multipart upload not found or expired.');
      const parts:any[]=row.parts||[];
      if(!parts.length||parts.some((p,i)=>Number(p.partNumber)!==i+1||!/^[a-f0-9]{64}$/.test(p.checksum||'')))throw new Error('Multipart parts must be contiguous and checksummed; resend legacy parts.');
      const total=parts.reduce((sum,p)=>sum+Number(p.size),0);
      if(total!==Number(row.uploaded_bytes)||total>Math.min(Number(row.file_size_limit),MAX_MULTIPART_BYTES))throw new Error('Invalid multipart size.');
      const disk=await statfs(tmpdir());
      if(disk.bavail*disk.bsize<total+64*1024*1024)throw new Error('Insufficient staging disk capacity.');
      const dir=await mkdtemp(path.join(tmpdir(),'brisabase-multipart-')),file=path.join(dir,'object');
      try{
        const handle=await open(file,'wx',0o600);
        const hash=createHash('sha256');
        try{
          for(const part of parts){
            if(!String(part.storageKey).startsWith(row.storage_key+'/'))throw new Error('Invalid part storage key.');
            const stream=await adapter.getObjectStream(part.storageKey);if(!stream)throw new Error('Multipart part missing.');
            const partHash=createHash('sha256');let seen=0;
            try{for await(const chunk of stream){
              const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);seen+=bytes.length;
              if(seen>Number(part.size))throw new Error('Multipart part size mismatch.');
              partHash.update(bytes);hash.update(bytes);await handle.writeFile(bytes);
            }}finally{stream.destroy();}
            if(seen!==Number(part.size)||partHash.digest('hex')!==part.checksum)throw new Error('Multipart part checksum mismatch.');
          }
        }finally{await handle.close();}
        const checksum=hash.digest('hex');
        if(expectedChecksum&&expectedChecksum.toLowerCase()!==checksum)throw new Error('Multipart checksum mismatch.');
        await assertStorageFile(row.path,row.mime_type,file,total);
        try{await scanStorageContent(total,()=>createReadStream(file));}
        catch(error){
          if(!(error instanceof Error)||(error as Error&{code?:string}).code!=='STORAGE_MALWARE_DETECTED')throw error;
          // Reject this upload atomically while its scope and row are locked.
          // Terminal state is committed before staged bytes are removed.
          await client.query("UPDATE storage_multipart_uploads SET status='aborted',updated_at=now() WHERE id=$1",[uploadId]);
          return null;
        }
        const def=bucket({...row,id:row.bucket_id,name:row.bucket_name});
        const value=await this.publishObject(client,ctx,def,row.path,row.mime_type,total,checksum,{authorizeWrite,metadata:row.metadata||{},cacheControl:row.cache_control||undefined,contentDisposition:row.content_disposition||'inline'},key=>adapter.putObjectStream(key,createReadStream(file),row.mime_type,total,checksum),uploadId);
        await client.query("UPDATE storage_multipart_uploads SET status='completed',completed_object=$2,updated_at=now() WHERE id=$1",[uploadId,JSON.stringify(value)]);
        return value;
      }finally{await rm(dir,{recursive:true,force:true});}
    });
    // Terminal state is committed before cleanup. Retry cleanup on later sweeps.
    await this.cleanupMultipart(uploadId).catch(()=>undefined);
    if(result===null)throw Object.assign(new Error('File rejected by malware scanner.'),{code:'STORAGE_MALWARE_DETECTED'});
    return result;
  }
  public async abortMultipart(ctx:StorageOpContext,uploadId:string):Promise<boolean>{
    const result=await postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const row=await this.lockedMultipart(client,ctx,uploadId);
      if(!row||!['pending','aborted'].includes(row.status))return false;
      if(row.status==='pending')await client.query("UPDATE storage_multipart_uploads SET status='aborted',updated_at=now() WHERE id=$1",[uploadId]);
      return true;
    });
    if(result)await this.cleanupMultipart(uploadId).catch(()=>undefined);
    return result;
  }
  private activeTransforms=0;
  public async transformImage(ctx:StorageOpContext,bucketName:string,rawPath:string,options:StorageImageTransformOptions,expected?:{id:string;version:number}):Promise<{buffer:Buffer;mimeType:string;etag:string}>{
    const numeric=(value:unknown,min:number,max:number)=>{if(value===undefined)return undefined;if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new Error('Invalid image transform parameter.');return value;};
    const width=numeric(options.width,1,4096),height=numeric(options.height,1,4096),rotate=numeric(options.rotate,-360,360),quality=numeric(options.quality,1,100)??82;
    if(options.resize!==undefined&&!['cover','contain','fill','inside','outside'].includes(options.resize))throw new Error('Invalid image resize mode.');
    if(options.crop!==undefined&&!['center','north','south','east','west'].includes(options.crop))throw new Error('Invalid image crop position.');
    if(options.format!==undefined&&!['original','jpeg','png','webp','avif'].includes(options.format))throw new Error('Invalid image output format.');
    if(width&&height&&width*height>MAX_TRANSFORM_PIXELS)throw new Error('Image transform exceeds pixel limit.');
    if(this.activeTransforms>=2)throw Object.assign(new Error('Image transform capacity exceeded; retry later.'),{code:'TRANSFORMS_BUSY'});
    this.activeTransforms++;
    try{
      const found=await this.object(ctx,bucketName,rawPath);
      if(!found||(expected&&(found.id!==expected.id||found.version!==expected.version)))throw new Error('Object not found or version changed.');
      const inputFormat=({'image/jpeg':'jpeg','image/png':'png','image/webp':'webp','image/avif':'avif'} as Record<string,string>)[found.mimeType];
      if(!inputFormat||found.size>MAX_TRANSFORM_BYTES)throw new Error('Unsupported or oversized image object.');
      const sourceStream=await adapter.getObjectStream(found.storageKey);if(!sourceStream)throw new Error('Object bytes are unavailable.');
      // Exact-sized allocation avoids a second full Buffer.concat copy.
      const source=Buffer.alloc(found.size);let received=0;
      try{for await(const chunk of sourceStream){const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);if(received+bytes.length>source.length)throw new Error('Image bytes changed.');bytes.copy(source,received);received+=bytes.length;}}finally{sourceStream.destroy();}
      if(received!==source.length)throw new Error('Image bytes changed.');
      assertStorageBuffer(rawPath,found.mimeType,source);
      if(source.length!==found.size)throw new Error('Image bytes changed.');
      let image=sharp(source,{limitInputPixels:MAX_TRANSFORM_PIXELS,failOn:'warning'}).timeout({seconds:15});
      const meta=await image.metadata();
      const detected=meta.format==='heif'&&meta.compression==='av1'?'avif':meta.format;
      if(detected!==inputFormat||!meta.width||!meta.height||meta.width*meta.height>MAX_TRANSFORM_PIXELS||(meta.pages??1)>1)throw new Error('Image MIME type, dimensions or animation are not supported.');
      image=image.rotate();
      if(width||height)image=image.resize({width,height,fit:options.resize||'cover',position:options.crop||'center',withoutEnlargement:true});
      if(rotate)image=image.rotate(rotate);
      const format=options.format&&options.format!=='original'?options.format:inputFormat;
      switch(format){case'jpeg':image=image.jpeg({quality});break;case'png':image=image.png({quality});break;case'webp':image=image.webp({quality});break;case'avif':image=image.avif({quality});break;default:throw new Error('Invalid image format.');}
      // Conservative output bounds before arbitrary-angle rotation.
      const oriented=meta.orientation&&meta.orientation>=5&&meta.orientation<=8?[meta.height,meta.width]:[meta.width,meta.height];
      const ow=width??(height?Math.ceil(oriented[0]*height/oriented[1]):oriented[0]);
      const oh=height??(width?Math.ceil(oriented[1]*width/oriented[0]):oriented[1]);
      const angle=(rotate||0)*Math.PI/180;
      const scale=options.resize==='outside'&&width&&height?Math.max(width/oriented[0],height/oriented[1]):0;
      const bw=scale?Math.max(ow,Math.ceil(oriented[0]*scale)):ow,bh=scale?Math.max(oh,Math.ceil(oriented[1]*scale)):oh;
      const rw=Math.ceil(Math.abs(Math.cos(angle))*bw+Math.abs(Math.sin(angle))*bh-1e-8),rh=Math.ceil(Math.abs(Math.sin(angle))*bw+Math.abs(Math.cos(angle))*bh-1e-8);
      if(rw>4096||rh>4096||rw*rh>MAX_TRANSFORM_PIXELS)throw new Error('Image output exceeds transform limits.');
      const {data,info}=await image.toBuffer({resolveWithObject:true});
      if(data.length>MAX_TRANSFORM_BYTES||info.width>4096||info.height>4096||info.width*info.height>MAX_TRANSFORM_PIXELS)throw new Error('Image output exceeds transform limits.');
      return{buffer:data,mimeType:'image/'+format,etag:createHash('sha256').update(data).digest('hex')};
    }finally{this.activeTransforms--;}
  }
  public async applyLifecycle(ctx:StorageOpContext,bucketName:string):Promise<{expiredObjects:number;abortedMultipart:number}>{
    if(!['owner','admin','developer','service'].includes(ctx.role)||ctx.apiKeyType)throw new Error('Lifecycle management is not allowed.');
    requireBucketAccess(ctx,bucketName);
    const result=await postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      // The current policy and object mutations share the bucket/organization
      // lock: an edited or removed rule cannot be used from a stale snapshot.
      const row=(await client.query('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 AND name=$3 FOR UPDATE',[ctx.projectId,ctx.environmentId,bucketName.toLowerCase()])).rows[0];
      if(!row)throw new Error('Bucket not found.');
      const rules=normalizeLifecycleRules(row.lifecycle_rules),aborted=new Set<string>();
      let expiredObjects=0;
      for(const rule of rules){
        if(!rule.enabled)continue;
        const prefix=rule.prefix||'';
        if(rule.expireAfterDays){
          expiredObjects+=(await client.query("UPDATE storage_objects SET deleted_at=now(),deleted_by='lifecycle' WHERE bucket_id=$1 AND deleted_at IS NULL AND left(path,length($2))=$2 AND updated_at<now()-($3||' days')::interval RETURNING id",[row.id,prefix,String(rule.expireAfterDays)])).rowCount||0;
        }
        if(rule.abortIncompleteMultipartAfterDays){
          const uploads=await client.query<{id:string}>("UPDATE storage_multipart_uploads SET status='aborted',updated_at=now() WHERE bucket_id=$1 AND status='pending' AND left(path,length($2))=$2 AND created_at<now()-($3||' days')::interval RETURNING id",[row.id,prefix,String(rule.abortIncompleteMultipartAfterDays)]);
          for(const upload of uploads.rows)aborted.add(upload.id);
        }
      }
      const expired=await client.query<{id:string}>("UPDATE storage_multipart_uploads SET status='aborted',updated_at=now() WHERE bucket_id=$1 AND status='pending' AND expires_at<=now() RETURNING id",[row.id]);
      for(const upload of expired.rows)aborted.add(upload.id);
      return {expiredObjects,aborted:[...aborted]};
    });
    // Commit terminal state before deleting physical parts. Failed cleanup is
    // retried by the existing durable sweep; never delete a pending part.
    for(const uploadId of result.aborted)await this.cleanupMultipart(uploadId).catch(()=>undefined);
    return {expiredObjects:result.expiredObjects,abortedMultipart:result.aborted.length};
  }
  public corsHeaders(bucketDef:StorageBucketDef,origin:string,method:string,requestedHeaders:string[]=[]):Record<string,string>{
    // Public object delivery is GET/HEAD only. CORS is not an authentication grant.
    if(!['GET','HEAD'].includes(method)||origin==='null')return {};
    try{if(new URL(origin).origin!==origin||!/^https?:\/\//.test(origin))return {};}catch{return {};}
    if(requestedHeaders.length>50||requestedHeaders.some(h=>!(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/).test(h)))return {};
    for(const rule of (bucketDef.corsConfig||[])){
      if(!(rule.allowedOrigins.includes('*')||rule.allowedOrigins.includes(origin))||!rule.allowedMethods.includes(method as any))continue;
      const permitted=(rule.allowedHeaders||[]).map(h=>h.toLowerCase());
      if(requestedHeaders.some(h=>!permitted.includes('*')&&!permitted.includes(h.toLowerCase())))continue;
      return {'Access-Control-Allow-Origin':rule.allowedOrigins.includes('*')?'*':origin,'Access-Control-Allow-Methods':rule.allowedMethods.filter(m=>m==='GET'||m==='HEAD').join(', '),'Access-Control-Allow-Headers':(rule.allowedHeaders||[]).join(', '),'Access-Control-Expose-Headers':(rule.exposedHeaders||['ETag','Content-Range']).join(', '),'Access-Control-Max-Age':String(Math.min(Math.max(rule.maxAgeSeconds??3600,0),86400)),'Vary':'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'};
    }
    return {};
  }
  /**
   * Exports the PostgreSQL metadata and the exact MinIO object bytes for one
   * project environment.  This is intentionally kept in the real engine: the
   * legacy StorageEngine is an in-memory test fixture and must never take a
   * snapshot for a normal runtime.
   */
  public async exportBackupState(ctx: StorageOpContext): Promise<Record<string, unknown>> {
    const buckets = await postgres.query<any>('SELECT * FROM storage_buckets WHERE project_id=$1 AND environment_id=$2 ORDER BY id', [ctx.projectId, ctx.environmentId]);
    const objects = await postgres.query<any>('SELECT * FROM storage_objects WHERE project_id=$1 AND environment_id=$2 ORDER BY id', [ctx.projectId, ctx.environmentId]);
    const versions = await postgres.query<any>('SELECT * FROM storage_object_versions WHERE project_id=$1 AND environment_id=$2 ORDER BY id', [ctx.projectId, ctx.environmentId]);
    const usage = await postgres.query<any>('SELECT * FROM storage_usage WHERE project_id=$1 AND environment_id=$2', [ctx.projectId, ctx.environmentId]);
    const contents = new Map<string, string>();
    let capturedBytes = 0;
    for (const item of [...objects, ...versions]) {
      const key = String(item.storage_key);
      if (contents.has(key)) continue;
      assertBackupSize(capturedBytes + Number(item.size), MAX_BACKUP_CAPTURE_BYTES);
      const stream = await adapter.getObjectStream(key);
      if (!stream) throw new Error('Storage backup object is missing.');
      const content = await readBoundedBackupStream(stream, MAX_BACKUP_CAPTURE_BYTES - capturedBytes);
      if (content.length !== Number(item.size) || createHash('sha256').update(content).digest('hex') !== item.checksum) throw new Error('Storage backup object checksum mismatch.');
      capturedBytes += content.length;
      contents.set(key, content.toString('base64'));
    }
    return { buckets, objects, versions, usage: usage[0] || null, contents: Array.from(contents.entries()) };
  }

  /**
   * Replaces a single project environment with an exported real-storage
   * snapshot.  Bytes are written before the metadata transaction and obsolete
   * objects are removed only after it commits, so a failed database update
   * cannot expose a partial restored catalog.
   */
  public async restoreBackupState(ctx: StorageOpContext, state: any): Promise<void> {
    if (!state || !Array.isArray(state.buckets) || !Array.isArray(state.objects) || !Array.isArray(state.versions) || !Array.isArray(state.contents)) {
      throw new Error('Invalid real storage backup state.');
    }
    const scoped = (items: any[]) => items.every((item) => item.project_id === ctx.projectId && item.environment_id === ctx.environmentId);
    if (!scoped(state.buckets) || !scoped(state.objects) || !scoped(state.versions)) throw new Error('Storage backup scope does not match the restore target.');

    state=structuredClone(state);
    const contents=new Map<string,string>(state.contents);
    const incoming=[...state.objects,...state.versions] as any[];
    await postgres.transaction(async client=>{
      await this.lockOrganization(client,ctx);
      const pending=(await client.query("SELECT 1 FROM storage_multipart_uploads WHERE project_id=$1 AND environment_id=$2 AND parts_cleaned_at IS NULL LIMIT 1",[ctx.projectId,ctx.environmentId])).rowCount;
      if(pending)throw new Error('Finish or abort pending multipart uploads before restore.');
      const existing=(await client.query("SELECT (SELECT coalesce(sum(size),0) FROM storage_objects WHERE project_id=$1 AND environment_id=$2)+(SELECT coalesce(sum(size),0) FROM storage_object_versions WHERE project_id=$1 AND environment_id=$2) AS bytes",[ctx.projectId,ctx.environmentId])).rows[0];
      const prefix=`objects/${ctx.projectId}/${ctx.environmentId}/`;
      let total=0;
      for(const item of incoming){
        const key=String(item.storage_key),data=contents.get(key);
        if(!key.startsWith(prefix)||data===undefined)throw new Error('Invalid scoped backup object.');
        const bytes=Buffer.from(data,'base64');
        if(bytes.length!==Number(item.size)||!item.checksum||createHash('sha256').update(bytes).digest('hex')!==item.checksum)throw new Error('Storage backup checksum or size mismatch.');
        total+=bytes.length;
      }
      await localBillingEngine.assertStorageReservation(client,ctx.organizationId,Math.max(0,total-Number(existing.bytes)),undefined,ctx.projectId);
      await this.assertPhysicalCapacity(total);
      for(const item of incoming){
        const bytes=Buffer.from(contents.get(String(item.storage_key))!,'base64');
        item.storage_key=String(item.storage_key)+'-restore-'+randomUUID();
        await adapter.putObject(item.storage_key,bytes,String(item.mime_type||'application/octet-stream'));
      }
      await client.query('DELETE FROM storage_buckets WHERE project_id=$1 AND environment_id=$2', [ctx.projectId, ctx.environmentId]);
      for (const item of state.buckets) await client.query('INSERT INTO storage_buckets(id,project_id,environment_id,name,is_public,file_size_limit,allowed_mime_types,versioning_enabled,created_by,created_at,updated_at,cors_config,lifecycle_rules) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [item.id,item.project_id,item.environment_id,item.name,item.is_public,item.file_size_limit,item.allowed_mime_types === null || typeof item.allowed_mime_types === 'string' ? item.allowed_mime_types : JSON.stringify(item.allowed_mime_types),item.versioning_enabled,item.created_by,item.created_at,item.updated_at,typeof item.cors_config === 'string' ? item.cors_config : JSON.stringify(item.cors_config || []),typeof item.lifecycle_rules === 'string' ? item.lifecycle_rules : JSON.stringify(item.lifecycle_rules || [])]);
      for (const item of state.objects) await client.query('INSERT INTO storage_objects(id,bucket_id,project_id,environment_id,path,name,extension,mime_type,size,etag,checksum,storage_key,metadata,cache_control,content_disposition,version,created_by,updated_by,created_at,updated_at,deleted_at,deleted_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)', [item.id,item.bucket_id,item.project_id,item.environment_id,item.path,item.name,item.extension,item.mime_type,item.size,item.etag,item.checksum,item.storage_key,typeof item.metadata === 'string' ? item.metadata : JSON.stringify(item.metadata || {}),item.cache_control,item.content_disposition,item.version,item.created_by,item.updated_by,item.created_at,item.updated_at,item.deleted_at,item.deleted_by]);
      for (const item of state.versions) await client.query('INSERT INTO storage_object_versions(id,object_id,bucket_id,project_id,environment_id,path,version,storage_key,size,mime_type,etag,checksum,metadata,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)', [item.id,item.object_id,item.bucket_id,item.project_id,item.environment_id,item.path,item.version,item.storage_key,item.size,item.mime_type,item.etag,item.checksum,typeof item.metadata === 'string' ? item.metadata : JSON.stringify(item.metadata || {}),item.created_by,item.created_at]);
      if (state.usage) await client.query('INSERT INTO storage_usage(project_id,environment_id,uploaded_bytes,downloaded_bytes,uploads_count,downloads_count) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(project_id,environment_id) DO UPDATE SET uploaded_bytes=EXCLUDED.uploaded_bytes,downloaded_bytes=EXCLUDED.downloaded_bytes,uploads_count=EXCLUDED.uploads_count,downloads_count=EXCLUDED.downloads_count', [ctx.projectId,ctx.environmentId,state.usage.uploaded_bytes || 0,state.usage.downloaded_bytes || 0,state.usage.uploads_count || 0,state.usage.downloads_count || 0]);
    });
    // Previous and abandoned restore keys are reclaimed only after metadata commit.
  }
  public signedToken(ctx:StorageOpContext,bucketName:string,rawPath:string,operation:'read'|'upload',expiresIn:number,uploadBucketId?:string):{token:string;expiresAt:string}{
    requireBucketAccess(ctx,bucketName);
    const path=StoragePathUtils.normalizePath(rawPath);
    if(!path||!StoragePathUtils.isValidBucketName(bucketName)||!Number.isSafeInteger(expiresIn)||expiresIn<1)throw new Error('Invalid signed URL input.');
    if(operation==='upload'&&(!uploadBucketId||!/^bkt_[a-f0-9]{20}$/.test(uploadBucketId)))throw new Error('Signed upload requires a bucket binding.');
    const expiresAt=new Date(Date.now()+Math.min(expiresIn,operation==='upload'?300:604800)*1000).toISOString();
    const payload=Buffer.from(JSON.stringify({o:ctx.organizationId,p:ctx.projectId,e:ctx.environmentId,b:bucketName,k:path,op:operation,exp:expiresAt,...(operation==='upload'?{bid:uploadBucketId,jti:randomUUID()}: {})})).toString('base64url');
    return{token:`${payload}.${createHmac('sha256',config.jwtSecret).update(payload).digest('base64url')}`,expiresAt};
  }
  public async signedUploadToken(ctx:StorageOpContext,bucketName:string,rawPath:string,expiresIn:number){
    const bucketDef=await this.getBucket(ctx,bucketName);
    if(!bucketDef)throw new Error('Bucket not found.');
    const normalized=StoragePathUtils.normalizePath(rawPath);
    if(!normalized)throw new Error('Invalid object path.');
    const existing=await postgres.query('SELECT id FROM storage_objects WHERE bucket_id=$1 AND path=$2',[bucketDef.id,normalized]);
    if(existing.length)throw Object.assign(new Error('Signed upload requires a new object path.'),{code:'SIGNED_UPLOAD_CONFLICT'});
    return this.signedToken(ctx,bucketName,normalized,'upload',expiresIn,bucketDef.id);
  }
  public resolveToken(token: string, operation: 'read' | 'upload'): { ctx: StorageOpContext; bucket: string; path: string; uploadBinding?:{bucketId:string;jti:string;expires:number} } | null {
    try {
      if(typeof token!=='string'||token.length>16384)return null;
      const parts=token.split('.');
      if(parts.length!==2)return null;
      const [payload,sig]=parts;
      if(!/^[A-Za-z0-9_-]+$/.test(payload)||!/^[A-Za-z0-9_-]{43}$/.test(sig))return null;
      const expected=createHmac('sha256',config.jwtSecret).update(payload).digest('base64url');
      if(!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
      const decoded=Buffer.from(payload,'base64url');
      if(decoded.toString('base64url')!==payload)return null;
      const parsed=JSON.parse(decoded.toString()) as any;
      if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return null;
      const expires=typeof parsed.exp==='string'?Date.parse(parsed.exp):NaN;
      if(parsed.op!==operation||!Number.isFinite(expires)||expires<=Date.now())return null;
      if(![parsed.o,parsed.p,parsed.e].every(v=>typeof v==='string'&&v.length>0&&v.length<=128))return null;
      if(!StoragePathUtils.isValidBucketName(parsed.b)||parsed.b.toLowerCase()===HOSTING_BUCKET)return null;
      const path=StoragePathUtils.normalizePath(parsed.k);
      if(!path||path!==parsed.k)return null;
      if(operation==='upload'&&(!/^bkt_[a-f0-9]{20}$/.test(parsed.bid||'')||typeof parsed.jti!=='string'||!/^[a-f0-9-]{36}$/.test(parsed.jti)||expires-Date.now()>300000))return null;
      return {ctx:{organizationId:parsed.o,projectId:parsed.p,environmentId:parsed.e,role:'service',userId:'signed-url'},bucket:parsed.b,path,...(operation==='upload'?{uploadBinding:{bucketId:parsed.bid,jti:parsed.jti,expires}}:{})};
    } catch { return null; }
  }
}

export const realStorageEngine = new RealStorageEngine();
