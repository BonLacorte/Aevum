import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { OIDC_CONFIGURATION } from '../../src/auth/oidc.service';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { configureApp } from '../../src/configure-app';
import { PrismaService } from '../../src/database/prisma.service';
import { csrfFor, hash } from '../../src/http/crypto';
import { testProvider } from '../oidc-provider';

let app: INestApplication;
let server: Server;
let db: PrismaService;
let provider: Awaited<ReturnType<typeof testProvider>>;
const users: string[] = [];
const env = readEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  AUTH_SECRET: 'cd'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  PUBLIC_API_URL: 'http://localhost:3001',
});
type Browser = { cookie: string; csrf: string; userId: string; raw: string };
before(async () => {
  assert.match(new URL(env.databaseUrl).pathname, /_test$/);
  provider = await testProvider();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(OIDC_CONFIGURATION)
    .useValue(async () => provider.configuration)
    .compile();
  app = module.createNestApplication();
  configureApp(app, env);
  await app.init();
  server = app.getHttpServer() as Server;
  db = app.get(PrismaService);
  await db.$queryRaw`SELECT 1`;
});
after(async () => {
  if (db && users.length) {
    await db.idempotencyRecord.deleteMany({ where: { userId: { in: users } } });
    await db.job.deleteMany({ where: { userId: { in: users } } });
    await db.message.deleteMany({ where: { userId: { in: users } } });
    await db.conversation.deleteMany({ where: { userId: { in: users } } });
    await db.session.deleteMany({ where: { userId: { in: users } } });
    await db.authIdentity.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await app?.close();
  await provider?.close();
});
function cookies(response: request.Response): string[] {
  const value = response.headers['set-cookie'] as unknown;
  return Array.isArray(value) ? (value as string[]) : [];
}
async function login(
  sub = randomUUID(),
  previous?: Browser,
  extra: Record<string, unknown> = {},
): Promise<Browser> {
  const start = await request(server)
    .get('/api/v1/auth/google?timezone=Asia%2FManila&locale=en-PH')
    .expect(302);
  const flow = cookies(start)
    .find((c) => c.startsWith('aevum_flow='))!
    .split(';')[0]!;
  const response = await request(server)
    .get(
      provider.authorize(start.headers.location!, {
        sub,
        email: `${sub}@example.test`,
        name: 'Seed name',
        ...extra,
      }),
    )
    .set('Cookie', `${flow}${previous ? `; ${previous.cookie}` : ''}`)
    .expect(302);
  assert.equal(response.headers.location, env.webOrigin);
  const cookie = cookies(response)
    .find((c) => c.startsWith('aevum_session='))!
    .split(';')[0]!;
  const raw = cookie.slice(cookie.indexOf('=') + 1);
  const me = await request(server)
    .get('/api/v1/users/me')
    .set('Cookie', cookie)
    .expect(200);
  if (!users.includes(me.body.id as string)) users.push(me.body.id as string);
  const csrf = await request(server)
    .get('/api/v1/auth/csrf')
    .set('Cookie', cookie)
    .expect(200)
    .expect('Cache-Control', 'no-store');
  return {
    cookie,
    raw,
    csrf: csrf.body.csrfToken as string,
    userId: me.body.id as string,
  };
}
function get(path: string, browser: Browser) {
  return request(server).get(`/api/v1${path}`).set('Cookie', browser.cookie);
}
function write(
  method: 'post' | 'patch' | 'delete',
  path: string,
  browser: Browser,
) {
  return request(server)
    [method](`/api/v1${path}`)
    .set('Cookie', browser.cookie)
    .set('Origin', env.webOrigin)
    .set('X-CSRF-Token', browser.csrf);
}
async function conversation(browser: Browser, title?: string) {
  return (
    await write('post', '/conversations', browser)
      .set('Idempotency-Key', randomUUID())
      .send(title ? { title } : {})
      .expect(201)
  ).body as {
    id: string;
    version: number;
    lastActivityAt: string;
    updatedAt: string;
  };
}

test('Google subject resolves stable identity, preserves edits, refreshes email and rotates current browser session', async () => {
  const sub = randomUUID();
  const a = await login(sub);
  const profile = await get('/users/me', a).expect(200);
  assert.equal(profile.body.timezone, 'Asia/Manila');
  assert.equal(profile.body.locale, 'en-PH');
  assert.equal(profile.body.displayName, 'Seed name');
  assert.match(a.userId, /^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  await write('patch', '/users/me', a)
    .set('X-Resource-Version', '1')
    .send({ displayName: 'My edit', timezone: 'Europe/Paris', locale: 'fr-FR' })
    .expect(200);
  const b = await login(sub, a, {
    email: 'changed@example.test',
    name: 'Provider overwrite',
  });
  assert.equal(a.userId, b.userId);
  await get('/users/me', a).expect(401);
  const updated = await get('/users/me', b).expect(200);
  assert.equal(updated.body.displayName, 'My edit');
  assert.equal(updated.body.timezone, 'Europe/Paris');
  assert.equal(updated.body.email, 'changed@example.test');
  assert.equal(updated.body.version, 3);
  const stored = await db.session.findUniqueOrThrow({
    where: { tokenHash: hash(b.raw) },
  });
  assert.ok(!JSON.stringify(stored).includes(b.raw));
  assert.equal(stored.tokenHash.length, 64);
  assert.equal(b.csrf, csrfFor(b.raw));
  assert.equal(await db.authIdentity.count({ where: { userId: a.userId } }), 1);
  const sameEmail = await login(randomUUID(), undefined, {
    email: 'changed@example.test',
  });
  assert.notEqual(sameEmail.userId, b.userId);
});
test('multiple sessions, current logout, logout-all, sliding/absolute expiry and disabled account', async () => {
  const sub = randomUUID();
  const a = await login(sub);
  const b = await login(sub);
  await write('post', '/auth/logout', a).expect(204);
  await get('/users/me', a).expect(401);
  await get('/users/me', b).expect(200);
  const c = await login(sub);
  await write('post', '/auth/logout-all', b).expect(204);
  await get('/users/me', b).expect(401);
  await get('/users/me', c).expect(401);
  const d = await login(sub);
  await db.session.update({
    where: { tokenHash: hash(d.raw) },
    data: {
      expiresAt: new Date(Date.now() + 10000),
      absoluteExpiresAt: new Date(Date.now() + 60000),
    },
  });
  await get('/users/me', d).expect(200);
  const touched = await db.session.findUniqueOrThrow({
    where: { tokenHash: hash(d.raw) },
  });
  assert.ok(touched.expiresAt.getTime() > Date.now() + 30000);
  assert.ok(touched.expiresAt <= touched.absoluteExpiresAt);
  await db.session.update({
    where: { id: touched.id },
    data: { expiresAt: new Date(0) },
  });
  await get('/users/me', d).expect(401);
  const e = await login(sub);
  await db.session.update({
    where: { tokenHash: hash(e.raw) },
    data: { absoluteExpiresAt: new Date(0) },
  });
  await get('/users/me', e).expect(401);
  const f = await login(sub);
  await db.user.update({
    where: { id: f.userId },
    data: { status: 'DISABLED' },
  });
  await get('/users/me', f).expect(401);
  const start = await request(server).get('/api/v1/auth/google').expect(302);
  await request(server)
    .get(provider.authorize(start.headers.location!, { sub }))
    .set('Cookie', cookies(start)[0]!.split(';')[0]!)
    .expect(403);
});
test('CSRF, Origin, strict validation, stale profile versions and Problem Details', async () => {
  const a = await login();
  const b = await login();
  await request(server)
    .patch('/api/v1/users/me')
    .set('Cookie', a.cookie)
    .send({ displayName: 'x' })
    .expect(403);
  await write('patch', '/users/me', a)
    .set('Origin', 'https://hostile.example')
    .send({ displayName: 'x' })
    .expect(403);
  await write('patch', '/users/me', a)
    .set('X-CSRF-Token', b.csrf)
    .send({ displayName: 'x' })
    .expect(403);
  for (const body of [
    { userId: b.userId },
    { email: 'changed@example.test' },
    { timezone: null },
    { timezone: 'Unknown/Nowhere' },
    { locale: 'not_a_locale' },
    { avatarUrl: 'http://example.com/image' },
    {},
  ])
    await write('patch', '/users/me', a)
      .set('X-Resource-Version', '1')
      .send(body)
      .expect(422);
  const invalid = await write('patch', '/users/me', a)
    .send({ displayName: 'valid' })
    .expect(422)
    .expect('Content-Type', /application\/problem\+json/);
  assert.equal(invalid.body.requestId, invalid.headers['x-request-id']);
  assert.equal(invalid.body.code, 'VERSION_REQUIRED');
  assert.ok(!JSON.stringify(invalid.body).includes('stack'));
  await write('patch', '/users/me', a)
    .set('X-Resource-Version', '1')
    .send({ displayName: 'Updated' })
    .expect(200);
  await write('patch', '/users/me', a)
    .set('X-Resource-Version', '1')
    .send({ displayName: 'Stale' })
    .expect(409);
  await write('post', '/conversations', a)
    .set('Content-Type', 'application/json')
    .send('{"title":')
    .expect(400);
  const preflight = await request(server)
    .options('/api/v1/conversations')
    .set('Origin', env.webOrigin)
    .set('Access-Control-Request-Method', 'POST')
    .set(
      'Access-Control-Request-Headers',
      'content-type,x-csrf-token,idempotency-key',
    )
    .expect(204);
  assert.equal(preflight.headers['access-control-allow-credentials'], 'true');
  assert.match(
    preflight.headers['access-control-allow-headers'] as string,
    /Idempotency-Key/,
  );
});
test('owner isolation precedes version conflicts and rejects client ownership/assistant role', async () => {
  const a = await login();
  const b = await login();
  const c = await conversation(a);
  await get(`/conversations/${c.id}`, b).expect(404);
  await get(`/conversations/${c.id}/messages`, b).expect(404);
  await write('patch', `/conversations/${c.id}`, b)
    .set('X-Resource-Version', '999')
    .send({ title: 'steal' })
    .expect(404);
  await write('delete', `/conversations/${c.id}`, b).expect(404);
  await write('post', `/conversations/${c.id}/messages`, b)
    .set('Idempotency-Key', 'hidden')
    .send({ content: 'steal' })
    .expect(404);
  await write('post', '/conversations', a)
    .set('Idempotency-Key', 'spoof')
    .send({ title: 'x', userId: b.userId })
    .expect(422);
  for (const body of [
    { content: 'x', role: 'ASSISTANT' },
    { content: 'x', userId: b.userId },
    { content: 'x', sequence: '1' },
  ])
    await write('post', `/conversations/${c.id}/messages`, a)
      .set('Idempotency-Key', 'role')
      .send(body)
      .expect(422);
  const m = await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'message')
    .send({ content: 'mine' })
    .expect(201);
  await write('delete', `/messages/${m.body.id}`, b).expect(404);
  await write('patch', `/messages/${m.body.id}`, a)
    .send({ content: 'edit' })
    .expect(404);
  const list = await get('/conversations?status=all', b).expect(200);
  assert.deepEqual(list.body.data, []);
  await assert.rejects(
    db.message.create({
      data: {
        userId: b.userId,
        conversationId: c.id,
        content: 'bad owner',
        sequence: 99n,
        role: 'USER',
      },
    }),
  );
});
test('atomic concurrent idempotency, sequence order, activity separate from metadata, archive/restore', async () => {
  const a = await login();
  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      write('post', '/conversations', a)
        .set('Idempotency-Key', 'same')
        .send({ title: 'Atomic' })
        .expect(201),
    ),
  );
  const c = results[0]!.body as {
    id: string;
    version: number;
    updatedAt: string;
  };
  assert.equal(new Set(results.map((r) => r.body.id as string)).size, 1);
  assert.equal(await db.conversation.count({ where: { userId: a.userId } }), 1);
  await write('post', '/conversations', a)
    .set('Idempotency-Key', 'same')
    .send({ title: 'different' })
    .expect(409);
  const messages = await Promise.all(
    Array.from({ length: 4 }, () =>
      write('post', `/conversations/${c.id}/messages`, a)
        .set('Idempotency-Key', 'same-message')
        .send({ content: '**Original**' })
        .expect(201),
    ),
  );
  assert.equal(new Set(messages.map((r) => r.body.id as string)).size, 1);
  await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      write('post', `/conversations/${c.id}/messages`, a)
        .set('Idempotency-Key', `next-${i}`)
        .send({ content: `Message ${i}` })
        .expect(201),
    ),
  );
  const list = await get(`/conversations/${c.id}/messages`, a).expect(200);
  assert.deepEqual(
    list.body.data.map((m: { sequence: string }) => m.sequence),
    ['1', '2', '3', '4', '5'],
  );
  const active = await get(`/conversations/${c.id}`, a).expect(200);
  assert.equal(active.body.version, c.version);
  assert.equal(active.body.updatedAt, c.updatedAt);
  assert.ok(
    Date.parse(active.body.lastActivityAt as string) >= Date.parse(c.updatedAt),
  );
  await write('patch', `/conversations/${c.id}`, a)
    .set('X-Resource-Version', '1')
    .send({ archived: true })
    .expect(200);
  await get(`/conversations/${c.id}/messages`, a).expect(200);
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'archived')
    .send({ content: 'new' })
    .expect(409);
  const retry = await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'same-message')
    .send({ content: '**Original**' })
    .expect(201);
  assert.equal(retry.body.id, messages[0]!.body.id);
  assert.equal((await get('/conversations', a)).body.data.length, 0);
  assert.equal(
    (await get('/conversations?status=archived', a)).body.data.length,
    1,
  );
  await write('patch', `/conversations/${c.id}`, a)
    .set('X-Resource-Version', '2')
    .send({ archived: false, title: null })
    .expect(200);
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'archived')
    .send({ content: 'new' })
    .expect(201);
});
test('stable activity cursors, message sequence cursors, and scoped cursor validation', async () => {
  const a = await login();
  const b = await login();
  const c1 = await conversation(a, 'One');
  const c2 = await conversation(a, 'Two');
  const c3 = await conversation(a, 'Three');
  const tie = new Date('2026-01-01T00:00:00Z');
  await db.conversation.updateMany({
    where: { userId: a.userId },
    data: { lastActivityAt: tie },
  });
  const first = await get('/conversations?limit=2', a).expect(200);
  const second = await get(
    `/conversations?limit=2&cursor=${encodeURIComponent(first.body.page.nextCursor as string)}`,
    a,
  ).expect(200);
  assert.deepEqual(
    [...first.body.data, ...second.body.data].map((c: { id: string }) => c.id),
    [c1.id, c2.id, c3.id].sort().reverse(),
  );
  assert.equal(second.body.page.nextCursor, null);
  await get(
    `/conversations?cursor=${encodeURIComponent(first.body.page.nextCursor as string)}`,
    b,
  ).expect(422);
  await get(
    `/conversations?status=all&cursor=${encodeURIComponent(first.body.page.nextCursor as string)}`,
    a,
  ).expect(422);
  await get('/conversations?limit=101', a).expect(422);
  await get('/conversations?sort=title', a).expect(422);
  for (let i = 0; i < 3; i++)
    await write('post', `/conversations/${c1.id}/messages`, a)
      .set('Idempotency-Key', `${i}`)
      .send({ content: `${i}` })
      .expect(201);
  assert.equal((await get('/conversations', a)).body.data[0].id, c1.id);
  const page = await get(`/conversations/${c1.id}/messages?limit=2`, a).expect(
    200,
  );
  const end = await get(
    `/conversations/${c1.id}/messages?cursor=${encodeURIComponent(page.body.page.nextCursor as string)}`,
    a,
  ).expect(200);
  assert.equal(end.body.data[0].sequence, '3');
  assert.equal(end.body.page.nextCursor, null);
});
test('deletion scrubs idempotency payloads, prevents resurrection, supports expiry and transactional rollback', async () => {
  const a = await login();
  const c = (
    await write('post', '/conversations', a)
      .set('Idempotency-Key', 'create')
      .send({ title: 'private-title' })
      .expect(201)
  ).body as { id: string };
  const message = await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'message')
    .send({ content: 'private-message' })
    .expect(201);
  await write('delete', `/messages/${message.body.id}`, a).expect(204);
  await write('delete', `/messages/${message.body.id}`, a).expect(404);
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'message')
    .send({ content: 'changed' })
    .expect(404);
  let retired = await db.idempotencyRecord.findFirstOrThrow({
    where: { userId: a.userId, state: 'RETIRED' },
  });
  assert.equal(retired.response, null);
  assert.equal(retired.fingerprint, null);
  assert.equal(retired.conversationId, null);
  assert.equal(retired.messageId, null);
  await db.idempotencyRecord.update({
    where: { id: retired.id },
    data: { expiresAt: new Date(0) },
  });
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'message')
    .send({ content: 'after-expiry' })
    .expect(201);
  await write('delete', `/conversations/${c.id}`, a)
    .set('X-Resource-Version', '999')
    .expect(409);
  assert.equal(await db.message.count({ where: { conversationId: c.id } }), 1);
  await write('delete', `/conversations/${c.id}`, a)
    .set('X-Resource-Version', '1')
    .expect(204);
  await write('delete', `/conversations/${c.id}`, a)
    .set('X-Resource-Version', '1')
    .expect(404);
  await write('post', '/conversations', a)
    .set('Idempotency-Key', 'create')
    .send({ title: 'private-title' })
    .expect(404);
  assert.equal(await db.message.count({ where: { conversationId: c.id } }), 0);
  retired = await db.idempotencyRecord.findFirstOrThrow({
    where: { userId: a.userId, operation: 'conversations:create' },
  });
  assert.equal(retired.state, 'RETIRED');
  assert.equal(retired.response, null);
  assert.equal(retired.fingerprint, null);
  const count = await db.conversation.count({ where: { userId: a.userId } });
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.conversation.create({ data: { userId: a.userId } });
      throw new Error('simulate failure');
    }),
  );
  assert.equal(
    await db.conversation.count({ where: { userId: a.userId } }),
    count,
  );
});
test('50,000 Unicode characters accepted without body parser truncation; oversized rejected', async () => {
  const a = await login();
  const c = await conversation(a);
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'unicode')
    .send({ content: '😀'.repeat(50000) })
    .expect(201);
  await write('post', `/conversations/${c.id}/messages`, a)
    .set('Idempotency-Key', 'large')
    .send({ content: 'x'.repeat(50001) })
    .expect(422);
});
