import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorEnvelope } from '@techmap/contracts';
import { getRequestId, type RequestWithId } from '../http/request-id';

const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function stackOf(value: unknown): string | undefined {
  if (typeof value === 'object' && value !== null && 'stack' in value) {
    const stack = (value as { stack?: unknown }).stack;
    if (typeof stack === 'string') return stack;
  }
  return undefined;
}


/**
 * A Postgres error, said in words a person can act on.
 *
 * The database is the last word on what it will accept, and its refusals used to reach
 * the screen as "Internal server error" - which hid a real rule doing its job for hours
 * while a connector retried against it. A refusal the caller can fix is answered with
 * the database's own sentence and a status that says whose problem it is; anything else
 * stays a 500 and is logged.
 */
function postgresError(exception: unknown): { code?: string; message: string; detail?: string } | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const candidate = exception as { code?: unknown; message?: unknown; detail?: unknown; routine?: unknown };
  if (typeof candidate.code !== 'string' || !/^[0-9A-Z]{5}$/.test(candidate.code)) return null;
  const detail = typeof candidate.detail === 'string' ? candidate.detail : null;
  return {
    code: candidate.code,
    message: typeof candidate.message === 'string' ? candidate.message : 'The database refused the request',
    ...(detail ? { detail } : {}),
  };
}

/** Which refusals are the caller's to fix, and what to say about each. */
const DATABASE_REFUSALS: Readonly<Record<string, { status: number; code: string; message: string }>> = {
  '23514': { status: 422, code: 'REFUSED_BY_RULE', message: 'The record was refused by a rule the database enforces' },
  '23503': { status: 409, code: 'REFERENCED_RECORD_MISSING', message: 'That refers to something that no longer exists' },
  '23505': { status: 409, code: 'ALREADY_EXISTS', message: 'That record already exists' },
  '23502': { status: 422, code: 'REQUIRED_FIELD_MISSING', message: 'A required field was empty' },
  '22P02': { status: 422, code: 'INVALID_VALUE', message: 'A value was not in the form that field expects' },
};

interface DescribedError {
  message: string;
  code?: string;
  details?: unknown[];
}

/**
 * Emits the error envelope defined in Documentation/06-API_CONTRACT.md:
 * { error: { code, message, details?, requestId } }.
 * Never leaks stack traces, SQL or internal paths; those are logged instead.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<RequestWithId>();
    const requestId = getRequestId(request);

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (this.databaseStatus(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);
    const described = this.describe(exception);
    const code = this.codeFor(status, described);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(`[${requestId}] ${described.message}`, stackOf(exception));
    }

    const body: ApiErrorEnvelope = {
      error: {
        code,
        message: described.message,
        ...(described.details ? { details: described.details } : {}),
        requestId,
      },
    };

    if (response.headersSent) return;
    response.status(status).json(body);
  }

  private describeDatabase(exception: unknown): DescribedError | null {
    const error = postgresError(exception);
    if (!error) return null;
    const known = error.code ? DATABASE_REFUSALS[error.code] : undefined;
    if (!known) return null;
    // The database's own words are the useful part, so they are kept and the rule is
    // named beside them. A detail line names the row or column that broke the rule.
    return {
      message: `${known.message}: ${error.message}${error.detail ? ` (${error.detail})` : ''}`,
      code: known.code,
    };
  }

  private databaseStatus(exception: unknown): number | null {
    const error = postgresError(exception);
    const known = error?.code ? DATABASE_REFUSALS[error.code] : undefined;
    return known?.status ?? null;
  }

  private codeFor(status: number, described: DescribedError): string {
    if (described.code) return described.code;
    if (status === HttpStatus.BAD_REQUEST && described.details) return 'VALIDATION_ERROR';
    return CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED');
  }

  private describe(exception: unknown): DescribedError {
    const database = this.describeDatabase(exception);
    if (database) return database;

    if (!(exception instanceof HttpException)) {
      return { message: 'Internal server error' };
    }

    const payload = exception.getResponse();

    if (typeof payload === 'string') {
      return { message: payload };
    }

    if (payload && typeof payload === 'object') {
      const explicitCode = (payload as { code?: unknown }).code;
      const code = typeof explicitCode === 'string' && explicitCode.length > 0 ? explicitCode : undefined;
      const raw = (payload as { message?: unknown }).message;
      if (Array.isArray(raw)) {
        const messages = raw.filter((item): item is string => typeof item === 'string');
        return { message: 'Request validation failed', ...(code ? { code } : {}), details: messages };
      }
      if (typeof raw === 'string' && raw.length > 0) {
        return { message: raw, ...(code ? { code } : {}) };
      }
    }

    return { message: exception.message };
  }
}
