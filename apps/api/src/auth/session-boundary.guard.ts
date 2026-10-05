import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PUBLIC_ROUTE } from './public.decorator';
import { SessionService } from './session.service';
import { ENVIRONMENT, type Environment } from '../config/environment';
import type { AuthenticatedRequest } from './auth-context';
import type { Response } from 'express';
import { equalToken } from '../http/crypto';
import { Problem } from '../http/problem';
import { EXPORT_FORM, exportCsrf } from '../privacy/form-csrf';

@Injectable()
export class SessionBoundaryGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    request.auth = await this.sessions.authenticate(request, response);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.origin;
      const csrf = this.reflector.get<boolean>(
        EXPORT_FORM,
        context.getHandler(),
      )
        ? exportCsrf(request)
        : request.headers['x-csrf-token'];
      if (
        !origin ||
        !this.env.webOrigins.includes(origin) ||
        typeof csrf !== 'string' ||
        !equalToken(csrf, request.auth.csrfToken)
      )
        throw new Problem(
          403,
          'CSRF_INVALID',
          'A valid Origin and session CSRF token are required.',
        );
    }
    return true;
  }
}
