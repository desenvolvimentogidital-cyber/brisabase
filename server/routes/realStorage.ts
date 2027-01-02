import { hasMalformedCredentialHeaders } from '../auth/credentialHeaders';
import { rateLimit } from 'express-rate-limit';
import { routeLimitOptions } from '../security/httpRateLimit';
import crypto from 'node:crypto';
import express, { NextFunction, Request, Response, Router } from 'express';
import { verifyJwt, assertAccessToken } from '../auth/jwt';
import { controlRepository } from '../db/controlRepository';
import { realAuthRepository } from '../auth/realAuthRepository';
import { realStorageEngine } from '../storage/realStorageEngine';
import { StorageOpContext,StorageObjectDef } from '../storage/types';
import { StoragePathUtils } from '../storage/pathUtils';
import { redisClient } from '../redis';
import { config } from '../config';
import { securityEngine } from '../security/securityEngine';
import { resolveControlPlaneCredential, roleAllows } from '../middleware/auth';
import { webhookEngine } from '../webhooks/webhookEngine';
import { localBillingEngine } from '../billing/localBillingEngine';

export const realStorageRouter = Router();
type StorageRequest = Request & { storageContext?: StorageOpContext };

function apiKey(req: Request): string | undefined { const value = (req.headers.apikey || req.headers['x-apikey']) as string | undefined; if (value) return value; const bearer = req.headers.authorization; return bearer?.startsWith('Bearer bb_') ? bearer.slice(7).trim() : undefined; }
function failure(res: Response, status: number, code: string, message: string): void { res.status(status).json({ error: { code, message } }); }
// storage_key identifies the internal S3 object layout. It is never exposed by
// the public Storage API, signed URLs, Function results, or SDK objects.
function publicObject<T extends { storageKey?: unknown }>(object: T): Omit<T, 'storageKey'> {
  const { storageKey: _storageKey, ...safe } = object;
  return safe;
}
const MAX_STORAGE_REQUESTS_PER_MINUTE = 120;
function storageRateHash(value: string): string { return crypto.createHash('sha256').update(value).digest('hex'); }
async function storageRateLimit(key: string, res: Response): Promise<boolean> {
  const count = await redisClient.increment(key, 60);
  res.setHeader('X-RateLimit-Limit', String(MAX_STORAGE_REQUESTS_PER_MINUTE));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, MAX_STORAGE_REQUESTS_PER_MINUTE - count)));
  if (count > MAX_STORAGE_REQUESTS_PER_MINUTE) { failure(res,429,'RATE_LIMITED','Storage request limit exceeded.'); return false; }
  return true;
}
export async function storageGateway(req: StorageRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    // Layer 1: never trust tenant headers before authentication. Rotating
    // x-project-id must not create a fresh rate-limit bucket.
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!await storageRateLimit(`rate:storage:preauth:${storageRateHash(clientIp)}`, res)) return;
    if (hasMalformedCredentialHeaders(req.headers)) return failure(res,401,'INVALID_CREDENTIAL_HEADERS','Malformed credential headers.');
    let context: StorageOpContext | undefined;
    if (req.path.startsWith('/api/storage') && req.headers.authorization?.startsWith('Bearer ')) {
      const admin = await resolveControlPlaneCredential(
        req.headers.authorization.slice(7).trim(),
        req.headers['x-project-id'] as string | undefined,
        req.headers['x-environment-id'] as string | undefined,
      );
      const permission = req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
      if (!admin?.organizationId || !admin.projectId || !admin.environmentId || !roleAllows(admin.role, permission)) return failure(res,403,'STORAGE_MANAGEMENT_FORBIDDEN','Storage management scope is denied.');
      context = { organizationId: admin.organizationId, projectId: admin.projectId, environmentId: admin.environmentId, userId: admin.user.id, role: admin.role, ip: req.ip, userAgent: req.headers['user-agent'], requestId: (req.headers['x-request-id'] as string) || `stg_${crypto.randomUUID()}` };
    }
    const raw = context ? undefined : apiKey(req);
    if (!context && raw) { const key = await controlRepository.resolveProjectPrincipal(raw); if (!key || !key.environment_id) return failure(res,401,'INVALID_API_KEY','Invalid API key.'); const [project,environment] = await Promise.all([controlRepository.getProject(key.project_id),controlRepository.getEnvironment(key.environment_id)]); if (!project||!environment||environment.project_id!==key.project_id) return failure(res,401,'INVALID_API_KEY','API key scope is unavailable.'); context = { organizationId: project.organization_id,projectId:key.project_id,environmentId:key.environment_id,userId:`api_key:${key.id}`,role:key.type==='service'?'service':key.type==='secret'?'authenticated':'anonymous',apiKeyType:key.type,bypassRls:key.type==='service'&&req.headers['x-brisabase-service-bypass']==='true',ip:req.ip,userAgent:req.headers['user-agent'],requestId:(req.headers['x-request-id'] as string)||`stg_${crypto.randomUUID()}` }; }
    else if (!context && req.headers.authorization?.startsWith('Bearer ')) { const token=verifyJwt(req.headers.authorization.slice(7).trim()); assertAccessToken(token); const [project,environment,session,user]=await Promise.all([controlRepository.getProject(token.project_id),controlRepository.getEnvironment(token.environment_id),realAuthRepository.findSession(token.session_id),realAuthRepository.findUserById(token.sub)]); if (!project || !environment || environment.project_id!==token.project_id || !session || session.user_id!==token.sub || session.project_id!==token.project_id || session.environment_id!==token.environment_id || !user || user.project_id!==token.project_id || user.environment_id!==token.environment_id || user.status!=='active') return failure(res,401,'INVALID_JWT','Invalid or revoked JWT.'); context={organizationId:project.organization_id,projectId:token.project_id,environmentId:token.environment_id,userId:token.sub,role:user.role==='admin'||user.role==='owner'?'admin':'authenticated',claims:Object.fromEntries(Object.entries(token).filter(([key])=>!['sub','role','project_id','environment_id','session_id','iat','exp','iss','aud'].includes(key))),ip:req.ip,userAgent:req.headers['user-agent'],requestId:(req.headers['x-request-id'] as string)||`stg_${crypto.randomUUID()}`}; }
    if (!context) return failure(res,401,'UNAUTHORIZED','Authentication is required.');
    if ((req.headers['x-project-id']!==undefined&&req.headers['x-project-id']!==context.projectId)||(req.headers['x-environment-id']!==undefined&&req.headers['x-environment-id']!==context.environmentId)||(req.headers['x-organization-id']!==undefined&&req.headers['x-organization-id']!==context.organizationId)) return failure(res,401,'INVALID_STORAGE_SCOPE','Requested storage scope does not match the credential.');
    // Layer 2: use only server-validated tenant/principal identity. Raw
    // x-project-id and x-environment-id headers are deliberately excluded.
    const principal = context.userId || `${context.role || 'anonymous'}:${clientIp}`;
    const scopedIdentity = `${context.organizationId}:${context.projectId}:${context.environmentId}:${principal}`;
    if (!await storageRateLimit(`rate:storage:scope:${storageRateHash(scopedIdentity)}`, res)) return;
    req.storageContext=context; next();
  } catch { failure(res,503,'STORAGE_UNAVAILABLE','Storage authentication dependencies are unavailable.'); }
}
function ctx(req: StorageRequest): StorageOpContext { return req.storageContext!; }
/**
 * The real Storage route must use the same deny-by-default policy engine as
 * the REST data plane.  The old in-memory storage route already did this,
 * but the PostgreSQL/MinIO route had not yet wired the check in.
 */
