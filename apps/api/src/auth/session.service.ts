import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { csrfFor, hash, token } from '../http/crypto';
import { Problem, unauthorized } from '../http/problem';
import type { AuthContext } from './auth-context';
import { clearCookie, readCookie, writeCookie } from './cookies';

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  timezone?: string;
  locale?: string;
}
export function validTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
export function validLocale(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UnitOfWork) private readonly uow: UnitOfWork,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}

  async authenticate(
    request: Request,
    response: Response,
  ): Promise<AuthContext> {
    const raw = readCookie(request, this.env, 'session');
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) throw unauthorized();
    const now = new Date();
    const tokenHash = hash(raw);
    const session = await this.prisma.session.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
        user: { status: 'ACTIVE' },
      },
    });
    if (!session) {
      clearCookie(response, this.env, 'session');
      throw unauthorized();
    }
    const expiresAt = new Date(
      Math.min(
        now.getTime() + this.env.sessionIdleSeconds * 1000,
        session.absoluteExpiresAt.getTime(),
      ),
    );
    const touched = await this.prisma.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: { gt: now },
        user: { status: 'ACTIVE' },
      },
      data: { lastSeenAt: now, expiresAt },
    });
    if (touched.count !== 1) {
      clearCookie(response, this.env, 'session');
      throw unauthorized();
    }
    writeCookie(response, this.env, 'session', raw, expiresAt);
    return {
      userId: session.userId,
      sessionId: session.id,
      tokenHash,
      csrfToken: csrfFor(raw),
    };
  }

  async login(
    profile: GoogleProfile,
    request: Request,
    response: Response,
  ): Promise<void> {
    const raw = token();
    const previous = readCookie(request, this.env, 'session');
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.env.sessionIdleSeconds * 1000,
    );
    let observedExisting = false;
    await this.uow.retry(async (tx) => {
      const identity = await tx.authIdentity.findUnique({
        where: {
          provider_providerAccountId: {
            provider: 'GOOGLE',
            providerAccountId: profile.sub,
          },
        },
        include: { user: true },
      });
      let userId: string;
      if (!identity && observedExisting)
        throw new Problem(
          401,
          'OAUTH_FLOW_STALE',
          'This account changed during sign-in. Please sign in again.',
        );
      if (identity) {
        observedExisting = true;
        await this.uow.lockUser(tx, identity.userId);
        const user = await tx.user.findUnique({
          where: { id: identity.userId },
        });
        const currentIdentity = await tx.authIdentity.findUnique({
          where: { id: identity.id },
        });
        if (!user || !currentIdentity)
          throw new Problem(
            401,
            'OAUTH_FLOW_STALE',
            'This account changed during sign-in. Please sign in again.',
          );
        if (user.status !== 'ACTIVE')
          throw new Problem(
            403,
            'ACCOUNT_DISABLED',
            'This account is disabled.',
          );
        userId = user.id;
        if (user.email !== profile.email)
          await tx.user.update({
            where: { id: userId },
            data: { email: profile.email, version: { increment: 1 } },
          });
        await tx.authIdentity.update({
          where: { id: identity.id },
          data: { email: profile.email },
        });
      } else {
        const user = await tx.user.create({
          data: {
            email: profile.email,
            displayName: profile.name
              ? [...profile.name].slice(0, 100).join('')
              : null,
            avatarUrl:
              profile.picture?.startsWith('https://') &&
              profile.picture.length <= 2048
                ? profile.picture
                : null,
            timezone:
              profile.timezone && validTimezone(profile.timezone)
                ? profile.timezone
                : 'UTC',
            locale:
              profile.locale && validLocale(profile.locale)
                ? Intl.getCanonicalLocales(profile.locale)[0]
                : 'en-US',
            identity: {
              create: {
                provider: 'GOOGLE',
                providerAccountId: profile.sub,
                email: profile.email,
              },
            },
          },
        });
        userId = user.id;
      }
      if (previous)
        await tx.session.updateMany({
          where: { tokenHash: hash(previous), revokedAt: null },
          data: { revokedAt: now },
        });
      await tx.session.create({
        data: {
          userId,
          tokenHash: hash(raw),
          expiresAt,
          absoluteExpiresAt: new Date(
            now.getTime() + this.env.sessionAbsoluteSeconds * 1000,
          ),
        },
      });
    });
    writeCookie(response, this.env, 'session', raw, expiresAt);
  }

  async logout(
    auth: AuthContext,
    all: boolean,
    response: Response,
  ): Promise<void> {
    await this.uow.run(auth, async (tx) => {
      await tx.session.updateMany({
        where: {
          userId: auth.userId,
          ...(all ? {} : { id: auth.sessionId }),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    });
    clearCookie(response, this.env, 'session');
  }
}
