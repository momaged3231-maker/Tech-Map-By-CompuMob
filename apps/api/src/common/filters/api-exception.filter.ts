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
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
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

  private codeFor(status: number, described: DescribedError): string {
    if (described.code) return described.code;
    if (status === HttpStatus.BAD_REQUEST && described.details) return 'VALIDATION_ERROR';
    return CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED');
  }

  private describe(exception: unknown): DescribedError {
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