function allowed(context: StorageOpContext, bucket: string, operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE', objectPath = '', row?: Record<string, unknown>, proposedRow?: Record<string, unknown>): boolean {
  const normalized=StoragePathUtils.normalizePath(objectPath);
  if (typeof bucket!=='string'||bucket.toLowerCase()==='bb-hosting'||!normalized) return false;
  objectPath=normalized;
  if(proposedRow&&typeof proposedRow.path==='string')proposedRow={...proposedRow,path:normalized};
  return securityEngine.evaluate({
    organizationId: context.organizationId,
    projectId: context.projectId,
    environmentId: context.environmentId,
    userId: context.userId,
    role: context.role,
    claims: context.claims,
    bypassRls: context.bypassRls,
    ip: context.ip,
    userAgent: context.userAgent,
    requestId: context.requestId,
  }, 'storage', `${bucket.toLowerCase()}/${objectPath}`, operation, row, proposedRow, objectPath).allowed;
}
// A concurrent INSERT can become UPDATE while waiting for the DB lock.
 // Re-evaluate the actual row, including soft-deleted rows, before writing.
function authorizeLockedWrite(context:StorageOpContext,bucket:string,objectPath:string){
 return(current:StorageObjectDef|null)=>{
  const row=current?{path:current.path,owner_id:current.createdBy}:undefined;
  const proposed={path:objectPath,owner_id:current?current.createdBy:context.userId};
  if(!allowed(context,bucket,current?'UPDATE':'INSERT',objectPath,row,proposed))throw Object.assign(new Error('Security policy denied storage write.'),{code:'RLS_DENIED'});
 };
}
function mutationFailure(res:Response,error:any):void{
 const code=error?.code;
 const status=code==='RLS_DENIED'?403:code==='STORAGE_VERSION_CONFLICT'?409:code==='OBJECT_NOT_FOUND'?404:code==='PLAN_LIMIT_EXCEEDED'?429:code==='STORAGE_MALWARE_DETECTED'?422:code==='STORAGE_SCAN_UNAVAILABLE'?503:400;
 failure(res,status,['RLS_DENIED','STORAGE_VERSION_CONFLICT','OBJECT_NOT_FOUND','PLAN_LIMIT_EXCEEDED','STORAGE_MALWARE_DETECTED','STORAGE_SCAN_UNAVAILABLE'].includes(code)?code:'STORAGE_ERROR',error instanceof Error?error.message:'Storage operation failed.');
}
function authorizeTransfer(context:StorageOpContext,bucket:string,move:boolean){
 return(source:StorageObjectDef,to:string)=>{
  const row={path:source.path,owner_id:source.createdBy};
  const proposed={path:to,owner_id:move?source.createdBy:context.userId};
  if(!allowed(context,bucket,'SELECT',source.path,row)||(move&&!allowed(context,bucket,'DELETE',source.path,row))||!allowed(context,bucket,'INSERT',to,undefined,proposed))throw Object.assign(new Error('Security policy denied storage transfer.'),{code:'RLS_DENIED'});
 };
}
function range(header:string|undefined,total:number):{start:number;end:number}|undefined{
 if(header===undefined)return undefined;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header);
 if(!match||(!match[1]&&!match[2])||!Number.isSafeInteger(total)||total<=0)throw new Error('Invalid byte range.');
 let start:number,end:number;
 if(!match[1]){const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)throw new Error('Invalid byte range.');start=Math.max(0,total-suffix);end=total-1;}
 else{start=Number(match[1]);const requestedEnd=match[2]?Number(match[2]):total-1;if(!Number.isSafeInteger(requestedEnd))throw new Error('Invalid byte range.');end=Math.min(requestedEnd,total-1);}
 if(!Number.isSafeInteger(start)||start<0||start>=total||end<start)throw new Error('Unsatisfiable byte range.');
 return{start,end};
}
async function stream(req: StorageRequest,res: Response,context: StorageOpContext,bucket: string,objectPath: string, enforceRls = true): Promise<void> { const found=await realStorageEngine.object(context,bucket,objectPath); if (!found) return failure(res,404,'OBJECT_NOT_FOUND','Object not found.'); if (enforceRls && !allowed(context,bucket,'SELECT',objectPath,{path:found.path,owner_id:found.createdBy})) return failure(res,403,'RLS_DENIED','Security policy denied storage read.'); let selected:ReturnType<typeof range>;try{selected=range(req.headers.range,found.size);}catch{res.setHeader('Content-Range',`bytes */${found.size}`);return failure(res,416,'INVALID_RANGE','Invalid or unsatisfiable range.');} const bytes=selected?selected.end-selected.start+1:found.size; try{await localBillingEngine.assertCanConsume(context.organizationId,'bandwidth_bytes',bytes);}catch(error:any){if(error?.code==='PLAN_LIMIT_EXCEEDED')return failure(res,429,'PLAN_LIMIT_EXCEEDED',error.message);throw error;} const value=await realStorageEngine.stream(context,bucket,objectPath,selected,{id:found.id,version:found.version}); if (!value) return failure(res,404,'OBJECT_NOT_FOUND','Object not found.'); const requestId=context.requestId||String(req.headers['x-request-id']||`stg_${crypto.randomUUID()}`); await localBillingEngine.recordUsage(context.organizationId,'bandwidth_bytes',bytes,'storage_download',`bandwidth:${requestId}:${bucket}:${objectPath}:${selected?`${selected.start}-${selected.end}`:'full'}`,{projectId:context.projectId,environmentId:context.environmentId,bucket,path:objectPath}); res.status(selected?206:200).setHeader('Content-Type',value.object.mimeType).setHeader('Content-Length',bytes).setHeader('Accept-Ranges','bytes').setHeader('Content-Disposition',`${value.object.contentDisposition}; filename*=UTF-8''${encodeURIComponent(value.object.name)}`); if (selected) res.setHeader('Content-Range',`bytes ${selected.start}-${selected.end}/${value.object.size}`); value.stream.on('error',()=>res.destroy()); value.stream.pipe(res); }
function metadata(req: StorageRequest): Record<string, unknown> | undefined { const source=req.headers['x-storage-metadata']; if(typeof source==='string'){try{const parsed=JSON.parse(source);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:undefined;}catch{return undefined;}}const value: unknown = Buffer.isBuffer(req.body)?undefined:req.body?.metadata; return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined; }
async function upload(req: StorageRequest,res: Response,bucket: string,objectPath?: string,signedUploadBucketId?:string): Promise<void> { const headerPath: unknown=req.headers['x-storage-path']; const filePath=StoragePathUtils.normalizePath(typeof (objectPath||headerPath)==='string'?String(objectPath||headerPath):''); const rawBody: unknown=req.body; if(typeof bucket!=='string' || typeof filePath!=='string' || !filePath) return failure(res,400,'INVALID_INPUT','A valid object path and bucket are required.'); let content: Buffer; if(Buffer.isBuffer(rawBody)){content=rawBody;}else{const base64: unknown=req.body?.base64; if(typeof base64!=='string' || !base64 || base64.length%4!==0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return failure(res,400,'INVALID_INPUT','Upload content must be binary or a base64 string.'); content=Buffer.from(base64,'base64');if(content.toString('base64')!==base64)return failure(res,400,'INVALID_INPUT','Invalid base64 upload content.');} const fileSize=Buffer.byteLength(content); if(!fileSize) return failure(res,400,'INVALID_INPUT','Object content is required.'); try { const current=await realStorageEngine.object(ctx(req),bucket,filePath); if(signedUploadBucketId&&current)return failure(res,409,'SIGNED_UPLOAD_CONFLICT','Signed upload cannot overwrite an object.'); const operation=current?'UPDATE':'INSERT'; if (!allowed(ctx(req),bucket,operation,filePath,current?{path:current.path,owner_id:current.createdBy}:undefined,{path:filePath,owner_id:ctx(req).userId})) return failure(res,403,'RLS_DENIED','Security policy denied storage write.'); const delta=Math.max(0,fileSize-Number(current?.size||0)); if(delta)await localBillingEngine.assertCanConsume(ctx(req).organizationId,'storage_bytes',delta); const object=await realStorageEngine.upload(ctx(req),bucket,filePath,content,String((Buffer.isBuffer(rawBody)?req.headers['content-type']:req.body?.mimeType)||'application/octet-stream').split(';')[0].trim().toLowerCase(),{signedUploadBucketId,authorizeWrite:authorizeLockedWrite(ctx(req),bucket,filePath),metadata:metadata(req),cacheControl:req.headers['cache-control'] as string|undefined,contentDisposition:req.headers['x-content-disposition']==='attachment'?'attachment':'inline'}); void webhookEngine.emit(ctx(req),current?'storage.object.updated':'storage.object.created',{bucket,path:object.path,size:object.size,mimeType:object.mimeType,version:object.version},ctx(req).requestId); res.status(201).json(publicObject(object)); } catch (error:any) { failure(res,error?.code==='PLAN_LIMIT_EXCEEDED'?429:error?.code==='SIGNED_UPLOAD_CONFLICT'?409:error?.code==='RLS_DENIED'?403:error?.code==='UPLOAD_TOO_LARGE'?413:error?.code==='STORAGE_MALWARE_DETECTED'?422:error?.code==='STORAGE_SCAN_UNAVAILABLE'?503:400,['PLAN_LIMIT_EXCEEDED','SIGNED_UPLOAD_CONFLICT','RLS_DENIED','INVALID_FILE_CONTENT','UPLOAD_TOO_LARGE','STORAGE_MALWARE_DETECTED','STORAGE_SCAN_UNAVAILABLE'].includes(error?.code)?error.code:'STORAGE_ERROR',error instanceof Error?error.message:'Unable to upload object.'); } }

realStorageRouter.use(rateLimit({ ...routeLimitOptions('real-storage-ingress', 6000), skip: req => !/^\/(?:api\/storage|storage\/v1)(?:\/|$)/.test(req.path) }), (req: StorageRequest, res, next) => {
  const delegated=/^\/storage\/v1\/object\/(sign|upload|public)\//.exec(req.path);
  if(delegated){
    const methods=delegated[1]==='public'?['GET','HEAD','OPTIONS']:delegated[1]==='sign'?['GET','HEAD']:['PUT'];
    if(!methods.includes(req.method)){res.setHeader('Allow',methods.join(', '));return failure(res,405,'METHOD_NOT_ALLOWED','Method is not available for this object capability.');}
    next();return;
  }
  if (req.path.startsWith('/api/storage') || req.path.startsWith('/storage/v1/')) { void storageGateway(req, res, next); return; }
  next();
});
realStorageRouter.get('/api/storage/health', async (_req,res)=>res.json(await realStorageEngine.health()));
realStorageRouter.get('/api/storage/buckets', async (req: StorageRequest,res)=>res.json(await realStorageEngine.listBuckets(ctx(req))));
realStorageRouter.post('/api/storage/buckets', async (req: StorageRequest,res)=>{ try { const value=await realStorageEngine.createBucket(ctx(req),req.body||{}); void webhookEngine.emit(ctx(req),'storage.bucket.created',{bucket:value.name,bucketId:value.id},ctx(req).requestId); res.status(201).json(value); } catch(error){ failure(res,400,'STORAGE_ERROR',error instanceof Error?error.message:'Unable to create bucket.'); }});
realStorageRouter.patch('/api/storage/buckets/:bucket', async (req: StorageRequest,res)=>{ try { const value=await realStorageEngine.updateBucket(ctx(req),req.params.bucket,req.body||{}); if(!value)return failure(res,404,'BUCKET_NOT_FOUND','Bucket not found.');void webhookEngine.emit(ctx(req),'storage.bucket.updated',{bucket:value.name,bucketId:value.id},ctx(req).requestId);res.json(value); }catch(error){failure(res,400,'STORAGE_ERROR',error instanceof Error?error.message:'Unable to update bucket.');}});
realStorageRouter.delete('/api/storage/buckets/:bucket', async(req: StorageRequest,res)=>{try{const deleted=await realStorageEngine.deleteBucket(ctx(req),req.params.bucket);if(!deleted)return failure(res,404,'BUCKET_NOT_FOUND','Bucket not found.');void webhookEngine.emit(ctx(req),'storage.bucket.deleted',{bucket:req.params.bucket},ctx(req).requestId);res.json({success:true});}catch(error){failure(res,409,'STORAGE_ERROR',error instanceof Error?error.message:'Unable to delete bucket.');}});
realStorageRouter.get('/api/storage/buckets/:bucket/objects',async(req:StorageRequest,res)=>{try{const listed=await realStorageEngine.listObjects(ctx(req),req.params.bucket,{prefix:typeof req.query.prefix==='string'?req.query.prefix:undefined,limit:Number(req.query.limit)||100,offset:Number(req.query.offset)||0});const objects=listed.objects.filter((object)=>allowed(ctx(req),req.params.bucket,'SELECT',object.path,{path:object.path,owner_id:object.createdBy})).map(publicObject);res.json({...listed,total:objects.length,objects});}catch(error){failure(res,404,'STORAGE_ERROR',error instanceof Error?error.message:'Unable to list objects.');}});
realStorageRouter.post('/api/storage/buckets/:bucket/upload',express.raw({type:()=>true,limit:'100mb'}),(req:StorageRequest,res)=>void upload(req,res,req.params.bucket));
realStorageRouter.get('/api/storage/buckets/:bucket/download/*',(req:StorageRequest,res)=>void stream(req,res,ctx(req),req.params.bucket,String((req.params as any)[0]||'')));
realStorageRouter.delete('/api/storage/buckets/:bucket/objects/*',async(req:StorageRequest,res)=>{try{const objectPath=String((req.params as any)[0]||'');const object=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'DELETE',objectPath,{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied storage delete.');const deleted=await realStorageEngine.remove(ctx(req),req.params.bucket,objectPath,req.query.soft!=='false',{id:object.id,version:object.version});if(!deleted)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');void webhookEngine.emit(ctx(req),'storage.object.deleted',{bucket:req.params.bucket,path:objectPath,soft:req.query.soft!=='false'},ctx(req).requestId);res.json({success:true});}catch(error){mutationFailure(res,error);}});
realStorageRouter.post('/api/storage/buckets/:bucket/restore',async(req:StorageRequest,res)=>{try{const objectPath=StoragePathUtils.normalizePath(req.body?.path);if(!objectPath)return failure(res,400,'INVALID_INPUT','Object path is required.');const value=await realStorageEngine.restore(ctx(req),req.params.bucket,objectPath,authorizeLockedWrite(ctx(req),req.params.bucket,objectPath));if(!value)return failure(res,404,'OBJECT_NOT_FOUND','Deleted object not found.');void webhookEngine.emit(ctx(req),'storage.object.restored',{bucket:req.params.bucket,path:objectPath},ctx(req).requestId);res.json(publicObject(value));}catch(error){mutationFailure(res,error);}});
realStorageRouter.get('/api/storage/buckets/:bucket/versions',async(req:StorageRequest,res)=>{try{const objectPath=String(req.query.path||'');const object=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'SELECT',objectPath,{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied storage versions.');res.json((await realStorageEngine.versions(ctx(req),req.params.bucket,objectPath)).map(publicObject));}catch(error){failure(res,404,'OBJECT_NOT_FOUND',error instanceof Error?error.message:'Object not found.');}});
realStorageRouter.post(['/api/storage/buckets/:bucket/versions/restore','/storage/v1/object/versions/:bucket/restore'],async(req:StorageRequest,res)=>{
 try{
  const objectPath=StoragePathUtils.normalizePath(req.body?.path),target=req.body?.version,expected=req.body?.expectedVersion;
  if(!objectPath||!Number.isSafeInteger(target)||target<1||!Number.isSafeInteger(expected)||expected<=target)return failure(res,400,'INVALID_INPUT','Path, historical version and expected current version are required.');
  const current=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);
  if(!current)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');
  const row={path:current.path,owner_id:current.createdBy};
  if(!allowed(ctx(req),req.params.bucket,'SELECT',objectPath,row)||!allowed(ctx(req),req.params.bucket,'UPDATE',objectPath,row,row))return failure(res,403,'RLS_DENIED','Security policy denied version restore.');
  if(current.version!==expected)return failure(res,409,'STORAGE_VERSION_CONFLICT','Object version changed; reload before restoring.');
  const historical=(await realStorageEngine.versions(ctx(req),req.params.bucket,objectPath)).find(v=>v.version===target);
  if(!historical)return failure(res,404,'STORAGE_VERSION_NOT_FOUND','Historical object version not found.');
  if(!allowed(ctx(req),req.params.bucket,'SELECT',objectPath,{path:historical.path,owner_id:historical.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied historical version read.');
  const restored=await realStorageEngine.restoreVersion(ctx(req),req.params.bucket,objectPath,target,{id:current.id,version:expected});
  void webhookEngine.emit(ctx(req),'storage.object.updated',{bucket:req.params.bucket,path:restored.path,version:restored.version,restoredFromVersion:target},ctx(req).requestId);
  res.json(publicObject(restored));
 }catch(error:any){
  const code=error?.code,status=code==='STORAGE_VERSION_CONFLICT'?409:code==='STORAGE_VERSION_NOT_FOUND'?404:code==='PLAN_LIMIT_EXCEEDED'?429:code==='STORAGE_MALWARE_DETECTED'?422:code==='STORAGE_SCAN_UNAVAILABLE'?503:400;
  failure(res,status,typeof code==='string'&&['STORAGE_VERSION_CONFLICT','STORAGE_VERSION_NOT_FOUND','PLAN_LIMIT_EXCEEDED','STORAGE_MALWARE_DETECTED','STORAGE_SCAN_UNAVAILABLE'].includes(code)?code:'STORAGE_ERROR',error instanceof Error?error.message:'Version restore failed.');
 }
});
realStorageRouter.post('/api/storage/signed-upload-url',async(req:StorageRequest,res)=>{
 try{
  const objectPath=StoragePathUtils.normalizePath(req.body?.path),bucket=req.body?.bucket,expiresIn=req.body?.expiresIn??60;
  if(!objectPath||!StoragePathUtils.isValidBucketName(bucket)||!Number.isSafeInteger(expiresIn)||expiresIn<1)return failure(res,400,'INVALID_INPUT','Valid bucket, path and lifetime are required.');
  if(!allowed(ctx(req),bucket,'INSERT',objectPath,undefined,{path:objectPath,owner_id:ctx(req).userId}))return failure(res,403,'RLS_DENIED','Security policy denied signed upload URL.');
  const value=await realStorageEngine.signedUploadToken(ctx(req),bucket,objectPath,expiresIn);
  const pathname='/storage/v1/object/upload/'+encodeURIComponent(bucket)+'/'+objectPath.split('/').map(encodeURIComponent).join('/')+'?token='+encodeURIComponent(value.token);
  res.json({signedUrl:config.publicUrl(pathname,'storage'),expiresAt:value.expiresAt});
 }catch(error:any){failure(res,error?.code==='SIGNED_UPLOAD_CONFLICT'?409:400,error?.code==='SIGNED_UPLOAD_CONFLICT'?'SIGNED_UPLOAD_CONFLICT':'STORAGE_ERROR',error instanceof Error?error.message:'Signed upload issuance failed.');}
});
realStorageRouter.post('/api/storage/buckets/:bucket/copy',async(req:StorageRequest,res)=>{try{const from=StoragePathUtils.normalizePath(req.body?.from),to=StoragePathUtils.normalizePath(req.body?.to);if(!from||!to)return failure(res,400,'INVALID_INPUT','Source and destination paths are required.');const source=await realStorageEngine.object(ctx(req),req.params.bucket,from);if(!source)return failure(res,404,'OBJECT_NOT_FOUND','Source object not found.');const authorize=authorizeTransfer(ctx(req),req.params.bucket,false);authorize(source,to);const value=await realStorageEngine.copyObject(ctx(req),req.params.bucket,from,to,{id:source.id,version:source.version},authorize);void webhookEngine.emit(ctx(req),'storage.object.copied',{bucket:req.params.bucket,from,to},ctx(req).requestId);res.status(201).json(publicObject(value));}catch(error){mutationFailure(res,error);}});
realStorageRouter.post('/api/storage/buckets/:bucket/move',async(req:StorageRequest,res)=>{try{const from=StoragePathUtils.normalizePath(req.body?.from),to=StoragePathUtils.normalizePath(req.body?.to);if(!from||!to)return failure(res,400,'INVALID_INPUT','Source and destination paths are required.');const source=await realStorageEngine.object(ctx(req),req.params.bucket,from);if(!source)return failure(res,404,'OBJECT_NOT_FOUND','Source object not found.');const authorize=authorizeTransfer(ctx(req),req.params.bucket,true);authorize(source,to);const value=await realStorageEngine.moveObject(ctx(req),req.params.bucket,from,to,{id:source.id,version:source.version},authorize);void webhookEngine.emit(ctx(req),'storage.object.moved',{bucket:req.params.bucket,from,to},ctx(req).requestId);res.status(200).json(publicObject(value));}catch(error){mutationFailure(res,error);}});
async function multipartAccess(req:StorageRequest,res:Response,write:boolean):Promise<any|null>{
  const status=await realStorageEngine.multipartStatus(ctx(req),req.params.uploadId);
  if(!status){failure(res,404,'MULTIPART_NOT_FOUND','Multipart upload not found.');return null;}
  const current=await realStorageEngine.object(ctx(req),status.bucketName,status.path);
  const operation=current?'UPDATE':'INSERT';
  if(!allowed(ctx(req),status.bucketName,operation,status.path,current?{path:current.path,owner_id:current.createdBy}:undefined,{path:status.path,owner_id:ctx(req).userId})){
    failure(res,403,'RLS_DENIED','Security policy denied multipart access.');return null;
  }
  return status;
}
function multipartFailure(res:Response,error:any):void{
  const code=error?.code;
  const status=code==='PLAN_LIMIT_EXCEEDED'||code==='PART_RECEIVERS_BUSY'||code==='COMPLETIONS_BUSY'?429:code==='PART_TOO_LARGE'?413:code==='RLS_DENIED'?403:code==='STORAGE_MALWARE_DETECTED'?422:code==='STORAGE_SCAN_UNAVAILABLE'?503:400;
  failure(res,status,['PLAN_LIMIT_EXCEEDED','PART_RECEIVERS_BUSY','COMPLETIONS_BUSY','PART_TOO_LARGE','RLS_DENIED','INVALID_FILE_CONTENT','STORAGE_MALWARE_DETECTED','STORAGE_SCAN_UNAVAILABLE'].includes(code)?code:'MULTIPART_ERROR',error instanceof Error?error.message:'Multipart operation failed.');
}
realStorageRouter.post(['/api/storage/buckets/:bucket/multipart','/storage/v1/multipart/buckets/:bucket'],async(req:StorageRequest,res)=>{try{
  const objectPath=String(req.body?.path||'');const current=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);
  if(!allowed(ctx(req),req.params.bucket,current?'UPDATE':'INSERT',objectPath,current?{path:current.path,owner_id:current.createdBy}:undefined,{path:objectPath,owner_id:ctx(req).userId}))return failure(res,403,'RLS_DENIED','Security policy denied multipart upload.');
  res.status(201).json(await realStorageEngine.initiateMultipart(ctx(req),req.params.bucket,objectPath,String(req.body?.mimeType||'application/octet-stream'),{metadata:req.body?.metadata,cacheControl:req.body?.cacheControl,contentDisposition:req.body?.contentDisposition},Number(req.body?.expiresIn)||86400));
}catch(error){multipartFailure(res,error);}});
realStorageRouter.get(['/api/storage/multipart/:uploadId','/storage/v1/multipart/:uploadId'],async(req:StorageRequest,res)=>{try{const value=await multipartAccess(req,res,false);if(value)res.json(value);}catch(error){multipartFailure(res,error);}});
realStorageRouter.put(['/api/storage/multipart/:uploadId/parts/:partNumber','/storage/v1/multipart/:uploadId/parts/:partNumber'],async(req:StorageRequest,res)=>{try{
  if(!await multipartAccess(req,res,true))return;
  const type=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  if(type!=='application/octet-stream'||(req.headers['content-encoding']&&req.headers['content-encoding']!=='identity'))return failure(res,400,'INVALID_INPUT','Uncompressed application/octet-stream part bytes are required.');
  const checksum=req.headers['x-content-sha256'];
  if(Array.isArray(checksum))return failure(res,400,'INVALID_INPUT','Invalid checksum header.');
  const length=req.headers['content-length'];
  const size=length===undefined?undefined:Number(length);
  const result=await realStorageEngine.receiveMultipartPart(ctx(req),req.params.uploadId,Number(req.params.partNumber),req,checksum,size);
  if(!res.destroyed)res.status(201).json(result);
}catch(error){if(!res.destroyed&&!res.headersSent)multipartFailure(res,error);}
finally{if(!req.readableEnded&&!req.destroyed)req.resume();}});
realStorageRouter.post(['/api/storage/multipart/:uploadId/complete','/storage/v1/multipart/:uploadId/complete'],async(req:StorageRequest,res)=>{try{
  const status=await multipartAccess(req,res,true);if(!status)return;
  const checksum=req.body?.checksum;
  if(checksum!==undefined&&typeof checksum!=='string')return failure(res,400,'INVALID_INPUT','Invalid checksum.');
  const object=await realStorageEngine.completeMultipart(ctx(req),req.params.uploadId,checksum,authorizeLockedWrite(ctx(req),status.bucketName,status.path));
  if(status.status!=='completed')void webhookEngine.emit(ctx(req),'storage.multipart.completed',{uploadId:req.params.uploadId,bucketId:object.bucketId,path:object.path,size:object.size},ctx(req).requestId);
  res.json(publicObject(object));
}catch(error){multipartFailure(res,error);}});
realStorageRouter.delete(['/api/storage/multipart/:uploadId','/storage/v1/multipart/:uploadId'],async(req:StorageRequest,res)=>{try{
  if(!await multipartAccess(req,res,true))return;
  if(!await realStorageEngine.abortMultipart(ctx(req),req.params.uploadId))return failure(res,404,'MULTIPART_NOT_FOUND','Multipart upload not found.');
  res.json({success:true});
}catch(error){multipartFailure(res,error);}});
realStorageRouter.post('/api/storage/reconcile',async(req:StorageRequest,res)=>{try{res.json(await realStorageEngine.reconcileOrphans(ctx(req)));}catch(error){failure(res,403,'RECONCILIATION_DENIED',error instanceof Error?error.message:'Reconciliation failed.');}});
realStorageRouter.post('/api/storage/buckets/:bucket/lifecycle/run',async(req:StorageRequest,res)=>{try{const result=await realStorageEngine.applyLifecycle(ctx(req),req.params.bucket);void webhookEngine.emit(ctx(req),'storage.lifecycle.completed',{bucket:req.params.bucket,...result},ctx(req).requestId);res.json(result);}catch(error){failure(res,400,'LIFECYCLE_ERROR',error instanceof Error?error.message:'Unable to apply lifecycle rules.');}});
realStorageRouter.get('/api/storage/buckets/:bucket/transform/*',async(req:StorageRequest,res)=>{try{const objectPath=String((req.params as any)[0]||'');const source=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);if(!source)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'SELECT',objectPath,{path:source.path,owner_id:source.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied image transformation.');const number=(v:unknown)=>{if(v===undefined)return undefined;if(typeof v!=='string'||!(/^-?\d+$/.test(v)))throw new Error('Invalid image transform parameter.');return Number(v);};const transformed=await realStorageEngine.transformImage(ctx(req),req.params.bucket,objectPath,{width:number(req.query.width),height:number(req.query.height),resize:req.query.resize as any,crop:req.query.crop as any,rotate:number(req.query.rotate),quality:number(req.query.quality),format:req.query.format as any},{id:source.id,version:source.version});res.setHeader('Content-Type',transformed.mimeType);res.setHeader('Content-Length',String(transformed.buffer.length));res.setHeader('ETag',transformed.etag);res.setHeader('Cache-Control','private, max-age=3600');res.send(transformed.buffer);}catch(error:any){failure(res,error?.code==='TRANSFORMS_BUSY'?429:400,error?.code==='TRANSFORMS_BUSY'?'TRANSFORMS_BUSY':'TRANSFORM_ERROR',error instanceof Error?error.message:'Unable to transform image.');}});
realStorageRouter.post('/api/storage/signed-url',async(req:StorageRequest,res)=>{const object=await realStorageEngine.object(ctx(req),req.body?.bucket,req.body?.path);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.body.bucket,'SELECT',String(req.body.path),{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied signed URL.');const value=realStorageEngine.signedToken(ctx(req),req.body.bucket,req.body.path,'read',Number(req.body.expiresIn)||60);const pathname=`/storage/v1/object/sign/${encodeURIComponent(req.body.bucket)}/${String(req.body.path).split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(value.token)}`;res.json({signedUrl:config.publicUrl(pathname,'storage'),expiresAt:value.expiresAt});});
realStorageRouter.get('/api/storage/usage',async(req:StorageRequest,res)=>res.json(await realStorageEngine.usage(ctx(req))));

realStorageRouter.get('/storage/v1/object/list/:bucket',async(req:StorageRequest,res)=>{try{const listed=await realStorageEngine.listObjects(ctx(req),req.params.bucket,{prefix:typeof req.query.prefix==='string'?req.query.prefix:undefined,limit:Number(req.query.limit)||100,offset:Number(req.query.offset)||0});const objects=listed.objects.filter((object)=>allowed(ctx(req),req.params.bucket,'SELECT',object.path,{path:object.path,owner_id:object.createdBy})).map(publicObject);res.json({...listed,total:objects.length,objects});}catch(error){failure(res,404,'STORAGE_ERROR',error instanceof Error?error.message:'Unable to list objects.');}});
realStorageRouter.post('/storage/v1/object/signed/:bucket',async(req:StorageRequest,res)=>{const object=await realStorageEngine.object(ctx(req),req.params.bucket,req.body?.path);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'SELECT',String(req.body.path),{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied signed URL.');const value=realStorageEngine.signedToken(ctx(req),req.params.bucket,req.body.path,'read',Number(req.body.expiresIn)||60);const pathname=`/storage/v1/object/sign/${encodeURIComponent(req.params.bucket)}/${String(req.body.path).split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(value.token)}`;res.json({signedUrl:config.publicUrl(pathname,'storage'),expiresAt:value.expiresAt});});
// These routes must precede the generic /object/:bucket/* handlers: otherwise
// "sign" and "upload" are parsed as a bucket name and signed URLs lose their
// verified scope.
realStorageRouter.get('/storage/v1/object/sign/:bucket/*',async(req:StorageRequest,res)=>{const decoded=realStorageEngine.resolveToken(String(req.query.token||''),'read');if(!decoded||decoded.bucket!==req.params.bucket||decoded.path!==String((req.params as any)[0]||''))return failure(res,403,'INVALID_SIGNED_URL','Invalid or expired signed URL.');await stream(req,res,decoded.ctx,decoded.bucket,decoded.path,false);});
realStorageRouter.put('/storage/v1/object/upload/:bucket/*',express.raw({type:()=>true,limit:'100mb'}),async(req:StorageRequest,res)=>{const decoded=realStorageEngine.resolveToken(String(req.query.token||''),'upload');if(!decoded||decoded.bucket!==req.params.bucket||decoded.path!==String((req.params as any)[0]||''))return failure(res,403,'INVALID_SIGNED_URL','Invalid or expired signed URL.');if(!decoded.uploadBinding)return failure(res,403,'INVALID_SIGNED_URL','Invalid signed upload binding.');const ttl=Math.ceil((decoded.uploadBinding.expires-Date.now())/1000);if(ttl<1||ttl>300||!await redisClient.claimOnce('storage:signed-upload:'+storageRateHash(decoded.uploadBinding.jti),ttl))return failure(res,403,'INVALID_SIGNED_URL','Expired or already used signed upload URL.');req.storageContext=decoded.ctx;await upload(req,res,decoded.bucket,decoded.path,decoded.uploadBinding.bucketId);});
// SDK-compatible object routes. They must come before the generic object
// handlers below so `restore` and `versions` are not parsed as bucket names.
realStorageRouter.get('/storage/v1/object/versions/:bucket',async(req:StorageRequest,res)=>{try{const objectPath=String(req.query.path||'');const object=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'SELECT',objectPath,{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied storage versions.');res.json((await realStorageEngine.versions(ctx(req),req.params.bucket,objectPath)).map(publicObject));}catch(error){failure(res,404,'OBJECT_NOT_FOUND',error instanceof Error?error.message:'Object not found.');}});
realStorageRouter.post('/storage/v1/object/restore/:bucket',async(req:StorageRequest,res)=>{try{const objectPath=StoragePathUtils.normalizePath(req.body?.path);if(!objectPath)return failure(res,400,'INVALID_INPUT','Object path is required.');const value=await realStorageEngine.restore(ctx(req),req.params.bucket,objectPath,authorizeLockedWrite(ctx(req),req.params.bucket,objectPath));if(!value)return failure(res,404,'OBJECT_NOT_FOUND','Deleted object not found.');void webhookEngine.emit(ctx(req),'storage.object.restored',{bucket:req.params.bucket,path:objectPath},ctx(req).requestId);res.json(publicObject(value));}catch(error){mutationFailure(res,error);}});
realStorageRouter.options('/storage/v1/object/public/:bucket/*',async(req:StorageRequest,res)=>{try{const projectId=String(req.query.project||'');const environmentId=String(req.query.environment||'');const [project,environment]=await Promise.all([controlRepository.getProject(projectId),controlRepository.getEnvironment(environmentId)]);if(!project||!environment||environment.project_id!==project.id)return failure(res,404,'NOT_FOUND','Bucket not found.');const publicContext:StorageOpContext={organizationId:project.organization_id,projectId,environmentId,role:'anonymous'};const bucket=(await realStorageEngine.listBuckets(publicContext)).find((item)=>item.name===req.params.bucket&&item.isPublic);if(!bucket)return failure(res,404,'NOT_FOUND','Bucket not found.');const origin=String(req.headers.origin||'');const requested=String(req.headers['access-control-request-headers']||'').split(',').map(h=>h.trim()).filter(Boolean);const headers=realStorageEngine.corsHeaders(bucket,origin,String(req.headers['access-control-request-method']||'GET'),requested);if(!Object.keys(headers).length)return failure(res,403,'CORS_DENIED','Bucket CORS policy denied this origin.');for(const [key,value] of Object.entries(headers))res.setHeader(key,value);res.status(204).end();}catch(error){failure(res,400,'CORS_ERROR',error instanceof Error?error.message:'Unable to evaluate CORS.');}});
realStorageRouter.get('/storage/v1/object/public/:bucket/*',async(req:StorageRequest,res)=>{const projectId=String(req.query.project||'');const environmentId=String(req.query.environment||'');const [project,environment]=await Promise.all([controlRepository.getProject(projectId),controlRepository.getEnvironment(environmentId)]);if(!project||!environment||environment.project_id!==project.id)return failure(res,404,'NOT_FOUND','Object not found.');const publicContext:StorageOpContext={organizationId:project.organization_id,projectId,environmentId,role:'anonymous'};const bucket=(await realStorageEngine.listBuckets(publicContext)).find((item)=>item.name===req.params.bucket&&item.isPublic);if(!bucket)return failure(res,404,'NOT_FOUND','Object not found.');const origin=String(req.headers.origin||'');if(origin){const headers=realStorageEngine.corsHeaders(bucket,origin,req.method==='HEAD'?'HEAD':'GET');if(!Object.keys(headers).length)return failure(res,403,'CORS_DENIED','Bucket CORS policy denied this origin.');for(const [key,value] of Object.entries(headers))res.setHeader(key,value);}await stream(req,res,publicContext,req.params.bucket,String((req.params as any)[0]||''),false);});

realStorageRouter.get('/storage/v1/object/:bucket/*',(req:StorageRequest,res)=>void stream(req,res,ctx(req),req.params.bucket,String((req.params as any)[0]||'')));
realStorageRouter.post('/storage/v1/object/:bucket/*',express.raw({type:()=>true,limit:'100mb'}),(req:StorageRequest,res)=>void upload(req,res,req.params.bucket,String((req.params as any)[0]||'')));
realStorageRouter.delete('/storage/v1/object/:bucket/*',async(req:StorageRequest,res)=>{try{const objectPath=String((req.params as any)[0]||'');const object=await realStorageEngine.object(ctx(req),req.params.bucket,objectPath);if(!object)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');if(!allowed(ctx(req),req.params.bucket,'DELETE',objectPath,{path:object.path,owner_id:object.createdBy}))return failure(res,403,'RLS_DENIED','Security policy denied storage delete.');const deleted=await realStorageEngine.remove(ctx(req),req.params.bucket,objectPath,req.query.soft!=='false',{id:object.id,version:object.version});if(!deleted)return failure(res,404,'OBJECT_NOT_FOUND','Object not found.');void webhookEngine.emit(ctx(req),'storage.object.deleted',{bucket:req.params.bucket,path:objectPath,soft:req.query.soft!=='false'},ctx(req).requestId);res.json({success:true});}catch(error){mutationFailure(res,error);}});
