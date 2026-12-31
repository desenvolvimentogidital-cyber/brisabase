import { routeLimitOptions } from '../security/httpRateLimit';
import crypto from 'node:crypto';
import { Router, raw } from 'express';
import { rateLimit, type Store } from 'express-rate-limit';
import { redisClient } from '../redis';
import { hostingEngine, HostingContext } from '../platform/hostingEngine';
import { config } from '../config';

export const hostingPublicRouter = Router();
export const hostingManagementRouter = Router();
export const hostingCustomDomainRouter = Router();
export const hostingInternalRouter = Router();

function context(req: any): HostingContext {
  if (!req.organizationId || !req.projectId || !req.environmentId || !req.user?.id || !req.user?.role) throw new Error('Authenticated organization, project, environment, and user scope are required.');
  return { organizationId:req.organizationId,projectId:req.projectId,environmentId:req.environmentId,userId:req.user.id,role:req.user.role,requestId:req.headers['x-request-id'] as string|undefined,ip:req.ip,userAgent:req.headers['user-agent'] };
}
function fail(res:any,error:any){ const detail=error?.message||'Hosting operation failed.'; const status=/not found/i.test(detail)?404:/already|unique|duplicate|cannot be pruned/i.test(detail)?409:/requires|required|invalid|exceeds|at most|disabled|verification/i.test(detail)?400:500; const message=status>=500&&process.env.NODE_ENV==='production'?'Hosting operation failed.':detail; return res.status(status).json({error:{code:status===404?'HOSTING_NOT_FOUND':status===409?'HOSTING_CONFLICT':'HOSTING_ERROR',message}}); }

// Shared Redis window: Caddy's authorization endpoint must not allow
// unlimited authentication attempts across API replicas.
const ASK_WINDOW_MS=60_000;
class HostingAskStore implements Store {
  readonly localKeys=false;
  constructor(readonly prefix='rate:hosting:tls-ask:v1:'){}
  async increment(key:string){return redisClient.incrementHttpWindow(this.prefix+key,ASK_WINDOW_MS);}
  async decrement(key:string){await redisClient.decrementHttpWindow(this.prefix+key);}
  async resetKey(key:string){await redisClient.del(this.prefix+key);}
}
const hostingAskLimit=rateLimit({
  windowMs:ASK_WINDOW_MS,
  limit:120,
  ipv6Subnet:56,
  standardHeaders:'draft-8',
  legacyHeaders:false,
  passOnStoreError:false,
  store:new HostingAskStore(),
  message:{error:{code:'RATE_LIMIT_EXCEEDED',message:'Too many certificate authorization attempts.'}},
});

const hostingPruneLimit=rateLimit({
  windowMs:ASK_WINDOW_MS,limit:30,ipv6Subnet:56,standardHeaders:'draft-8',legacyHeaders:false,passOnStoreError:false,
  store:new HostingAskStore('rate:hosting:prune:v1:'),
  message:{error:{code:'RATE_LIMIT_EXCEEDED',message:'Too many hosting cleanup requests.'}},
});

const hostingPreviewIssueLimit=rateLimit({
  windowMs:ASK_WINDOW_MS,limit:30,ipv6Subnet:56,standardHeaders:'draft-8',legacyHeaders:false,passOnStoreError:false,
  store:new HostingAskStore('rate:hosting:preview-issue:v1:'),
  message:{error:{code:'RATE_LIMIT_EXCEEDED',message:'Too many preview grants.'}},
});
const hostingPreviewReadLimit=rateLimit({
  windowMs:ASK_WINDOW_MS,limit:600,ipv6Subnet:56,standardHeaders:'draft-8',legacyHeaders:false,passOnStoreError:false,
  store:new HostingAskStore('rate:hosting:preview-read:v1:'),
  message:{error:{code:'RATE_LIMIT_EXCEEDED',message:'Too many preview requests.'}},
});

