import { Router } from 'express';
import { postgres } from '../db/postgres';
import { observability } from '../observability';
import {parseProjectLimits,projectQuotaSnapshot,saveProjectQuotas} from '../billing/projectQuotas';
import type { AuthenticatedRequest } from '../middleware/auth';

export const realObservabilityRouter = Router();
function scope(req: any): { organizationId: string; projectId: string; environmentId: string } { if (!req.organizationId || !req.projectId || !req.environmentId) throw new Error('Authenticated observability scope is required.'); return { organizationId: req.organizationId, projectId: req.projectId, environmentId: req.environmentId }; }
function alertInput(body: any): any {
  const channels = body?.channels === undefined ? ['webhook'] : body.channels;
  if (!Array.isArray(channels) || channels.length !== 1 || channels[0] !== 'webhook') throw new Error('Only the durable webhook alert channel is available in the real runtime.');
  return { name: body?.name, metric: body?.metric, operator: body?.operator, threshold: Number(body?.threshold), severity: body?.severity || 'warning', channels, enabled: body?.enabled !== false };
}
function alertError(res: any, error: unknown): any { return res.status(400).json({ error: { code: 'ALERT_ERROR', message: error instanceof Error ? error.message : 'Unable to manage alert rule.' } }); }

async function logs(req: any, limit = 200): Promise<any[]> {
  const values: unknown[] = []; const terms: string[] = [];
  const add = (column: string, value: unknown) => { if (value !== undefined && value !== '') { values.push(value); terms.push(`${column}=$${values.length}`); } };
  const current = scope(req); add('organization_id', current.organizationId); add('project_id', current.projectId); add('environment_id', current.environmentId); add('level', req.query.level); add('service', req.query.service); add('request_id', req.query.requestId); add('trace_id', req.query.traceId);
  if (req.query.search) { values.push(`%${String(req.query.search)}%`); terms.push(`(message ILIKE $${values.length} OR event ILIKE $${values.length})`); }
  values.push(Math.min(Math.max(Number(req.query.limit) || limit, 1), 10_000));
  return postgres.query(`SELECT id,created_at AS timestamp,level,service,event,message,metadata,organization_id AS "organizationId",project_id AS "projectId",environment_id AS "environmentId",user_id AS "userId",request_id AS "requestId",trace_id AS "traceId",span_id AS "spanId" FROM observability_logs${terms.length ? ` WHERE ${terms.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT $${values.length}`, values);
}

realObservabilityRouter.get('/api/observability/overview', async (req, res) => res.json(await observability.persistentOverview(scope(req))));
realObservabilityRouter.get('/api/observability/logs', async (req, res) => res.json(await logs(req)));
realObservabilityRouter.get('/api/observability/metrics', async (req, res) => { const current = scope(req); res.json({ points: await observability.metrics.queryPersistent({ name: req.query.name as string, ...current, since: req.query.since as string, limit: Number(req.query.limit) || 500 }), summary: await observability.metrics.summaryPersistent(current) }); });
realObservabilityRouter.get('/api/observability/traces', async (req, res) => res.json(await observability.traces.listPersistent({ ...scope(req), requestId: req.query.requestId as string, traceId: req.query.traceId as string, limit: Number(req.query.limit) || 100 })));
realObservabilityRouter.get('/api/observability/traces/:traceId', async (req, res) => { const trace = await observability.traces.getPersistent(req.params.traceId, scope(req)); return trace ? res.json(trace) : res.status(404).json({ error: { code: 'TRACE_NOT_FOUND', message: 'Trace not found.' } }); });
realObservabilityRouter.get('/api/observability/alerts', (req, res) => { const current = scope(req); res.json({ rules: observability.alerts.list(current), events: observability.alerts.listEvents(100, current) }); });
realObservabilityRouter.post('/api/observability/alerts', async (req, res) => { try { const rule = observability.createAlert({ ...alertInput(req.body), ...scope(req), userId: (req as any).user?.id, service: 'observability' }); try { await observability.alerts.persist(rule); } catch (error) { observability.alerts.remove(rule.id); throw error; } return res.status(201).json(rule); } catch (error) { return alertError(res, error); } });
realObservabilityRouter.patch('/api/observability/alerts/:id', async (req, res) => { try { const current = scope(req); const previous = observability.alerts.get(req.params.id); if (!previous || previous.organizationId !== current.organizationId || previous.projectId !== current.projectId || previous.environmentId !== current.environmentId) return res.status(404).json({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert rule not found.' } }); const allowed = alertInput({ ...previous, ...req.body }); const updated = observability.alerts.update(previous.id, allowed); try { await observability.alerts.persist(updated); } catch (error) { observability.alerts.update(previous.id, previous); throw error; } return res.json(updated); } catch (error) { return alertError(res, error); } });
realObservabilityRouter.delete('/api/observability/alerts/:id', async (req, res) => { try { const current = scope(req); const rule = observability.alerts.get(req.params.id); if (!rule || rule.organizationId !== current.organizationId || rule.projectId !== current.projectId || rule.environmentId !== current.environmentId) return res.status(404).json({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert rule not found.' } }); await observability.alerts.removePersistent(rule.id); observability.alerts.remove(rule.id); return res.status(204).end(); } catch (error) { return alertError(res, error); } });
realObservabilityRouter.get('/api/observability/health', async (_req, res) => res.json(await observability.checkHealth()));
realObservabilityRouter.get('/api/observability/retention', (_req, res) => res.json(observability.retention.get()));
realObservabilityRouter.patch('/api/observability/retention', async (req, res) => { if (process.env.NODE_ENV === 'production') return res.status(403).json({ error: { code: 'GLOBAL_RETENTION_FORBIDDEN', message: 'Global telemetry retention is configured by the operator, not by a tenant session.' } }); try { const policy = observability.retention.set(req.body || {}); return res.json({ policy, pruned: await observability.flushPersistentRetention() }); } catch (error: any) { return res.status(400).json({ error: { code: 'RETENTION_ERROR', message: error?.message || 'Unable to update retention.' } }); } });
realObservabilityRouter.get('/api/observability/export/prometheus', async (req, res) => res.type('text/plain').send(observability.exporters.prometheus(await observability.metrics.queryPersistent({ ...scope(req), limit: 10_000 }))));
realObservabilityRouter.get('/api/observability/export/otlp', async (req, res) => res.json(observability.exporters.otlp(await logs(req, 10_000), await observability.traces.listPersistent({ ...scope(req), limit: 10_000 }), await observability.metrics.queryPersistent({ ...scope(req), limit: 10_000 }))));

/** Bounded real metrics and explicitly scoped registered-user count. */
realObservabilityRouter.get('/api/observability/console-summary',async(req,res)=>{
  const current=scope(req);const days=req.query.range==='7d'?7:1;const since=new Date(Date.now()-days*86400000).toISOString();const ids=[current.organizationId,current.projectId,current.environmentId];
  const [metrics,users,health]=await Promise.all([
    postgres.query<{name:string;count:number;total:number;average:number}>("SELECT name,count(*)::int AS count,sum(value)::float8 AS total,avg(value)::float8 AS average FROM (SELECT name,value FROM observability_metrics WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND timestamp >= $4 AND name IN ('api.requests','api.errors','api.latency_ms','realtime.events') ORDER BY timestamp DESC LIMIT 10000) sample GROUP BY name",[...ids,since]),
    postgres.query<{count:number}>('SELECT count(*)::int AS count FROM auth_users WHERE project_id=$1 AND environment_id=$2',ids.slice(1)),observability.checkHealth()
  ]);
  res.json({generatedAt:new Date().toISOString(),sampleLimit:10000,sampleCount:metrics.reduce((n,row)=>n+row.count,0),metrics:Object.fromEntries(metrics.map(row=>[row.name,{count:row.count,total:row.total,average:row.average}])),registeredUsers:users[0]?.count??0,health:health.map((h:{service:string;status:string;latencyMs:number})=>({service:h.service,status:h.status,latencyMs:h.latencyMs})),alerts:observability.alerts.listEvents(20,current).map(a=>({id:a.id,ruleName:a.ruleName,severity:a.severity,createdAt:a.createdAt}))});
});
realObservabilityRouter.get('/api/observability/audit',async(req,res)=>{
  const current=scope(req);const actor=req as AuthenticatedRequest;
  if(actor.authKind!=='admin'||!actor.user||!['owner','admin'].includes(actor.user.role)){res.status(403).json({error:{code:'AUDIT_FORBIDDEN',message:'Administrator required.'}});return;}
  const filter=(v:unknown)=>typeof v==='string'&&v.length<=120&&!v.includes(String.fromCharCode(0))?v:null;
  const action=filter(req.query.action??''),user=filter(req.query.actor??''),since=filter(req.query.since??'');const offset=Number(req.query.offset??0),limit=Number(req.query.limit??50);
  if(action===null||user===null||since===null||(since!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(since)||!Number.isFinite(Date.parse(since))))||!Number.isSafeInteger(offset)||offset<0||offset>9950||!Number.isSafeInteger(limit)||limit<1||limit>50){res.status(400).json({error:{code:'AUDIT_FILTER_INVALID',message:'Invalid audit filter.'}});return;}
  const rows=await postgres.query('SELECT id,created_at,user_id,action,resource_type,resource_id FROM audit_logs WHERE organization_id=$1 AND project_id=$2 AND environment_id=$3 AND ($4::text IS NULL OR action=$4) AND ($5::text IS NULL OR user_id=$5) AND ($6::timestamptz IS NULL OR created_at >= $6) ORDER BY created_at DESC,id DESC LIMIT $7 OFFSET $8',[current.organizationId,current.projectId,current.environmentId,action||null,user||null,since?new Date(since).toISOString():null,limit+1,offset]);
  res.json({items:rows.slice(0,limit),hasMore:rows.length>limit});
});

realObservabilityRouter.get('/api/observability/project-quotas',async(req,res)=>{
 const actor=req as AuthenticatedRequest;const current=scope(req);
 if(actor.authKind!=='admin'||!actor.user){res.status(403).json({error:{code:'QUOTA_FORBIDDEN',message:'Administrative session required.'}});return;}
 res.json({...await projectQuotaSnapshot(current),canManage:['owner','admin'].includes(actor.user.role)});
});
realObservabilityRouter.put('/api/observability/project-quotas',async(req,res)=>{
 const actor=req as AuthenticatedRequest;const current=scope(req);
 if(actor.authKind!=='admin'||!actor.user||!['owner','admin'].includes(actor.user.role)){res.status(403).json({error:{code:'QUOTA_FORBIDDEN',message:'Administrator required.'}});return;}
 let limits;try{limits=parseProjectLimits(req.body);}catch{res.status(400).json({error:{code:'QUOTA_INVALID',message:'Invalid project limits.'}});return;}
 res.json({...await saveProjectQuotas(current,actor.user.id,limits),canManage:true});
});
realObservabilityRouter.get('/api/observability/notifications',async(req,res)=>{
 const actor=req as AuthenticatedRequest;const current=scope(req);
 if(actor.authKind!=='admin'||!actor.user){res.status(403).json({error:{code:'NOTIFICATION_FORBIDDEN',message:'Administrative session required.'}});return;}
 const rows=await postgres.query<{id:string;ruleName:string;severity:string;createdAt:string;read:boolean}>(`SELECT e.id,coalesce(e.definition->>'ruleName','Alert') AS "ruleName",e.definition->>'severity' AS severity,e.created_at AS "createdAt",(r.event_id IS NOT NULL) AS read FROM observability_alert_events e LEFT JOIN cloud_console_alert_reads r ON r.event_id=e.id AND r.user_id=$4 WHERE e.organization_id=$1 AND e.project_id=$2 AND e.environment_id=$3 ORDER BY e.created_at DESC,e.id DESC LIMIT 100`,[current.organizationId,current.projectId,current.environmentId,actor.user.id]);
 res.json({events:rows,unread:rows.filter(r=>!r.read).length,window:100});
});
realObservabilityRouter.post('/api/observability/notifications/read',async(req,res)=>{
 const actor=req as AuthenticatedRequest;const current=scope(req);
 if(actor.authKind!=='admin'||!actor.user){res.status(403).json({error:{code:'NOTIFICATION_FORBIDDEN',message:'Administrative session required.'}});return;}
 const ids:unknown=req.body?.ids;
 if(!Array.isArray(ids)||ids.length<1||ids.length>100||ids.some(id=>typeof id!=='string'||!/^alr_[a-f0-9]{20}$/.test(id))){res.status(400).json({error:{code:'NOTIFICATION_INVALID',message:'Invalid event identifiers.'}});return;}
 await postgres.execute('INSERT INTO cloud_console_alert_reads(user_id,event_id) SELECT $4,e.id FROM observability_alert_events e WHERE e.organization_id=$1 AND e.project_id=$2 AND e.environment_id=$3 AND e.id=ANY($5::text[]) ON CONFLICT(user_id,event_id) DO NOTHING',[current.organizationId,current.projectId,current.environmentId,actor.user.id,ids]);
 res.status(204).end();
});
