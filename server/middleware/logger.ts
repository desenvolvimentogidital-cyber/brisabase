import { Request, Response, NextFunction } from 'express';
import { logger } from '../logger';
import { observability } from '../observability';
import type {AuthenticatedRequest} from './auth';
import type {ApiGatewayRequest} from '../apiEngine/apiGateway';

// Never put preview bearer URLs in metrics, trace names or application logs.
export function safeRequestPath(value:string):string{
  // Redact the entire Hosting namespace, including malformed/encoded variants.
  if(value.toLowerCase().startsWith('/hosting/v1/'))return '/hosting/v1/[hosted-content]';
  return value;
}
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const safePath=safeRequestPath(req.path);
  const request = observability.beginRequest({ method: req.method, path: safePath, requestId: req.headers['x-request-id'] as string | undefined, context: { ip: req.ip, userAgent: req.get('user-agent') } });
  (req as any).observabilityContext = request.context;
  res.setHeader('X-Request-ID', request.context.requestId!);
  const { method, ip } = req;

  observability.run(request.context, () => {
    res.on('finish', () => {
      // Tenant labels come only from completed server-side authorization, never raw headers.
      const admin=(req as AuthenticatedRequest).validatedTelemetryScope;
      const api=(req as ApiGatewayRequest).apiContext;
      const scope=admin??(api?{organizationId:api.organizationId,projectId:api.projectId,environmentId:api.environmentId,userId:api.userId}:{});
      observability.run({...request.context,...scope}, () => {
        observability.endRequest(request.span, res.statusCode);
        const duration = request.span.durationMs || 0;
        const status = res.statusCode;

    // Filter sensitive query/body properties before logging
    const safeBody = { ...req.body };
    if (safeBody.password) safeBody.password = '[REDACTED]';
    if (safeBody.secretKey) safeBody.secretKey = '[REDACTED]';
    if (safeBody.secret) safeBody.secret = '[REDACTED]';

        logger.info(`HTTP ${method} ${safePath} ${status} ${duration}ms`, {
          ip,
          userAgent: req.get('user-agent'),
          status,
          duration,
        });
      });
    });
    next();
  });
}