// A shared-origin built-in site must never gain the panel's browser origin.
// Do not combine allow-scripts with allow-same-origin on these documents.
function serve(res:any,value:any,builtInBase?:string,preview=false){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',builtInBase
    ? "sandbox allow-scripts; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; worker-src 'none'"
    : "object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  if(builtInBase)res.setHeader('Access-Control-Allow-Origin','*');
  if(preview)res.setHeader('Cache-Control','no-store');
  if(value?.redirect){
    const location=value.redirect.location;
    res.setHeader('Cache-Control','no-store');
    // Local redirect targets stay inside their own site's route prefix.
    res.redirect(value.redirect.status,builtInBase&&location.startsWith('/')?builtInBase+location.replace(/^\/+/, ''):location);
    return;
  }
  res.status(200);
  res.setHeader('Content-Type',value.mimeType);
  res.setHeader('Content-Length',String(value.size));
  res.setHeader('Cache-Control',preview?'no-store':value.cacheControl);
  if(value.etag)res.setHeader('ETag',value.etag);
  value.stream.on('error',()=>res.destroy());
  value.stream.pipe(res);
}

function builtInPrefix(projectId:string,environmentId:string,siteSlug:string):string{
  return '/hosting/v1/'+[projectId,environmentId,siteSlug].map(encodeURIComponent).join('/')+'/';
}

hostingPublicRouter.use('/hosting/v1',(_req,res,next)=>{
  if(!config.hosting.enabled){res.status(404).end();return;}
  next();
});
hostingPublicRouter.get('/hosting/v1/:projectId/:environmentId/:siteSlug',(req,res)=>{
  const prefix=builtInPrefix(req.params.projectId,req.params.environmentId,req.params.siteSlug);
  res.setHeader('Cache-Control','no-store');
  return res.redirect(308,prefix);
});
// Private previews are mounted before the public SPA fallback.
function denyPreview(res:any){return res.status(404).setHeader('Cache-Control','no-store').type('text/plain').send('Not found.');}
hostingPublicRouter.get('/hosting/v1/:projectId/:environmentId/:siteSlug/_deploy/:deploymentId/:ticket/*',hostingPreviewReadLimit,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  try{
    const ticket=req.params.ticket;
    if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))return denyPreview(res);
    const value=await hostingEngine.resolvePreview(req.params.projectId,req.params.environmentId,req.params.siteSlug,req.params.deploymentId,ticket,String((req.params as any)[0]||'index.html'));
    if(!value)return denyPreview(res);
    const prefix=builtInPrefix(req.params.projectId,req.params.environmentId,req.params.siteSlug)+'_deploy/'+encodeURIComponent(req.params.deploymentId)+'/'+ticket+'/';
    serve(res,value,prefix,true);return undefined;
  }catch{return denyPreview(res);}
});
hostingPublicRouter.get('/hosting/v1/:projectId/:environmentId/:siteSlug/*',async(req,res)=>{
  try{
    const requested=String((req.params as any)[0]||'index.html');
    if(requested.split('/')[0].toLowerCase()==='_deploy')return denyPreview(res);
    const value=await hostingEngine.resolvePublic(req.params.projectId,req.params.environmentId,req.params.siteSlug,requested);
    if(!value)return res.status(404).type('text/plain').send('Not found.');
    serve(res,value,builtInPrefix(req.params.projectId,req.params.environmentId,req.params.siteSlug));return undefined;
  }catch{return res.status(404).type('text/plain').send('Not found.');}
});

function platformHost(host:string):boolean{
  return [config.appUrl,config.apiUrl,config.storagePublicUrl].some(url=>url&&new URL(url).hostname.toLowerCase().replace(/\.$/,'')===host);
}

