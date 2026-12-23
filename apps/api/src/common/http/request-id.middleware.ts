import type { NextFunction, Response } from 'express';
import { REQUEST_ID_HEADER, resolveRequestId, type RequestWithId } from './request-id';

/**
 * Resolves the request id once per request, exposes it on the request and echoes
 * it on the response so a client or proxy can correlate logs.
 */
export function requestIdMiddleware(req: RequestWithId, res: Response, next: NextFunction): void {
  const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  req.requestId = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}
