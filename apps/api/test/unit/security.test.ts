import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Request, Response } from 'express';
import { OidcService } from '../../src/auth/oidc.service';
import {
  SessionService,
  type GoogleProfile,
} from '../../src/auth/session.service';
import { readEnvironment } from '../../src/config/environment';
import { csrfFor, hash, token } from '../../src/http/crypto';
import { DtoPipe, requireVersion } from '../../src/http/validation';
import { MessageCreate, ProfilePatch } from '../../src/core/contracts';
import { CursorService } from '../../src/core/cursor.service';
import { testProvider } from '../oidc-provider';
import { Problem } from '../../src/http/problem';

const env = readEnvironment({
  DATABASE_URL: 'postgresql://unused:unused@localhost/unused',
  NODE_ENV: 'test',
  AUTH_SECRET: 'ab'.repeat(32),
});
let provider: Awaited<ReturnType<typeof testProvider>>;
let service: OidcService;
let profiles: GoogleProfile[] = [];
function response() {
  const cookies: string[] = [];
  return {
    cookies,
    res: {
      append: (_: string, value: string) => cookies.push(value),
    } as unknown as Response,
  };
}
before(async () => {
  provider = await testProvider();
  service = new OidcService(env, async () => provider.configuration, {
    login: async (profile: GoogleProfile) => {
      profiles.push(profile);
    },
  } as unknown as SessionService);
});
after(async () => {
  await provider.close();
});

test('opaque tokens, purpose-bound CSRF and strict positive versions', () => {
  const a = token();
  const b = token();
  assert.equal(a.length, 43);
  assert.notEqual(a, b);
  assert.equal(hash(a).length, 64);
  assert.notEqual(csrfFor(a), csrfFor(b));
  for (const v of [undefined, '', '0', '-1', '1.2', '01', '2147483648'])
    assert.throws(() => requireVersion(v));
  assert.equal(requireVersion('2'), 2);
});
test('strict DTOs reject unknown user/role, nulls and limits; preserve user content', () => {
  const messages = new DtoPipe(MessageCreate);
  for (const b of [
    { content: 'ok', role: 'ASSISTANT' },
    { content: 'ok', userId: 'forged' },
    { content: null },
    { content: ' ' },
    { content: 'x'.repeat(50001) },
  ])
    assert.throws(() => messages.transform(b));
  assert.equal(
    messages.transform({ content: ' **original** ' }).content,
    ' **original** ',
  );
  assert.equal(
    messages.transform({ content: '😀'.repeat(50000) }).content.length,
    100000,
  );
  const profile = new DtoPipe(ProfilePatch);
  for (const b of [
    { timezone: null },
    { email: 'forged@example.test' },
    { status: 'ACTIVE' },
    { avatarUrl: 'http://example.com/x' },
  ])
    assert.throws(() => profile.transform(b));
});
test('cursor authentication binds owner, collection and filter; limits configurable', () => {
  const cursors = new CursorService(env);
  const value = cursors.encode('alice:active', ['position']);
  assert.deepEqual(cursors.decode(value, 'alice:active'), ['position']);
  assert.throws(() => cursors.decode(value, 'bob:active'));
  assert.throws(() => cursors.decode(`${value}x`, 'alice:active'));
  assert.throws(() => cursors.limit({ limit: '101' }));
  assert.equal(cursors.limit({}), 20);
});
test('verified OIDC flow enforces PKCE, state, nonce and signed claims', async () => {
  const start = response();
  const url = await service.start(start.res, 'Asia/Manila', 'en-PH');
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('scope'), 'openid email profile');
  assert.match(start.cookies[0]!, /HttpOnly/);
  assert.match(start.cookies[0]!, /SameSite=Lax/);
  assert.ok(!start.cookies[0]!.includes(parsed.searchParams.get('nonce')!));
  profiles = [];
  const end = response();
  await service.callback(
    {
      headers: { cookie: start.cookies[0]!.split(';')[0] },
      originalUrl: provider.authorize(url),
    } as Request,
    end.res,
  );
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0]?.timezone, 'Asia/Manila');
  assert.equal(profiles[0]?.locale, 'en-PH');
  assert.match(end.cookies[0]!, /1970/);
});
for (const fault of [
  'nonce',
  'pkce',
  'signature',
  'issuer',
  'audience',
  'expiry',
  'email',
  'state',
  'cookie',
]) {
  test(`OIDC rejects ${fault} failure before session creation`, async () => {
    const start = response();
    const url = await service.start(start.res);
    let callback = provider.authorize(
      url,
      fault === 'email' ? { email_verified: false } : {},
      fault,
    );
    if (fault === 'state') callback += '-wrong';
    const cookie =
      fault === 'cookie'
        ? 'aevum_flow=corrupted'
        : start.cookies[0]!.split(';')[0];
    const count = profiles.length;
    await assert.rejects(
      service.callback(
        { headers: { cookie }, originalUrl: callback } as Request,
        response().res,
      ),
    );
    assert.equal(profiles.length, count);
  });
}
test('production configuration requires HTTPS and cryptographic key', () => {
  assert.throws(() =>
    readEnvironment({ DATABASE_URL: env.databaseUrl, NODE_ENV: 'production' }),
  );
  const production = readEnvironment({
    DATABASE_URL: env.databaseUrl,
    NODE_ENV: 'production',
    PUBLIC_API_URL: 'https://api.example.test',
    WEB_ORIGIN: 'https://example.test',
    WEB_ORIGINS: 'https://example.test',
    GOOGLE_CLIENT_ID: 'synthetic-client',
    GOOGLE_CLIENT_SECRET: 'synthetic-secret',
    AUTH_SECRET: 'ab'.repeat(32),
  });
  assert.equal(production.sessionIdleSeconds, 604800);
});

test('provider outage returns 503 rather than blaming sign-in validation', async () => {
  const start = response();
  const url = await service.start(start.res);
  await assert.rejects(
    service.callback(
      {
        headers: { cookie: start.cookies[0]!.split(';')[0] },
        originalUrl: provider.authorize(url, {}, 'unavailable'),
      } as Request,
      response().res,
    ),
    (error) => error instanceof Problem && error.getStatus() === 503,
  );
});
