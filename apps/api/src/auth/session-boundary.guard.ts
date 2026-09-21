import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PUBLIC_ROUTE } from './public.decorator';

@Injectable()
export class SessionBoundaryGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    // Phase 0 has no session verifier. Never accept a supplied userId, cookie,
    // Authorization header, or request.user as evidence of authentication.
    throw new UnauthorizedException(
      'Authentication is not available in Phase 0.',
    );
  }
}