// Caddy overwrites the hosting-only marker on its catch-all virtual host.
// The marker is deny-only: it never grants trust or authentication.
hostingCustomDomainRouter.use(async(req,res,next)=>{
  const hostingOnly=req.headers['x-brisabase-hosting-only']!==undefined;
  const host=String(req.headers.host||'').toLowerCase().replace(/:\d+$/,'').replace(/\.$/,'');
  const deny=()=>res.status(404).setHeader('Cache-Control','no-store').type('text/plain').send('Not found.');
  if(!hostingOnly&&(!config.hosting.customDomainsEnabled||platformHost(host)||['localhost','127.0.0.1','[::1]','brisabase'].includes(host)))return next();
  // No fallback to admin SPA/API for an unknown, pending, disabled or removed
  // custom domain, even after it has obtained a cached TLS certificate.
  if(!config.hosting.enabled||!config.hosting.customDomainsEnabled||platformHost(host)||!['GET','HEAD'].includes(req.method))return deny();
  try{
    const value=await hostingEngine.resolveCustomDomain(host,req.path.replace(/^\/+/, '')||'index.html');
    if(!value)return deny();
    serve(res,value);return undefined;
  }catch{return deny();}
});

function operatorAuthorized(req:any):boolean{
  if(req.headers['x-brisabase-public-edge']!==undefined||req.headers['x-brisabase-hosting-only']!==undefined)return false;
  const expected=config.hosting.caddyAskToken;
  const received:unknown=req.query?.token;
  if(typeof received!=='string'||Buffer.byteLength(expected)<32||Buffer.byteLength(received)<32||Buffer.byteLength(received)>1024)return false;
  const a=crypto.createHash('sha256').update(expected).digest();
  const b=crypto.createHash('sha256').update(received).digest();
  return crypto.timingSafeEqual(a,b);
}
hostingInternalRouter.get('/internal/hosting/domain-authorized',hostingAskLimit,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(!operatorAuthorized(req))return res.status(401).end();
  const domain=req.query?.domain;
  if(typeof domain!=='string'||!domain||domain.length>253)return res.status(404).end();
  try{return res.status(await hostingEngine.domainAuthorized(domain)?200:404).end();}
  catch{return res.status(503).end();}
});

