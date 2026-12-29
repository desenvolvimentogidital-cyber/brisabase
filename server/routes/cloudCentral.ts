import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { postgres } from '../db/postgres';
import { config } from '../config';
import { AuthenticatedRequest } from '../middleware/auth';
import { CentralError, assertQuota, catalog, limits, mayManage, validateWorkload } from '../infrastructure/cloudCentralPolicy';

export const cloudCentralRouter = Router();
function scope(req: AuthenticatedRequest, write = false) {
  if (req.authKind !== 'admin' || !req.user) throw new CentralError(403, 'Administrative session required.');
  if (!req.organizationId || !req.projectId || !req.environmentId) throw new CentralError(403, 'Project and environment required.');
  if (write && !mayManage(req.user.role)) throw new CentralError(403, 'Owner or administrator required.');
  return { ids:[req.organizationId,req.projectId,req.environmentId], userId:req.user.id, role:req.user.role };
}
function fail(res: Response, error: unknown) {
  return res.status(error instanceof CentralError ? error.status : 500).json({ error:{ code:'CLOUD_CENTRAL_ERROR', message:error instanceof CentralError ? error.message : 'Infrastructure request failed.' } });
}
const fields = 'id,name,image,cpu_millis,memory_mib,port,status,created_at,cancelled_at,qualification_status,qualification_attempts,qualified_at';
const usageSql = "SELECT count(*)::int AS workloads, COALESCE(sum(cpu_millis),0)::int AS \"cpuMillis\", COALESCE(sum(memory_mib),0)::int AS \"memoryMiB\" FROM cloud_workload_requests r WHERE organization_id=$1 AND project_id=$2 AND (status='pending_worker' OR EXISTS (SELECT 1 FROM cloud_release_sessions s WHERE s.workload_id=r.id AND s.state IN ('starting','running','stopping')))";
cloudCentralRouter.get('/api/infrastructure/central', async(req,res)=>{
  try {
    const ctx=scope(req as AuthenticatedRequest);
    const [workloads, usage]=await Promise.all([
      postgres.query('SELECT '+fields+' FROM cloud_workload_requests WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 ORDER BY created_at DESC LIMIT 100',ctx.ids),
      postgres.query(usageSql,ctx.ids.slice(0,2)),
    ]);
    return res.json({ catalog, workloads, usage:usage[0], limits, canManage:mayManage(ctx.role), executionEnabled:false, externalProvisioningEnabled:false });
  } catch(error){return fail(res,error);}
});
cloudCentralRouter.post('/api/infrastructure/central/workloads',async(req,res)=>{
  try {
    const ctx=scope(req as AuthenticatedRequest,true);
    const spec=validateWorkload(req.body);
    const result=await postgres.transaction(async client=>{
      // Serialize quota and idempotency operations across project environments.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['cloud-workloads:'+ctx.ids[0]+':'+ctx.ids[1]]);
      const existing=(await client.query('SELECT '+fields+' FROM cloud_workload_requests WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND request_key=$4',[...ctx.ids,spec.requestKey])).rows[0];
      if(existing){
        if(existing.name!==spec.name||existing.image!==spec.image||existing.cpu_millis!==spec.cpuMillis||existing.memory_mib!==spec.memoryMiB||existing.port!==spec.port) throw new CentralError(409,'Request key already used with different specification.');
        return {created:false, row:existing};
      }
      const used=(await client.query(usageSql,ctx.ids.slice(0,2))).rows[0];
      assertQuota(used,spec);
      const id=crypto.randomUUID();
      const row=(await client.query('INSERT INTO cloud_workload_requests(id,organization_id,project_id,environment_id,request_key,name,image,cpu_millis,memory_mib,port,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING '+fields,[id,...ctx.ids,spec.requestKey,spec.name,spec.image,spec.cpuMillis,spec.memoryMiB,spec.port,ctx.userId])).rows[0];
      await client.query('INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[crypto.randomUUID(),...ctx.ids,ctx.userId,'cloud.workload.request','cloud_workload',id,JSON.stringify({cpuMillis:spec.cpuMillis,memoryMiB:spec.memoryMiB})]);
      return {created:true,row};
    });
    return res.status(result.created?201:200).json(result.row);
  }catch(error){return fail(res,error);}
});
cloudCentralRouter.post('/api/infrastructure/central/workloads/:id/cancel',async(req,res)=>{
  try{
    const ctx=scope(req as AuthenticatedRequest,true);
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(req.params.id)) throw new CentralError(400,'Invalid workload ID.');
    const row=await postgres.transaction(async client=>{
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['cloud-workloads:'+ctx.ids[0]+':'+ctx.ids[1]]);
      const current=(await client.query('SELECT '+fields+' FROM cloud_workload_requests WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND id=$4 FOR UPDATE',[...ctx.ids,req.params.id])).rows[0];
      if(!current) throw new CentralError(404,'Workload not found.');
      if(current.status==='cancelled') return current;
      const updated=(await client.query("UPDATE cloud_workload_requests SET status='cancelled',cancelled_at=now(),qualification_lease_id=NULL,qualification_lease_until=NULL WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND id=$4 RETURNING "+fields,[...ctx.ids,req.params.id])).rows[0];
      await client.query("UPDATE cloud_release_sessions SET state=CASE WHEN state='authorized' THEN 'stopped' ELSE 'stopping' END,stopped_at=CASE WHEN state='authorized' THEN now() ELSE stopped_at END WHERE workload_id=$1 AND state<>'stopped'",[req.params.id]);
      await client.query('INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),...ctx.ids,ctx.userId,'cloud.workload.cancel','cloud_workload',req.params.id]);
      return updated;
    });
    return res.json(row);
  }catch(error){return fail(res,error);}
});

