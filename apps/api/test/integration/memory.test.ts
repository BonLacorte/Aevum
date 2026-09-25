import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, beforeEach, test } from 'node:test';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { MEMORY_ENV, readMemoryEnvironment } from '../../src/memory/config';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
} from '../../src/memory/provider';
import { PrismaService } from '../../src/database/prisma.service';
import { UnitOfWork } from '../../src/database/unit-of-work';
import { CoreService } from '../../src/core/core.service';
import { MemoryService } from '../../src/memory/memory.service';
import { MemoryWorker } from '../../src/memory/worker';
import { configureApp } from '../../src/configure-app';
import { hash, token, csrfFor } from '../../src/http/crypto';
import type { AuthContext } from '../../src/auth/auth-context';
import {
  FakeMemoryProvider,
  candidate,
  decision,
} from '../fake-memory-provider';
import { MemoryFailure } from '../../src/memory/domain';
import { barrier } from '../fake-ai-provider';
const env = readEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  OPENAI_API_KEY: '',
  AUTH_SECRET: 'cd'.repeat(32),
});
const settings = readMemoryEnvironment({
  NODE_ENV: 'test',
  AEVUM_MEMORY_RETRY_FIRST_MS: '1',
  AEVUM_MEMORY_RETRY_LATER_MS: '1',
});
const fake = new FakeMemoryProvider();
let app: INestApplication,
  db: PrismaService,
  core: CoreService,
  mem: MemoryService,
  worker: MemoryWorker;
const users: string[] = [];
type Browser = { auth: AuthContext; cookie: string };
before(async () => {
  assert.match(new URL(env.databaseUrl).pathname, /_test$/);
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(MEMORY_ENV)
    .useValue(settings)
    .overrideProvider(MEMORY_EXTRACTION_PROVIDER)
    .useValue(fake)
    .overrideProvider(MEMORY_RECONCILIATION_PROVIDER)
    .useValue(fake)
    .compile();
  app = mod.createNestApplication();
  configureApp(app, env);
  await app.init();
  db = app.get(PrismaService);
  core = app.get(CoreService);
  mem = app.get(MemoryService);
  worker = app.get(MemoryWorker);
});
beforeEach(() => {
  fake.calls = [];
  fake.extraction = async () => ({ candidates: [] });
  fake.reconciliation = async (r) => ({
    decisions: (r.input as { candidates: unknown[] }).candidates.map((_, i) =>
      decision(i),
    ),
  });
});
after(async () => {
  if (db)
    for (const userId of users) {
      const auth = await db.session.findFirst({ where: { userId } });
      if (auth) {
        const ctx = {
          userId,
          sessionId: auth.id,
          tokenHash: auth.tokenHash,
          csrfToken: '',
        };
        for (const m of await db.memory.findMany({ where: { userId } })) {
          const live = await db.memory.findUnique({ where: { id: m.id } });
          if (live) await mem.remove(ctx, m.id, String(live.version));
        }
      }
      await db.idempotencyRecord.deleteMany({ where: { userId } });
      await db.job.deleteMany({ where: { userId } });
      await db.generationAttempt.deleteMany({ where: { userId } });
      await db.message.deleteMany({ where: { userId } });
      await db.conversation.deleteMany({ where: { userId } });
      await db.session.deleteMany({ where: { userId } });
      await db.user.delete({ where: { id: userId } });
    }
  await app?.close();
});
async function browser(): Promise<Browser> {
  const user = await db.user.create({
    data: { email: `${randomUUID()}@example.test` },
  });
  users.push(user.id);
  const raw = token(),
    tokenHash = hash(raw);
  const s = await db.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 86400000),
      absoluteExpiresAt: new Date(Date.now() + 86400000),
    },
  });
  return {
    auth: {
      userId: user.id,
      sessionId: s.id,
      tokenHash,
      csrfToken: csrfFor(raw),
    },
    cookie: `aevum_session=${raw}`,
  };
}
async function source(b: Browser, content = 'I prefer tea') {
  const c = await core.createConversation(b.auth, {}, randomUUID());
  const m = await core.createMessage(b.auth, c.id, { content }, randomUUID());
  return { c, m };
}
async function extract(b: Browser, content = 'I prefer tea') {
  const s = await source(b, content);
  fake.extraction = async () => ({ candidates: [candidate(content)] });
  const j = await worker.claim(b.auth.userId);
  assert.ok(j);
  await worker.process(j);
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: j.id } })).status,
    'COMPLETED',
  );
  return s;
}
const add = (b: Browser) =>
  mem.create(
    b.auth,
    { type: 'FACT', content: 'A manual fixture' },
    randomUUID(),
  );
