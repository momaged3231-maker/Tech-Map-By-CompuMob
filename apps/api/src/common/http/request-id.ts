import { randomUUID } from 'node:crypto';
import type { Request } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID_LENGTH = 200;

/** Express request carrying the id resolved for this request. */
export interface RequestWithId extends Request {
  requestId?: string;
}

/** Propagate a client-supplied id when it is usable, otherwise mint one. */
export function resolveRequestId(header: unknown): string {
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed.slice(0, MAX_REQUEST_ID_LENGTH);
  }
  return randomUUID();
}

/** Single source of the request id for controllers, filters and interceptors. */
export function getRequestId(req: RequestWithId): string {
  if (req.requestId) return req.requestId;
  const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  req.requestId = id;
  return id;
}
