import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { postgres } from '../db/postgres';
import { config } from '../config';
import { AuthenticatedRequest } from '../middleware/auth';
import { CentralError, mayManage } from '../infrastructure/cloudCentralPolicy';

export const cloudWorkerAdminRouter=Router();
export const cloudWorkerProtocolRouter=Router();
const token=()=>crypto.randomBytes(32).toString('base64url');
const digest=(value:string)=>crypto.createHash('sha256').update(value).digest('hex');
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const secretPattern=/^[A-Za-z0-9_-]{43}$/;
const safeFields='id,name,enrolled_at,last_seen_at,revoked_at,created_at,enrollment_expires_at';
function scope(req:AuthenticatedRequest, write=false){
  if(req.authKind!=='admin'||!req.user||!req.organizationId||!req.projectId||!req.environmentId) throw new CentralError(403,'Administrative project scope required.');
  if(write&&!mayManage(req.user.role))throw new CentralError(403,'Owner or administrator required.');
  return {ids:[req.organizationId,req.projectId,req.environmentId],userId:req.user.id};
}
function fail(res:Response,e:unknown){return res.status(e instanceof CentralError?e.status:500).json({error:{code:'CLOUD_WORKER_ERROR',message:e instanceof CentralError?e.message:'Worker operation failed.'}});}
function noCache(res:Response){res.setHeader('Cache-Control','no-store');}
async function audit(client:PoolClient,ids:string[],userId:string,action:string,workerId:string){
  await client.query('INSERT INTO audit_logs(id,organization_id,project_id,environment_id,user_id,action,resource_type,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),...ids,userId,action,'cloud_worker',workerId]);
}
cloudWorkerAdminRouter.get('/api/infrastructure/central/workers',async(req,res)=>{
  try{const ctx=scope(req as AuthenticatedRequest);return res.json(await postgres.query('SELECT '+safeFields+' FROM cloud_workers WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 ORDER BY created_at DESC LIMIT 100',ctx.ids));}catch(e){return fail(res,e);}
});
cloudWorkerAdminRouter.post('/api/infrastructure/central/workers',async(req,res)=>{
  try{
    const ctx=scope(req as AuthenticatedRequest,true);
    const name=req.body?.name;
    if(typeof name!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)||Object.keys(req.body||{}).some(k=>k!=='name'))throw new CentralError(400,'Invalid worker name.');
    const id=crypto.randomUUID(), enrollmentToken=token();
    await postgres.transaction(async client=>{
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['cloud-workers:'+ctx.ids[0]+':'+ctx.ids[1]]);
      const count=(await client.query('SELECT count(*)::int n FROM cloud_workers WHERE organization_id=$1 AND project_id=$2 AND revoked_at IS NULL',ctx.ids.slice(0,2))).rows[0].n;
      if(count>=4)throw new CentralError(409,'Project worker limit reached.');
      await client.query("INSERT INTO cloud_workers(id,organization_id,project_id,environment_id,name,enrollment_hash,enrollment_expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '15 minutes')",[id,...ctx.ids,name,digest(enrollmentToken)]);
      await audit(client,ctx.ids,ctx.userId,'cloud.worker.register',id);
    });
    noCache(res);return res.status(201).json({id,enrollmentToken,expiresInSeconds:900});
  }catch(e){return fail(res,e);}
});
for(const operation of ['rotate','revoke'] as const){
  cloudWorkerAdminRouter.post('/api/infrastructure/central/workers/:id/'+operation,async(req,res)=>{
    try{
      const ctx=scope(req as AuthenticatedRequest,true);
      const id=req.params.id;
      if(!uuid.test(id))throw new CentralError(400,'Invalid worker ID.');
      const enrollmentToken=operation==='rotate'?token():null;
      await postgres.transaction(async client=>{
        const current=(await client.query('SELECT id,revoked_at FROM cloud_workers WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND id=$4 FOR UPDATE',[...ctx.ids,id])).rows[0];
        if(!current)throw new CentralError(404,'Worker not found.');
        if(operation==='rotate'&&current.revoked_at)throw new CentralError(409,'Revoked worker cannot be rotated.');
        if(operation==='revoke'){
          await client.query('UPDATE cloud_workers SET revoked_at=COALESCE(revoked_at,now()),token_hash=NULL,enrollment_hash=NULL,enrollment_expires_at=NULL WHERE id=$1',[id]);
        }else{
          await client.query("UPDATE cloud_workers SET token_hash=NULL,enrolled_at=NULL,last_seen_at=NULL,enrollment_hash=$2,enrollment_expires_at=now()+interval '15 minutes' WHERE id=$1",[id,digest(enrollmentToken!)]);
        }
        await client.query("UPDATE cloud_workload_requests SET qualification_status=CASE WHEN qualification_attempts>=3 THEN 'exhausted' ELSE 'pending' END,qualification_worker_id=NULL,qualification_lease_id=NULL,qualification_lease_until=NULL WHERE qualification_worker_id=$1 AND qualification_status='leased' AND status='pending_worker'",[id]);
        await client.query("UPDATE cloud_release_sessions SET state=CASE WHEN state='authorized' THEN 'stopped' ELSE 'stopping' END,stopped_at=CASE WHEN state='authorized' THEN now() ELSE stopped_at END WHERE worker_id=$1 AND state<>'stopped'",[id]);
        await audit(client,ctx.ids,ctx.userId,'cloud.worker.'+operation,id);
      });
      noCache(res);return res.json(operation==='rotate'?{id,enrollmentToken,expiresInSeconds:900}:{id,revoked:true});
    }catch(e){return fail(res,e);}
  });
}
cloudWorkerProtocolRouter.post('/internal/cloud-workers/enroll',async(req,res)=>{
  try{
    const {id,enrollmentToken}=req.body||{};
    if(typeof id!=='string'||!uuid.test(id)||typeof enrollmentToken!=='string'||!secretPattern.test(enrollmentToken))throw new CentralError(401,'Invalid enrollment credentials.');
    const workerToken=token();
    const rows=await postgres.query("UPDATE cloud_workers SET enrollment_hash=NULL,enrollment_expires_at=NULL,token_hash=$3,enrolled_at=now(),last_seen_at=now() WHERE id=$1 AND enrollment_hash=$2 AND enrollment_expires_at>now() AND revoked_at IS NULL AND token_hash IS NULL RETURNING id",[id,digest(enrollmentToken),digest(workerToken)]);
    if(!rows.length)throw new CentralError(401,'Invalid enrollment credentials.');
    noCache(res);return res.json({id,workerToken});
  }catch(e){return fail(res,e);}
});
async function withWorker<T>(req:Request,fn:(client:PoolClient,worker:{id:string;organization_id:string;project_id:string;environment_id:string})=>Promise<T>){
  const auth=req.headers.authorization||'';
  const presented=auth.startsWith('Bearer ')?auth.slice(7):'';
  if(!secretPattern.test(presented))throw new CentralError(401,'Worker authentication required.');
  return postgres.transaction(async client=>{
    const worker=(await client.query('SELECT id,organization_id,project_id,environment_id FROM cloud_workers WHERE token_hash=$1 AND revoked_at IS NULL AND enrolled_at IS NOT NULL FOR UPDATE',[digest(presented)])).rows[0];
    if(!worker)throw new CentralError(401,'Worker authentication required.');
    await client.query('UPDATE cloud_workers SET last_seen_at=now() WHERE id=$1',[worker.id]);
    return fn(client,worker);
  });
}
cloudWorkerProtocolRouter.post('/internal/cloud-workers/heartbeat',async(req,res)=>{
  try{await withWorker(req,async()=>null);return res.json({ok:true,executionEnabled:false});}catch(e){return fail(res,e);}
});
cloudWorkerProtocolRouter.post('/internal/cloud-workers/claim',async(req,res)=>{
  try{
    const job=await withWorker(req,async(client,w)=>{
      const ids=[w.organization_id,w.project_id,w.environment_id];
      // One active lease per worker. Expired work may be retried at most 3 times.
      await client.query("UPDATE cloud_workload_requests SET qualification_status='exhausted',qualification_worker_id=NULL,qualification_lease_until=NULL,qualification_lease_id=NULL WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND status='pending_worker' AND qualification_status='leased' AND qualification_lease_until<=now() AND qualification_attempts>=3",ids);
      const active=(await client.query("SELECT id FROM cloud_workload_requests WHERE qualification_worker_id=$1 AND qualification_status='leased' AND qualification_lease_until>now() AND status='pending_worker'",[w.id])).rows[0];
      if(active)return null;
      const lease=crypto.randomUUID();
      return (await client.query("UPDATE cloud_workload_requests SET qualification_status='leased',qualification_attempts=qualification_attempts+1,qualification_worker_id=$4,qualification_lease_id=$5,qualification_lease_until=now()+interval '2 minutes' WHERE id=(SELECT id FROM cloud_workload_requests WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND status='pending_worker' AND qualification_attempts<3 AND (qualification_status='pending' OR (qualification_status='leased' AND qualification_lease_until<=now())) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,name,image,cpu_millis,memory_mib,port,qualification_lease_id,qualification_lease_until",[...ids,w.id,lease])).rows[0]||null;
    });
    noCache(res);return res.json({job,kind:'validate-spec-only',executionEnabled:false});
  }catch(e){return fail(res,e);}
});
cloudWorkerProtocolRouter.post('/internal/cloud-workers/result',async(req,res)=>{
  try{
    const {id,leaseId,accepted}=req.body||{};
    if(typeof id!=='string'||!uuid.test(id)||typeof leaseId!=='string'||!uuid.test(leaseId)||typeof accepted!=='boolean')throw new CentralError(400,'Invalid qualification result.');
    const result=await withWorker(req,async(client,w)=>{
      const rows=(await client.query("UPDATE cloud_workload_requests SET qualification_status=$6,qualified_at=now(),qualification_lease_id=NULL,qualification_lease_until=NULL WHERE id=$1 AND qualification_lease_id=$2 AND qualification_worker_id=$3 AND project_id=$4 AND environment_id=$5 AND organization_id=$7 AND qualification_status='leased' AND qualification_lease_until>now() AND status='pending_worker' RETURNING id,qualification_status",[id,leaseId,w.id,w.project_id,w.environment_id,accepted?'qualified':'rejected',w.organization_id])).rows;
      if(!rows.length)throw new CentralError(409,'Lease is no longer valid.');
      return rows[0];
    });
    return res.json(result);
  }catch(e){return fail(res,e);}
});

 // A read-only receipt resolves a lost result response without replaying the
 // result operation or trusting a stale lease. Revoked credentials still fail.
