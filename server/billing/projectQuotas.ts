import type {PoolClient} from 'pg';
import {postgres} from '../db/postgres';
import {randomUUID} from 'node:crypto';

export type ProjectQuotaScope={organizationId:string;projectId:string;environmentId:string};
export type ProjectQuotaLimits={storageBytes:number|null;apiRequests:number|null;databaseWarningBytes:number|null};
const month="date_trunc('month',now() AT TIME ZONE 'UTC')::date";
const storageUsageSql=`
 SELECT ((SELECT coalesce(sum(size),0) FROM storage_objects WHERE project_id=$1)
 +(SELECT coalesce(sum(size),0) FROM storage_object_versions WHERE project_id=$1)
 +(SELECT coalesce(sum(uploaded_bytes+obsolete_bytes),0) FROM storage_multipart_uploads WHERE project_id=$1 AND parts_cleaned_at IS NULL AND ($2::text IS NULL OR id<>$2)))::text AS used
`;
function numeric(value:unknown):number{
 const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw new Error('Quota measurement outside supported range.');return n;
}
function nullable(value:unknown):number|null{return value===null||value===undefined?null:numeric(value);}
export function parseProjectLimits(input:unknown):ProjectQuotaLimits{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid project limits.');
 const body=input as Record<string,unknown>;
 const keys=['storageBytes','apiRequests','databaseWarningBytes'];
 if(Object.keys(body).length!==3||keys.some(k=>!Object.hasOwn(body,k)||!(body[k]===null||(typeof body[k]==='number'&&Number.isSafeInteger(body[k])&&Number(body[k])>=0))))throw new Error('Invalid project limits.');
 return {storageBytes:body.storageBytes as number|null,apiRequests:body.apiRequests as number|null,databaseWarningBytes:body.databaseWarningBytes as number|null};
}
async function lockApi(client:PoolClient,organizationId:string){
 await client.query("SELECT pg_advisory_xact_lock(hashtext($1),8)",['brisabase-api-quota:'+organizationId]);
}
export async function reserveProjectApiRequest(client:PoolClient,organizationId:string,projectId:string){
 const row=(await client.query('SELECT api_requests FROM cloud_project_quotas WHERE organization_id=$1 AND project_id=$2',[organizationId,projectId])).rows[0];
 const used=(await client.query("SELECT requests FROM cloud_project_api_months WHERE organization_id=$1 AND project_id=$2 AND month_utc=date_trunc('month',now() AT TIME ZONE 'UTC')::date",[organizationId,projectId])).rows[0];
 const count=numeric(used?.requests??0),limit=nullable(row?.api_requests);
 if(limit!==null&&count>=limit)throw Object.assign(new Error('Project REST API quota exceeded.'),{code:'PLAN_LIMIT_EXCEEDED',metric:'api_requests',used:count,limit});
 await client.query("INSERT INTO cloud_project_api_months(organization_id,project_id,month_utc,requests) VALUES($1,$2,date_trunc('month',now() AT TIME ZONE 'UTC')::date,1) ON CONFLICT(project_id,month_utc) DO UPDATE SET requests=cloud_project_api_months.requests+1",[organizationId,projectId]);
}
export {lockApi};
export async function assertProjectStorage(client:PoolClient,organizationId:string,projectId:string,delta:number,excludeUploadId?:string){
 const row=(await client.query('SELECT storage_bytes FROM cloud_project_quotas WHERE organization_id=$1 AND project_id=$2',[organizationId,projectId])).rows[0];
 const limit=nullable(row?.storage_bytes);if(limit===null||delta===0)return;
 const used=numeric((await client.query(storageUsageSql,[projectId,excludeUploadId??null])).rows[0].used);
 if(delta>limit-used)throw Object.assign(new Error('Project storage quota exceeded.'),{code:'PLAN_LIMIT_EXCEEDED',metric:'storage_bytes',used,limit});
}
export async function projectQuotaSnapshot(scope:ProjectQuotaScope){
 const ids=[scope.organizationId,scope.projectId];
 const [limits,storage,api,db]=await Promise.all([
  postgres.query<{storage_bytes:string|null;api_requests:string|null;database_warning_bytes:string|null}>('SELECT storage_bytes,api_requests,database_warning_bytes FROM cloud_project_quotas WHERE organization_id=$1 AND project_id=$2',ids),
  postgres.query<{used:string}>(storageUsageSql,[scope.projectId,null]),
  postgres.query<{requests:string}>("SELECT requests FROM cloud_project_api_months WHERE organization_id=$1 AND project_id=$2 AND month_utc=date_trunc('month',now() AT TIME ZONE 'UTC')::date",ids),
  postgres.query<{used:string}>(`SELECT coalesce(sum(pg_catalog.pg_total_relation_size(c.oid)),0)::text AS used FROM project_database_registry r JOIN pg_catalog.pg_namespace n ON n.nspname=r.schema_name JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid WHERE r.project_id=$1 AND c.relkind IN ('r','m')`,[scope.projectId])
 ]);
 const l=limits[0];
 return {limits:{storageBytes:nullable(l?.storage_bytes),apiRequests:nullable(l?.api_requests),databaseWarningBytes:nullable(l?.database_warning_bytes)},usage:{storageBytes:numeric(storage[0]?.used??0),apiRequests:numeric(api[0]?.requests??0),databaseBytes:numeric(db[0]?.used??0)},apiPeriod:new Date().toISOString().slice(0,7),databaseMode:'warning-only' as const};
}
export async function saveProjectQuotas(scope:ProjectQuotaScope,userId:string,limits:ProjectQuotaLimits){
 await postgres.transaction(async client=>{
  // Same lock order as storage writers; API metering only uses the API lock.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1),4)",['brisabase-storage:'+scope.organizationId]);
  await lockApi(client,scope.organizationId);
  await client.query('INSERT INTO cloud_project_quotas(organization_id,project_id,storage_bytes,api_requests,database_warning_bytes) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id) DO UPDATE SET storage_bytes=EXCLUDED.storage_bytes,api_requests=EXCLUDED.api_requests,database_warning_bytes=EXCLUDED.database_warning_bytes,updated_at=now()',[scope.organizationId,scope.projectId,limits.storageBytes,limits.apiRequests,limits.databaseWarningBytes]);
  await client.query("INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id,metadata) VALUES($1,$2,$3,$4,$5,'project.quota.updated','project',$6,$7)",['audit_'+randomUUID(),scope.organizationId,scope.projectId,scope.environmentId,userId,scope.projectId,JSON.stringify(limits)]);
 });
 return projectQuotaSnapshot(scope);
}
