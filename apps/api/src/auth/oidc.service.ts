import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { EncryptJWT, jwtDecrypt } from 'jose';
import * as oidc from 'openid-client';
import { isEmail } from 'class-validator';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { purposeKey } from '../http/crypto';
import { Problem, unavailable } from '../http/problem';
import { clearCookie, readCookie, writeCookie } from './cookies';
import { SessionService, validLocale, validTimezone } from './session.service';

export const OIDC_CONFIGURATION = Symbol('OIDC_CONFIGURATION');
export type OidcConfiguration = () => Promise<oidc.Configuration>;
export function googleConfiguration(env: Environment): OidcConfiguration {
  let pending: Promise<oidc.Configuration> | undefined;
  return () => {
    if (!env.googleClientId || !env.googleClientSecret) throw unavailable();
    pending ??= oidc
      .discovery(
        new URL('https://accounts.google.com'),
        env.googleClientId,
        env.googleClientSecret,
        undefined,
        { execute: [oidc.enableNonRepudiationChecks] },
      )
      .catch(() => {
        pending = undefined;
        throw unavailable();
      });
    return pending;
  };
}

@Injectable()
export class OidcService {
  constructor(
    @Inject(ENVIRONMENT) private readonly env: Environment,
    @Inject(OIDC_CONFIGURATION)
    private readonly configuration: OidcConfiguration,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}
  private callbackUrl(): string {
    return `${this.env.publicApiUrl}/api/v1/auth/google/callback`;
  }
  async start(
    response: Response,
    timezone?: string,
    locale?: string,
  ): Promise<string> {
    if (
      (timezone !== undefined && !validTimezone(timezone)) ||
      (locale !== undefined && !validLocale(locale))
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Invalid timezone or locale.',
      );
    const key = purposeKey(this.env.authSecret, 'oauth-flow');
    const configuration = await this.configuration();
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const flow = await new EncryptJWT({
      verifier,
      state,
      nonce,
      timezone,
      locale,
    })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuer('aevum')
      .setAudience('oauth-flow')
      .setIssuedAt()
      .setExpirationTime(`${this.env.oauthFlowSeconds}s`)
      .encrypt(key);
    writeCookie(
      response,
      this.env,
      'flow',
      flow,
      new Date(Date.now() + this.env.oauthFlowSeconds * 1000),
    );
    return oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.callbackUrl(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    }).href;
  }
  async callback(request: Request, response: Response): Promise<void> {
    const encrypted = readCookie(request, this.env, 'flow');
    clearCookie(response, this.env, 'flow');
    if (!encrypted)
      throw new Problem(
        400,
        'OAUTH_INVALID',
        'The sign-in attempt is missing or expired. Please start again.',
      );
    let claims: oidc.IDToken;
    let timezone: string | undefined;
    let locale: string | undefined;
    const configuration = await this.configuration();
    try {
      const { payload } = await jwtDecrypt(
        encrypted,
        purposeKey(this.env.authSecret, 'oauth-flow'),
        {
          issuer: 'aevum',
          audience: 'oauth-flow',
          keyManagementAlgorithms: ['dir'],
          contentEncryptionAlgorithms: ['A256GCM'],
        },
      );
      if (
        typeof payload.verifier !== 'string' ||
        typeof payload.state !== 'string' ||
        typeof payload.nonce !== 'string'
      )
        throw new Error();
      const callback = new URL(this.callbackUrl());
      callback.search = new URL(
        request.originalUrl,
        this.env.publicApiUrl,
      ).search;
      const result = await oidc.authorizationCodeGrant(
        configuration,
        callback,
        {
          pkceCodeVerifier: payload.verifier,
          expectedState: payload.state,
          expectedNonce: payload.nonce,
          idTokenExpected: true,
        },
      );
      const verified = result.claims();
      if (
        !verified ||
        verified.email_verified !== true ||
        typeof verified.email !== 'string' ||
        verified.email.length > 320 ||
        !isEmail(verified.email) ||
        !verified.sub ||
        verified.sub.length > 255
      )
        throw new Error();
      claims = verified;
      timezone =
        typeof payload.timezone === 'string' ? payload.timezone : undefined;
      locale =
        typeof payload.locale === 'string'
          ? payload.locale
          : typeof claims.locale === 'string'
            ? claims.locale
            : undefined;
    } catch (error) {
      if (
        (error instanceof TypeError && error.message === 'fetch failed') ||
        (error instanceof oidc.ClientError &&
          ['OAUTH_TIMEOUT', 'OAUTH_ABORT'].includes(error.code ?? '')) ||
        (error instanceof oidc.ResponseBodyError && error.status >= 500) ||
        (error instanceof Error &&
          error.cause instanceof globalThis.Response &&
          error.cause.status >= 500)
      )
        throw unavailable();
      throw new Problem(
        400,
        'OAUTH_INVALID',
        'Sign-in validation failed. Please start again.',
      );
    }
    await this.sessions.login(
      {
        sub: claims.sub,
        email: claims.email as string,
        name: typeof claims.name === 'string' ? claims.name : undefined,
        picture:
          typeof claims.picture === 'string' ? claims.picture : undefined,
        timezone,
        locale,
      },
      request,
      response,
    );
  }
}