cloudWorkerProtocolRouter.post('/internal/cloud-workers/result-status',async(req,res)=>{
  try{
    const {id,leaseId}=req.body||{};
    if(typeof id!=='string'||!uuid.test(id)||typeof leaseId!=='string'||!uuid.test(leaseId))throw new CentralError(400,'Invalid receipt request.');
    const receipt=await withWorker(req,async(client,w)=>{
      const row=(await client.query("SELECT a.workload_id AS id,a.state AS qualification_status FROM cloud_qualification_attempts a JOIN cloud_workload_requests r ON r.id=a.workload_id WHERE a.lease_id=$1 AND a.workload_id=$2 AND a.worker_id=$3 AND r.organization_id=$4 AND r.project_id=$5 AND r.environment_id=$6",[leaseId,id,w.id,w.organization_id,w.project_id,w.environment_id])).rows[0];
      if(!row)throw new CentralError(404,'Qualification receipt not found.');
      if(!['qualified','rejected'].includes(row.qualification_status))throw new CentralError(409,'Qualification result not committed.');
      return row;
    });
    noCache(res);return res.json(receipt);
  }catch(e){return fail(res,e);}
});

function integrationSessionOnly(){if(config.production||!config.integrationMode)throw new CentralError(403,'Lifecycle qualification is disabled outside integration mode.');}
cloudWorkerProtocolRouter.post('/internal/cloud-workers/session-claim',async(req,res)=>{
  try{
    integrationSessionOnly();
    const id=req.body?.id;if(typeof id!=='string'||!uuid.test(id))throw new CentralError(400,'Invalid session.');
    const job=await withWorker(req,async(client,w)=>{
      const lease=crypto.randomUUID();
      const rows=(await client.query("UPDATE cloud_release_sessions s SET state='starting',lease_id=$2,lease_until=now()+interval '90 seconds' FROM cloud_workload_requests r WHERE s.id=$1 AND s.workload_id=r.id AND s.worker_id=$3 AND r.organization_id=$4 AND r.project_id=$5 AND r.environment_id=$6 AND r.status='pending_worker' AND r.qualification_status='qualified' AND s.state='authorized' RETURNING r.id,r.image,r.cpu_millis,r.memory_mib,r.port,s.lease_id AS qualification_lease_id,s.lease_until AS qualification_lease_until",[id,lease,w.id,w.organization_id,w.project_id,w.environment_id])).rows;
      if(!rows.length)throw new CentralError(409,'Session not authorized or already claimed.');
      return rows[0];
    });
    noCache(res);return res.json({job,kind:'disposable-lifecycle-only',executionEnabled:false});
  }catch(e){return fail(res,e);}
});
cloudWorkerProtocolRouter.post('/internal/cloud-workers/session-renew',async(req,res)=>{
  try{
    integrationSessionOnly();
    const {id,leaseId,serviceFingerprint,gatewayFingerprint}=req.body||{};if(typeof id!=='string'||!uuid.test(id)||typeof leaseId!=='string'||!uuid.test(leaseId)||typeof serviceFingerprint!=='string'||! /^[a-f0-9]{64}$/.test(serviceFingerprint)||typeof gatewayFingerprint!=='string'||! /^[a-f0-9]{64}$/.test(gatewayFingerprint)||serviceFingerprint===gatewayFingerprint)throw new CentralError(400,'Invalid session lease or identity.');
    const result=await withWorker(req,async(client,w)=>{
      const rows=(await client.query("UPDATE cloud_release_sessions s SET service_fingerprint=COALESCE(s.service_fingerprint,$7),gateway_fingerprint=COALESCE(s.gateway_fingerprint,$8),state='running',started_at=COALESCE(s.started_at,now()),last_renewed_at=now(),lease_until=now()+interval '20 seconds' FROM cloud_workload_requests r WHERE s.id=$1 AND s.lease_id=$2 AND s.worker_id=$3 AND s.workload_id=r.id AND r.organization_id=$4 AND r.project_id=$5 AND r.environment_id=$6 AND r.status='pending_worker' AND s.state IN ('starting','running') AND s.lease_until>now() AND (s.service_fingerprint IS NULL OR s.service_fingerprint=$7) AND (s.gateway_fingerprint IS NULL OR s.gateway_fingerprint=$8) RETURNING s.lease_until",[id,leaseId,w.id,w.organization_id,w.project_id,w.environment_id,serviceFingerprint,gatewayFingerprint])).rows;
      if(!rows.length)throw new CentralError(409,'Session stopped, expired or unauthorized.');
      return rows[0];
    });
    noCache(res);return res.json(result);
  }catch(e){return fail(res,e);}
});
cloudWorkerProtocolRouter.post('/internal/cloud-workers/session-finish',async(req,res)=>{
  try{
    integrationSessionOnly();
    const {id,leaseId}=req.body||{};if(typeof id!=='string'||!uuid.test(id)||typeof leaseId!=='string'||!uuid.test(leaseId))throw new CentralError(400,'Invalid session lease.');
    const result=await withWorker(req,async(client,w)=>{
      // Only the assigned authenticated agent can attest cleanup. This is
      // idempotent, but not proof against a compromised operator host.
      const rows=(await client.query("UPDATE cloud_release_sessions s SET state='stopped',stopped_at=COALESCE(s.stopped_at,now()),recovered_at=CASE WHEN s.recovery_requested_at IS NOT NULL THEN COALESCE(s.recovered_at,now()) ELSE s.recovered_at END FROM cloud_workload_requests r WHERE s.id=$1 AND s.lease_id=$2 AND s.worker_id=$3 AND s.workload_id=r.id AND r.organization_id=$4 AND r.project_id=$5 AND r.environment_id=$6 AND s.state IN ('starting','running','stopping','stopped') RETURNING s.id,s.state,s.stopped_at",[id,leaseId,w.id,w.organization_id,w.project_id,w.environment_id])).rows;
      if(!rows.length)throw new CentralError(409,'Session cleanup not authorized.');
      return rows[0];
    });
    noCache(res);return res.json(result);
  }catch(e){return fail(res,e);}
});

