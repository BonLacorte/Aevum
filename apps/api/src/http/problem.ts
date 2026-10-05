import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client';
import type { Environment } from '../config/environment';
import { clearCookie } from '../auth/cookies';

export class Problem extends HttpException {
  constructor(
    status: number,
    code: string,
    detail: string,
    errors?: Record<string, string[]>,
  ) {
    super({ code, detail, ...(errors ? { errors } : {}) }, status);
  }
}
export const notFound = () =>
  new Problem(404, 'NOT_FOUND', 'The requested resource was not found.');
export const unauthorized = () =>
  new Problem(401, 'UNAUTHENTICATED', 'A valid session is required.');
export const unavailable = () =>
  new Problem(
    503,
    'SERVICE_UNAVAILABLE',
    'The service is temporarily unavailable.',
  );
const titles: Record<number, string> = {
  400: 'Bad request',
  401: 'Unauthenticated',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Request too large',
  415: 'Unsupported media type',
  422: 'Validation failed',
  429: 'Too many requests',
  500: 'Internal error',
  503: 'Service unavailable',
};

@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly environment?: Environment) {}
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const request = host
      .switchToHttp()
      .getRequest<Request & { requestId: string }>();
    if (response.headersSent) {
      // Stream handlers own terminal events; never append Problem JSON to NDJSON.
      response.destroy();
      return;
    }
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let detail = 'The request could not be completed.';
    let errors: Record<string, string[]> | undefined;
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (exception instanceof Problem && typeof body === 'object') {
        ({ code, detail, errors } = body as {
          code: string;
          detail: string;
          errors?: Record<string, string[]>;
        });
      } else {
        code =
          status === 400
            ? 'MALFORMED_REQUEST'
            : status === 404
              ? 'NOT_FOUND'
              : 'REQUEST_REJECTED';
        detail = titles[status] ?? 'The request was rejected.';
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      status = ['P2002', 'P2003', 'P2034'].includes(exception.code) ? 409 : 503;
      code = status === 409 ? 'WRITE_CONFLICT' : 'SERVICE_UNAVAILABLE';
      detail =
        status === 409
          ? 'The write conflicts with current state.'
          : 'The database is temporarily unavailable.';
    } else if (exception instanceof Prisma.PrismaClientInitializationError) {
      status = 503;
      code = 'SERVICE_UNAVAILABLE';
      detail = 'The database is temporarily unavailable.';
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      'status' in exception &&
      exception.status === 400
    ) {
      status = 400;
      code = 'MALFORMED_REQUEST';
      detail = 'Malformed request syntax.';
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      'status' in exception &&
      exception.status === 413
    ) {
      status = 413;
      code = 'REQUEST_TOO_LARGE';
      detail = 'The request body exceeds the allowed size.';
    }
    if (status === 401 && this.environment)
      clearCookie(response, this.environment, 'session');
    if (status >= 500)
      Logger.error(
        JSON.stringify({ requestId: request.requestId, code }),
        'Request',
      );
    response
      .status(status)
      .type('application/problem+json')
      .json({
        type: 'about:blank',
        title: titles[status] ?? 'Request failed',
        status,
        detail,
        code,
        requestId: request.requestId,
        ...(errors ? { errors } : {}),
      });
  }
}