cloudCentralRouter.get('/api/infrastructure/central/workloads/:id/attempts',async(req,res)=>{
  try{
    const ctx=scope(req as AuthenticatedRequest);
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(req.params.id))throw new CentralError(400,'Invalid workload ID.');
    const exists=await postgres.query('SELECT id FROM cloud_workload_requests WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND id=$4',[...ctx.ids,req.params.id]);
    if(!exists.length)throw new CentralError(404,'Workload not found.');
    // Never expose the lease identifier or token hashes in administrative history.
    const rows=await postgres.query('SELECT a.attempt_no,a.worker_id,a.state,a.started_at,a.expires_at,a.finished_at FROM cloud_qualification_attempts a JOIN cloud_workload_requests r ON r.id=a.workload_id WHERE r.organization_id=$1 AND r.project_id=$2 AND r.environment_id=$3 AND r.id=$4 ORDER BY a.attempt_no',[...ctx.ids,req.params.id]);
    res.setHeader('Cache-Control','no-store');return res.json(rows);
  }catch(error){return fail(res,error);}
});

const sessionFields="s.id,s.workload_id,s.worker_id,CASE WHEN s.state IN ('starting','running','stopping') AND s.lease_until<=now() THEN 'recovery_required' ELSE s.state END AS state,s.created_at,s.started_at,s.last_renewed_at,s.stopped_at,s.service_fingerprint,s.gateway_fingerprint,s.recovery_requested_at,s.recovered_at";
const sessionUuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function integrationOnly(){if(config.production||!config.integrationMode)throw new CentralError(403,'Lifecycle qualification is disabled outside integration mode.');}
cloudCentralRouter.post('/api/infrastructure/central/workloads/:id/authorize-session',async(req,res)=>{
  try{
    integrationOnly();const ctx=scope(req as AuthenticatedRequest,true),id=req.params.id,workerId=req.body?.workerId;
    if(!sessionUuid.test(id)||typeof workerId!=='string'||!sessionUuid.test(workerId)||Object.keys(req.body||{}).join(',')!=='workerId')throw new CentralError(400,'Invalid session authorization.');
    const session=await postgres.transaction(async client=>{
      // Serialize with worker rotation and with cancellation. No Docker access.
      const worker=(await client.query('SELECT id FROM cloud_workers WHERE id=$1 AND organization_id=$2 AND project_id=$3 AND environment_id=$4 AND enrolled_at IS NOT NULL AND revoked_at IS NULL AND token_hash IS NOT NULL FOR UPDATE',[workerId,...ctx.ids])).rows[0];
      if(!worker)throw new CentralError(404,'Worker not found.');
      const row=(await client.query("SELECT id FROM cloud_workload_requests WHERE id=$1 AND organization_id=$2 AND project_id=$3 AND environment_id=$4 AND status='pending_worker' AND qualification_status='qualified' AND port=8443 FOR UPDATE",[id,...ctx.ids])).rows[0];
      if(!row)throw new CentralError(409,'A qualified active reservation in this scope is required.');
      const existing=(await client.query('SELECT id,worker_id,state FROM cloud_release_sessions WHERE workload_id=$1',[id])).rows[0];
      if(existing){if(existing.worker_id!==workerId||existing.state!=='authorized')throw new CentralError(409,'Session already exists.');return {id:existing.id,state:existing.state};}
      const sid=crypto.randomUUID();
      await client.query('INSERT INTO cloud_release_sessions(id,workload_id,worker_id,authorized_by) VALUES($1,$2,$3,$4)',[sid,id,workerId,ctx.userId]);
      await client.query('INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),...ctx.ids,ctx.userId,'cloud.session.authorize','cloud_release_session',sid]);
      return {id:sid,state:'authorized'};
    });
    res.setHeader('Cache-Control','no-store');return res.status(201).json(session);
  }catch(e){return fail(res,e);}
});
cloudCentralRouter.get('/api/infrastructure/central/workloads/:id/session',async(req,res)=>{
  try{
    integrationOnly();const ctx=scope(req as AuthenticatedRequest);
    if(!sessionUuid.test(req.params.id))throw new CentralError(400,'Invalid workload ID.');
    const rows=await postgres.query('SELECT '+sessionFields+' FROM cloud_release_sessions s JOIN cloud_workload_requests r ON r.id=s.workload_id WHERE r.id=$1 AND r.organization_id=$2 AND r.project_id=$3 AND r.environment_id=$4',[req.params.id,...ctx.ids]);
    if(!rows.length)throw new CentralError(404,'Session not found.');
    res.setHeader('Cache-Control','no-store');return res.json(rows[0]);
  }catch(e){return fail(res,e);}
});
cloudCentralRouter.post('/api/infrastructure/central/workloads/:id/stop-session',async(req,res)=>{
  try{
    integrationOnly();const ctx=scope(req as AuthenticatedRequest,true);
    if(!sessionUuid.test(req.params.id))throw new CentralError(400,'Invalid workload ID.');
    const row=await postgres.transaction(async client=>{
      const rows=(await client.query("UPDATE cloud_release_sessions s SET state=CASE WHEN s.state='authorized' THEN 'stopped' WHEN s.state='stopped' THEN 'stopped' ELSE 'stopping' END,stopped_at=CASE WHEN s.state='authorized' THEN now() ELSE s.stopped_at END FROM cloud_workload_requests r WHERE s.workload_id=r.id AND r.id=$1 AND r.organization_id=$2 AND r.project_id=$3 AND r.environment_id=$4 RETURNING s.id,s.state",[req.params.id,...ctx.ids])).rows;
      if(!rows.length)throw new CentralError(404,'Session not found.');
      await client.query('INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),...ctx.ids,ctx.userId,'cloud.session.stop','cloud_release_session',rows[0].id]);
      return rows[0];
    });
    return res.json(row);
  }catch(e){return fail(res,e);}
});
