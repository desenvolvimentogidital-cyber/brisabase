import { Request, Response, NextFunction } from 'express';
import { logger } from '../logger';
import { ValidationError } from '../validators';
import { safeRequestPath } from './logger';

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  const safePath=safeRequestPath(req.path);
  if(safePath==='/hosting/v1/[private-preview]'){
    // Parser, limiter and transport errors must not echo private URLs.
    const status=err?.status===400||err?.statusCode===400?400:503;
    logger.warn('Private preview request failed',{statusCode:status});
    res.status(status).setHeader('Cache-Control','no-store').json({error:{code:'PREVIEW_REQUEST_FAILED',message:'Preview request failed.'}});
    return;
  }
  if (err instanceof ValidationError) {
    logger.warn(`Validation error on ${req.method} ${safePath}: ${err.message}`, { code: err.code, statusCode: err.statusCode });
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  // Body parser rejects malformed JSON (including disallowed scalar roots)
  // before route handlers. Never reflect or log the rejected payload.
  if (err?.type === 'entity.parse.failed' && (err.statusCode === 400 || err.status === 400)) {
    logger.warn(`Malformed request body on ${req.method} ${safePath}`, { code: 'INVALID_REQUEST_BODY', statusCode: 400 });
    res.status(400).json({ error: { code: 'INVALID_REQUEST_BODY', message: 'Malformed request body.' } });
    return;
  }

  const statusCode = err.statusCode || err.status || 500;
  const code = err.code || (statusCode === 404 ? 'NOT_FOUND' : statusCode === 409 ? 'CONFLICT' : 'INTERNAL_SERVER_ERROR');
  if (process.env.NODE_ENV === 'production') logger.error(`Request failed: ${req.method} ${safePath}`, { statusCode, code, errorName: err?.name || 'Error' });
  else logger.error(`Error on ${req.method} ${safePath}: ${err.message}`, err);
  const message = statusCode >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error.' : err.message || 'Ocorreu um erro interno no servidor.';

  res.status(statusCode).json({
    error: {
      code,
      message,
    },
  });
}