cloudWorkerProtocolRouter.post('/internal/cloud-workers/session-recovery',async(req,res)=>{
  try{
    integrationSessionOnly();const id=req.body?.id;
    if(typeof id!=='string'||!uuid.test(id))throw new CentralError(400,'Invalid session.');
    const result=await withWorker(req,async(client,w)=>{
      // A database fence must precede local removal. No new execution lease
      // may be granted for this session, and no other worker may adopt it.
      const rows=(await client.query("UPDATE cloud_release_sessions s SET state='stopping',recovery_requested_at=COALESCE(s.recovery_requested_at,now()) FROM cloud_workload_requests r WHERE s.id=$1 AND s.worker_id=$2 AND s.workload_id=r.id AND r.organization_id=$3 AND r.project_id=$4 AND r.environment_id=$5 AND s.state IN ('starting','running','stopping') AND s.lease_until<=now() AND s.lease_id IS NOT NULL RETURNING s.workload_id,s.lease_id",[id,w.id,w.organization_id,w.project_id,w.environment_id])).rows;
      if(!rows.length)throw new CentralError(409,'Session not eligible for recovery.');
      return rows[0];
    });
    noCache(res);return res.json(result);
  }catch(e){return fail(res,e);}
});

cloudWorkerProtocolRouter.post('/internal/cloud-workers/session-recoverable',async(req,res)=>{
  try{
    integrationSessionOnly();
    if(Object.keys(req.body||{}).length)throw new CentralError(400,'Unexpected recovery discovery parameters.');
    const rows=await withWorker(req,async(client,w)=>(await client.query("SELECT s.id FROM cloud_release_sessions s JOIN cloud_workload_requests r ON r.id=s.workload_id WHERE s.worker_id=$1 AND r.organization_id=$2 AND r.project_id=$3 AND r.environment_id=$4 AND s.state IN ('starting','running','stopping') AND s.lease_until<=now() AND s.lease_id IS NOT NULL ORDER BY s.created_at,s.id LIMIT 4",[w.id,w.organization_id,w.project_id,w.environment_id])).rows);
    noCache(res);return res.json({sessions:rows});
  }catch(e){return fail(res,e);}
});