hostingManagementRouter.get('/api/hosting/sites',async(req,res)=>{try{return res.json(await hostingEngine.listSites(context(req)));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites',async(req,res)=>{try{return res.status(201).json(await hostingEngine.createSite(context(req),{name:String(req.body?.name||''),slug:req.body?.slug?String(req.body.slug):undefined}));}catch(e){return fail(res,e);}});
hostingManagementRouter.patch('/api/hosting/sites/:siteId/config',async(req,res)=>{try{return res.json(await hostingEngine.updateConfig(context(req),req.params.siteId,req.body||{}));}catch(e){return fail(res,e);}});
hostingManagementRouter.get('/api/hosting/sites/:siteId/deployments',async(req,res)=>{try{return res.json(await hostingEngine.listDeployments(context(req),req.params.siteId));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/deployments/start',async(req,res)=>{try{return res.status(201).json(await hostingEngine.startDeployment(context(req),req.params.siteId));}catch(e){return fail(res,e);}});
hostingManagementRouter.put('/api/hosting/sites/:siteId/deployments/:deploymentId/files', raw({type:'application/octet-stream',limit:'10mb'}), async(req,res)=>{
  try {
    const content: unknown = req.body;
    const siteId: unknown = req.params.siteId;
    const deploymentId: unknown = req.params.deploymentId;
    if (typeof siteId !== 'string' || !siteId || typeof deploymentId !== 'string' || !deploymentId) {
      return res.status(400).json({error:{code:'INVALID_UPLOAD_SCOPE',message:'Valid site and deployment identifiers are required.'}});
    }
    const filePath = req.query.path;
    const mime = req.headers['x-file-mime'];
    const cacheControl = req.headers['x-cache-control'];
    if (!Buffer.isBuffer(content) || content.length === 0) {
      return res.status(400).json({error:{code:'INVALID_UPLOAD_BODY',message:'A non-empty binary upload is required.'}});
    }
    if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 512) {
      return res.status(400).json({error:{code:'INVALID_UPLOAD_PATH',message:'A single valid file path is required.'}});
    }
    if ((mime !== undefined && typeof mime !== 'string') || (cacheControl !== undefined && typeof cacheControl !== 'string')) {
      return res.status(400).json({error:{code:'INVALID_UPLOAD_HEADERS',message:'Upload headers must be strings.'}});
    }
    return res.status(201).json(await hostingEngine.uploadDeploymentFile(context(req),siteId,deploymentId,filePath,content,typeof mime === 'string' ? mime : undefined,typeof cacheControl === 'string' ? cacheControl : undefined));
  } catch(e) {return fail(res,e);}
});
hostingManagementRouter.post('/api/hosting/sites/:siteId/deployments/:deploymentId/finalize',async(req,res)=>{try{return res.json(await hostingEngine.finalizeDeployment(context(req),req.params.siteId,req.params.deploymentId,req.body?.activate!==false));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/deployments',async(req,res)=>{try{return res.status(201).json(await hostingEngine.deploy(context(req),req.params.siteId,Array.isArray(req.body?.files)?req.body.files:[]));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/deployments/:deploymentId/activate',async(req,res)=>{try{return res.json(await hostingEngine.activate(context(req),req.params.siteId,req.params.deploymentId));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/deployments/:deploymentId/preview',hostingPreviewIssueLimit,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{return res.status(201).json(await hostingEngine.issuePreview(context(req),req.params.siteId,req.params.deploymentId));}
  catch(e){return fail(res,e);}
});
hostingManagementRouter.delete('/api/hosting/sites/:siteId/deployments/:deploymentId',hostingPruneLimit,async(req,res)=>{
  try{
    const ctx=context(req);
    if(!['owner','admin'].includes(ctx.role))return res.status(403).json({error:{code:'HOSTING_FORBIDDEN',message:'Hosting cleanup requires owner or admin role.'}});
    if(req.body?.confirm!=='PRUNE_DEPLOYMENT')return res.status(400).json({error:{code:'HOSTING_CONFIRMATION_REQUIRED',message:'Explicit cleanup confirmation required.'}});
    return res.json(await hostingEngine.pruneDeployment(ctx,req.params.siteId,req.params.deploymentId));
  }catch(e){return fail(res,e);}
});
hostingManagementRouter.get('/api/hosting/sites/:siteId/domains',async(req,res)=>{try{return res.json(await hostingEngine.listDomains(context(req),req.params.siteId));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/domains',async(req,res)=>{try{return res.status(201).json(await hostingEngine.addDomain(context(req),req.params.siteId,String(req.body?.hostname||'')));}catch(e){return fail(res,e);}});
hostingManagementRouter.post('/api/hosting/sites/:siteId/domains/:domainId/verify',rateLimit(routeLimitOptions('hosting-207', 120)), async(req,res)=>{try{return res.json(await hostingEngine.verifyDomain(context(req),req.params.siteId,req.params.domainId));}catch(e){return fail(res,e);}});
hostingManagementRouter.delete('/api/hosting/sites/:siteId/domains/:domainId',async(req,res)=>{try{return await hostingEngine.removeDomain(context(req),req.params.siteId,req.params.domainId)?res.status(204).end():res.status(404).json({error:{code:'HOSTING_NOT_FOUND',message:'Hosting domain was not found.'}});}catch(e){return fail(res,e);}});
hostingManagementRouter.delete('/api/hosting/sites/:siteId',async(req,res)=>{try{return await hostingEngine.disable(context(req),req.params.siteId)?res.status(204).end():res.status(404).json({error:{code:'HOSTING_NOT_FOUND',message:'Hosting site was not found.'}});}catch(e){return fail(res,e);}});