test('intra-batch duplicate decisions share one canonical Memory and provenance', async () => {
  const b = await browser(),
    s = await source(b);
  fake.extraction = async () => ({
    candidates: [candidate(s.m.content), candidate(s.m.content)],
  });
  fake.reconciliation = async () => ({
    decisions: [
      decision(),
      { ...decision(1, 'DUPLICATE'), targetCandidateIndex: 0 },
    ],
  });
  const job = await worker.claim(b.auth.userId);
  assert.ok(job);
  await worker.process(job);
  const saved = await db.job.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(saved.status, 'COMPLETED');
  assert.equal((saved.outcomeSummary as { DUPLICATE: number }).DUPLICATE, 1);
  assert.equal(await db.memory.count({ where: { userId: b.auth.userId } }), 1);
  assert.equal(
    await db.memoryProvenance.count({ where: { userId: b.auth.userId } }),
    1,
  );
});
test('interpretation context is bounded; over-budget targets fail before provider without losing the source', async () => {
  const b = await browser(),
    c = await core.createConversation(b.auth, {}, randomUUID());
  for (let i = 0; i < 8; i++)
    await core.createMessage(
      b.auth,
      c.id,
      { content: `Earlier statement ${i}` },
      randomUUID(),
    );
  await db.job.deleteMany({ where: { userId: b.auth.userId } });
  await core.createMessage(
    b.auth,
    c.id,
    { content: 'Current statement' },
    randomUUID(),
  );
  const job = await worker.claim(b.auth.userId);
  assert.ok(job);
  await worker.process(job);
  const input = fake.calls[0]!.request.input as {
    preceding: { content: string }[];
  };
  assert.deepEqual(
    input.preceding.map((m) => m.content),
    Array.from({ length: 6 }, (_, i) => `Earlier statement ${i + 2}`),
  );
  fake.calls = [];
  const s = await source(b, 'A safely persisted source');
  const tooSmall = new MemoryWorker(
    db,
    app.get(UnitOfWork),
    { ...settings, inputTokens: 256 },
    fake,
    fake,
  );
  const next = await tooSmall.claim(b.auth.userId);
  assert.ok(next);
  await tooSmall.process(next);
  assert.equal(fake.calls.length, 0);
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: next.id } })).lastErrorCode,
    'MEMORY_INPUT_TOO_LARGE',
  );
  assert.ok(await db.message.findUnique({ where: { id: s.m.id } }));
});
test('heartbeats renew a live lease and abort releases processing without canonical writes', async () => {
  const b = await browser();
  await source(b);
  const entered = barrier(),
    control = new AbortController();
  fake.extraction = async (_request, signal) => {
    entered.release();
    await new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve(), { once: true }),
    );
    throw new MemoryFailure('MEMORY_ABORTED', true);
  };
  const fast = new MemoryWorker(
    db,
    app.get(UnitOfWork),
    { ...settings, leaseMs: 1000, heartbeatMs: 20 },
    fake,
    fake,
  );
  const job = await fast.claim(b.auth.userId);
  assert.ok(job);
  const running = fast.process(job, control.signal);
  await entered.promise;
  try {
    let renewed = false;
    for (let i = 0; i < 20 && !renewed; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const live = await db.job.findUniqueOrThrow({ where: { id: job.id } });
      renewed = live.lockExpiresAt! > job.lockExpiresAt!;
    }
    assert.ok(renewed);
  } finally {
    control.abort();
    await running;
  }
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: job.id } })).status,
    'PENDING',
  );
  assert.equal(await db.memory.count({ where: { userId: b.auth.userId } }), 0);
});
test('shutdown waits for an in-flight claim and never starts provider work after stopping', async () => {
  const b = await browser();
  await source(b);
  const entered = barrier(),
    release = barrier();
  const lifecycle = new MemoryWorker(
    db,
    app.get(UnitOfWork),
    { ...settings, enabled: true, pollMs: 1 },
    fake,
    fake,
  );
  const claim = lifecycle.claim.bind(lifecycle);
  lifecycle.claim = async () => {
    const job = await claim(b.auth.userId);
    entered.release();
    await release.promise;
    return job;
  };
  lifecycle.onApplicationBootstrap();
  await entered.promise;
  const stopping = lifecycle.beforeApplicationShutdown();
  release.release();
  await stopping;
  assert.equal(fake.calls.length, 0);
  assert.equal(
    (
      await db.job.findFirstOrThrow({
        where: { userId: b.auth.userId, type: 'EXTRACT_MEMORIES' },
      })
    ).status,
    'PENDING',
  );
});
test('manual creation, correction, metadata, history, immutable semantics and retired deletion receipts', async () => {
  const b = await browser(),
    key = randomUUID();
  const first = await mem.create(
    b.auth,
    { type: 'FACT', content: 'A manual fixture' },
    key,
  );
  assert.equal(first.activeVersion.confidence, 1);
  assert.equal(first.activeVersion.aiImportance, 3);
  assert.equal(
    (
      await mem.create(
        b.auth,
        { type: 'FACT', content: 'A manual fixture' },
        key,
      )
    ).id,
    first.id,
  );
  const correctionKey = randomUUID();
  const changed = await mem.correct(
    b.auth,
    first.id,
    { type: 'LEARNING', content: 'Corrected fixture', validFrom: '2025-01-01' },
    correctionKey,
    '1',
  );
  assert.equal(changed.activeVersion.version, 2);
  assert.equal(changed.activeVersion.authorKind, 'USER_CORRECTION');
  assert.equal(
    (
      await mem.correct(
        b.auth,
        first.id,
        {
          type: 'LEARNING',
          content: 'Corrected fixture',
          validFrom: '2025-01-01',
        },
        correctionKey,
        '1',
      )
    ).version,
    changed.version,
  );
  const patched = await mem.patch(
    b.auth,
    first.id,
    { userImportance: 5, archived: true },
    String(changed.version),
  );
  assert.equal(patched.activeVersion.version, 2);
  assert.equal(patched.effectiveImportance, 5);
  await assert.rejects(() =>
    db.memoryVersion.update({
      where: { id: changed.activeVersion.id },
      data: { content: 'illegal' },
    }),
  );
  assert.equal((await mem.versions(b.auth, first.id, {})).data.length, 2);
  const p = await mem.provenance(
    b.auth,
    first.id,
    changed.activeVersion.id,
    {},
  );
  assert.equal(p.data[0]?.originKind, 'USER_CORRECTION');
  assert.equal(p.data[0]?.messageId, null);
  await mem.remove(b.auth, first.id, String(patched.version));
  await assert.rejects(
    () =>
      mem.create(b.auth, { type: 'FACT', content: 'A manual fixture' }, key),
    { status: 404 },
  );
});
test('database rejects missing active versions, missing provenance, foreign ownership and assistant source roles', async () => {
  const b = await browser(),
    other = await browser();
  await assert.rejects(() =>
    db.memory.create({ data: { userId: b.auth.userId } }),
  );
  const m = await add(b);
  const s = await source(other);
  await assert.rejects(() =>
    db.memoryProvenance.create({
      data: {
        userId: b.auth.userId,
        memoryVersionId: m.activeVersion.id,
        originKind: 'USER_MESSAGE',
        messageId: s.m.id,
        sourceMessageRole: 'USER',
      },
    }),
  );
  const own = await source(b);
  const assistant = await db.message.create({
    data: {
      userId: b.auth.userId,
      conversationId: own.c.id,
      role: 'ASSISTANT',
      content: 'Assistant assertion',
      sequence: 2n,
    },
  });
  await assert.rejects(() =>
    db.memoryProvenance.create({
      data: {
        userId: b.auth.userId,
        memoryVersionId: m.activeVersion.id,
        originKind: 'USER_MESSAGE',
        messageId: assistant.id,
        sourceMessageRole: 'USER',
      },
    }),
  );
  await assert.rejects(() =>
    db.memoryProvenance.create({
      data: {
        userId: b.auth.userId,
        memoryVersionId: m.activeVersion.id,
        originKind: 'USER_MESSAGE',
        messageId: own.m.id,
        sourceMessageRole: null,
      },
    }),
  );
});
test('atomic scheduling and zero-candidate completion do not depend on assistant generation', async () => {
  const b = await browser(),
    c = await core.createConversation(b.auth, {}, randomUUID()),
    key = randomUUID();
  const first = await core.createMessage(
    b.auth,
    c.id,
    { content: 'Hello' },
    key,
  );
  await core.createMessage(b.auth, c.id, { content: 'Hello' }, key);
  assert.equal(
    await db.job.count({
      where: { sourceMessageId: first.id, type: 'EXTRACT_MEMORIES' },
    }),
    1,
  );
  const j = await worker.claim(b.auth.userId);
  assert.ok(j);
  await worker.process(j);
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: j.id } })).candidateCount,
    0,
  );
  assert.equal(await db.memory.count({ where: { userId: b.auth.userId } }), 0);
  assert.equal(fake.calls.length, 1);
});
test('supporting sources preserve Memory; removing final active support deletes it', async () => {
  const b = await browser(),
    a = await extract(b);
  const second = await extract(b);
  const list = await mem.list(b.auth, {});
  assert.equal(list.data.length, 1);
  const m = list.data[0]!;
  assert.equal(m.activeVersion.version, 1);
  assert.equal(
    await db.memoryProvenance.count({
      where: { memoryVersionId: m.activeVersion.id },
    }),
    2,
  );
  await core.deleteMessage(b.auth, a.m.id);
  assert.equal((await mem.get(b.auth, m.id)).id, m.id);
  await core.deleteMessage(b.auth, second.m.id);
  await assert.rejects(() => mem.get(b.auth, m.id), { status: 404 });
});
test('source privacy removes unsupported history without renumbering corrected active representation', async () => {
  const b = await browser(),
    s = await extract(b),
    m = (await mem.list(b.auth, {})).data[0]!;
  const corrected = await mem.correct(
    b.auth,
    m.id,
    { type: 'PREFERENCE', content: 'User corrected preference' },
    randomUUID(),
    String(m.version),
  );
  await core.deleteMessage(b.auth, s.m.id);
  assert.deepEqual(
    (await mem.versions(b.auth, m.id, {})).data.map((v) => v.version),
    [2],
  );
  const next = await mem.correct(
    b.auth,
    m.id,
    { type: 'PREFERENCE', content: 'Another explicit correction' },
    randomUUID(),
    String((await mem.get(b.auth, m.id)).version),
  );
  assert.equal(next.activeVersion.version, 3);
  assert.equal(corrected.activeVersion.authorKind, 'USER_CORRECTION');
});
test('life change preserves old versions; historical recurrence creates a new Memory and link cleanup never restores', async () => {
  const b = await browser();
  await extract(b, 'I live in Paris');
  const old = (await mem.list(b.auth, {})).data[0]!;
  fake.reconciliation = async () => ({
    decisions: [decision(0, 'NEW', null, old.id)],
  });
  await extract(b, 'I now live in Berlin');
  const berlin = (await mem.list(b.auth, {})).data[0]!;
  assert.equal((await mem.get(b.auth, old.id)).status, 'SUPERSEDED');
  assert.equal((await mem.get(b.auth, old.id)).activeVersion.version, 1);
  fake.reconciliation = async () => ({ decisions: [decision()] });
  await extract(b, 'I live in Paris');
  assert.equal((await mem.list(b.auth, {})).data.length, 2);
  await mem.remove(b.auth, berlin.id, String(berlin.version));
  const historical = await mem.get(b.auth, old.id);
  assert.equal(historical.status, 'SUPERSEDED');
  assert.equal(historical.supersededByMemoryId, null);
  await assert.rejects(
    () =>
      mem.patch(
        b.auth,
        old.id,
        { archived: false },
        String(historical.version),
      ),
    { status: 409 },
  );
});
test('AI cannot overwrite user authority; archived versions accept support without restoration', async () => {
  const b = await browser();
  await extract(b);
  let m = (await mem.list(b.auth, {})).data[0]!;
  m = await mem.correct(
    b.auth,
    m.id,
    { type: 'PREFERENCE', content: 'I prefer green tea' },
    randomUUID(),
    String(m.version),
  );
  const s = await source(b, 'I prefer black tea');
  fake.extraction = async () => ({ candidates: [candidate(s.m.content)] });
  fake.reconciliation = async () => ({
    decisions: [decision(0, 'UPDATES_EXISTING', m.id)],
  });
  const j = await worker.claim(b.auth.userId);
  assert.ok(j);
  await worker.process(j);
  assert.equal(
    (await mem.get(b.auth, m.id)).activeVersion.content,
    'I prefer green tea',
  );
  await db.job.update({
    where: { id: j.id },
    data: { status: 'FAILED', completedAt: new Date() },
  });
  m = await mem.patch(b.auth, m.id, { archived: true }, String(m.version));
  fake.reconciliation = async () => ({ decisions: [decision()] });
  await extract(b, 'I prefer green tea');
  assert.equal((await mem.get(b.auth, m.id)).status, 'ARCHIVED');
});
test('claim concurrency, expired lease recovery and stale-token fencing', async () => {
  const b = await browser();
  await source(b);
  await source(b);
  const results = await Promise.all([
    worker.claim(b.auth.userId),
    worker.claim(b.auth.userId),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  const j = results.find(Boolean)!;
  await db.job.update({
    where: { id: j.id },
    data: {
      lockedAt: new Date(Date.now() - 20000),
      lockExpiresAt: new Date(Date.now() - 10000),
    },
  });
  await worker.recover();
  await worker.process(j);
  assert.equal(await db.memory.count({ where: { userId: b.auth.userId } }), 0);
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: j.id } })).status,
    'PENDING',
  );
});
test('retry exhaustion and explicit retry grant exactly one lifetime attempt', async () => {
  const b = await browser();
  await source(b);
  fake.extraction = async () => {
    throw new MemoryFailure('TEST_TRANSIENT', true);
  };
  for (let i = 0; i < 3; i++) {
    await db.job.updateMany({
      where: { userId: b.auth.userId },
      data: { availableAt: new Date(0) },
    });
    const j = await worker.claim(b.auth.userId);
    assert.ok(j);
    await worker.process(j);
  }
  const j = await db.job.findFirstOrThrow({
    where: { userId: b.auth.userId, type: 'EXTRACT_MEMORIES' },
  });
  assert.equal(j.status, 'FAILED');
  assert.equal(j.attemptCount, 3);
  const key = randomUUID();
  await mem.retry(b.auth, j.sourceMessageId!, key, String(j.version));
  await mem.retry(b.auth, j.sourceMessageId!, key, String(j.version));
  const retried = await db.job.findUniqueOrThrow({ where: { id: j.id } });
  assert.equal(retried.maxAttempts, 4);
  const claimed = await worker.claim(b.auth.userId);
  assert.ok(claimed);
  await worker.process(claimed);
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: j.id } })).attemptCount,
    4,
  );
  await assert.rejects(
    async () =>
      mem.retry(
        b.auth,
        j.sourceMessageId!,
        randomUUID(),
        String(
          (await db.job.findUniqueOrThrow({ where: { id: j.id } })).version,
        ),
      ),
    { status: 429 },
  );
});
test('source deletion during provider work fences canonical persistence', async () => {
  const b = await browser(),
    s = await source(b),
    entered = barrier(),
    release = barrier();
  fake.extraction = async () => {
    entered.release();
    await release.promise;
    return { candidates: [candidate(s.m.content)] };
  };
  const j = await worker.claim(b.auth.userId);
  assert.ok(j);
  const run = worker.process(j);
  await entered.promise;
  await core.deleteMessage(b.auth, s.m.id);
  release.release();
  await run;
  assert.equal(await db.memory.count({ where: { userId: b.auth.userId } }), 0);
  assert.equal(await db.job.count({ where: { id: j.id } }), 0);
});
test('API ownership, CSRF, strict fields, versions, status and no version deletion', async () => {
  const b = await browser(),
    other = await browser(),
    m = await add(b);
  const server = app.getHttpServer();
  await request(server)
    .get(`/api/v1/memories/${m.id}`)
    .set('Cookie', other.cookie)
    .expect(404);
  await request(server)
    .patch(`/api/v1/memories/${m.id}`)
    .set('Cookie', b.cookie)
    .send({ archived: true })
    .expect(403);
  const mutate = (method: 'post' | 'patch' | 'delete', path: string) =>
    request(server)
      [method](path)
      .set('Cookie', b.cookie)
      .set('Origin', env.webOrigin)
      .set('X-CSRF-Token', b.auth.csrfToken);
  await mutate('patch', `/api/v1/memories/${m.id}`)
    .send({ archived: true })
    .expect(422);
  await mutate('patch', `/api/v1/memories/${m.id}`)
    .set('X-Resource-Version', '9')
    .send({ archived: true })
    .expect(409);
  await mutate('post', '/api/v1/memories')
    .set('Idempotency-Key', randomUUID())
    .send({ type: 'FACT', content: 'test', userId: other.auth.userId })
    .expect(422);
  await mutate(
    'delete',
    `/api/v1/memories/${m.id}/versions/${m.activeVersion.id}`,
  ).expect(404);
});

