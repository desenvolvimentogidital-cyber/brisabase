import { Request, Response, NextFunction } from 'express';
import { logger } from '../logger';
import { observability } from '../observability';

// Never put preview bearer URLs in metrics, trace names or application logs.
export function safeRequestPath(value:string):string{
  if(value.startsWith('/hosting/v1/')&&value.split('/').some(segment=>segment.toLowerCase()==='_deploy'))return '/hosting/v1/[private-preview]';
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
      observability.run(request.context, () => {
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