test('semantic updates create versions and deleting active support removes even supported older history', async () => {
  const b = await browser(),
    old = await extract(b, 'I enjoy tea'),
    m = (await mem.list(b.auth, {})).data[0]!;
  fake.reconciliation = async () => ({
    decisions: [decision(0, 'UPDATES_EXISTING', m.id)],
  });
  const current = await extract(b, 'I enjoy green tea');
  const updated = await mem.get(b.auth, m.id);
  assert.equal(updated.activeVersion.version, 2);
  assert.equal((await mem.versions(b.auth, m.id, {})).data.length, 2);
  await core.deleteMessage(b.auth, current.m.id);
  await assert.rejects(() => mem.get(b.auth, m.id), { status: 404 });
  assert.ok(await db.message.findUnique({ where: { id: old.m.id } }));
});
test('contradictions produce only sanitized counts and no conflicting canonical state', async () => {
  const b = await browser();
  await extract(b, 'I like tea');
  const m = (await mem.list(b.auth, {})).data[0]!;
  fake.reconciliation = async () => ({
    decisions: [decision(0, 'CONTRADICTS_EXISTING', m.id)],
  });
  const s = await extract(b, 'Perhaps I no longer like tea');
  assert.equal((await mem.list(b.auth, {})).data.length, 1);
  assert.equal(
    (await mem.get(b.auth, m.id)).activeVersion.content,
    'I like tea',
  );
  const job = await db.job.findFirstOrThrow({
    where: { sourceMessageId: s.m.id, type: 'EXTRACT_MEMORIES' },
  });
  assert.deepEqual(job.outcomeSummary, {
    NEW: 0,
    DUPLICATE: 0,
    SUPPORTS_EXISTING: 0,
    UPDATES_EXISTING: 0,
    CONTRADICTS_EXISTING: 1,
  });
});
test('revision changes while reconciling re-read user corrections before commit', async () => {
  const b = await browser();
  await extract(b, 'I like tea');
  const m = (await mem.list(b.auth, {})).data[0]!;
  const s = await source(b, 'I prefer green tea');
  fake.extraction = async () => ({ candidates: [candidate(s.m.content)] });
  const entered = barrier(),
    release = barrier();
  let calls = 0;
  fake.reconciliation = async () => {
    if (++calls === 1) {
      entered.release();
      await release.promise;
      return { decisions: [decision(0, 'UPDATES_EXISTING', m.id)] };
    }
    return { decisions: [decision(0, 'CONTRADICTS_EXISTING', m.id)] };
  };
  const job = await worker.claim(b.auth.userId);
  assert.ok(job);
  const run = worker.process(job);
  await entered.promise;
  await mem.correct(
    b.auth,
    m.id,
    { type: 'PREFERENCE', content: 'I prefer black tea' },
    randomUUID(),
    String(m.version),
  );
  release.release();
  await run;
  assert.equal(calls, 2);
  assert.equal(
    (await mem.get(b.auth, m.id)).activeVersion.content,
    'I prefer black tea',
  );
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: job.id } })).status,
    'COMPLETED',
  );
});
test('supersession database integrity rejects cycles and ownership crossings', async () => {
  const b = await browser(),
    other = await browser(),
    a = await add(b),
    z = await add(b),
    foreign = await add(other);
  await db.memory.update({
    where: { id: a.id },
    data: { status: 'SUPERSEDED', supersededByMemoryId: z.id },
  });
  await assert.rejects(() =>
    db.memory.update({
      where: { id: z.id },
      data: { status: 'SUPERSEDED', supersededByMemoryId: a.id },
    }),
  );
  await assert.rejects(() =>
    db.memory.update({
      where: { id: z.id },
      data: { status: 'SUPERSEDED', supersededByMemoryId: foreign.id },
    }),
  );
});
test('strict processing retry API, nullable pre-Phase-3 status and OpenAPI response contracts', async () => {
  const b = await browser(),
    s = await source(b);
  const job = await db.job.findFirstOrThrow({
    where: { sourceMessageId: s.m.id, type: 'EXTRACT_MEMORIES' },
  });
  await db.job.update({
    where: { id: job.id },
    data: { status: 'FAILED', attemptCount: 3, completedAt: new Date() },
  });
  const server = app.getHttpServer();
  const response = await request(server)
    .post(`/api/v1/messages/${s.m.id}/memory-processing/retry`)
    .set('Cookie', b.cookie)
    .set('Origin', env.webOrigin)
    .set('X-CSRF-Token', b.auth.csrfToken)
    .set('X-Resource-Version', '1')
    .set('Idempotency-Key', randomUUID())
    .send({})
    .expect(200);
  assert.equal(response.body.processing.status, 'PENDING');
  await db.job.delete({ where: { id: job.id } });
  assert.equal((await mem.processing(b.auth, s.m.id)).processing, null);
  const docs = await request(server).get('/api/v1/openapi.json').expect(200);
  assert.ok(docs.body.components.schemas.Memory);
  assert.ok(
    docs.body.paths['/api/v1/memories'].post.responses['201'].content[
      'application/json'
    ],
  );
});
