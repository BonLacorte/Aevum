import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { configureApp } from '../../src/configure-app';
import { PrismaService } from '../../src/database/prisma.service';
import { UnitOfWork } from '../../src/database/unit-of-work';
import { CoreService } from '../../src/core/core.service';
import { csrfFor, hash, token } from '../../src/http/crypto';
import { AI_PROVIDER } from '../../src/generation/ai-provider';
import {
  GenerationService,
  generationRuntime,
  type GenerationRuntime,
} from '../../src/generation/generation.service';
import { IdempotencyService } from '../../src/core/idempotency.service';
import type { GenerationEvent } from '../../src/generation/contracts';
import type { AuthContext } from '../../src/auth/auth-context';
import { FakeAIProvider, barrier } from '../fake-ai-provider';
import { Problem } from '../../src/http/problem';
import { EvidenceService } from '../../src/generation/evidence';

const env = readEnvironment({
  ...process.env,
  OPENAI_API_KEY: '',
  NODE_ENV: 'test',
  AUTH_SECRET: 'cd'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  PUBLIC_API_URL: 'http://localhost:3001',
  AI_RETRY_BACKOFF_MS: '1',
  AI_RECONCILE_INTERVAL_MS: '100',
});
let app: INestApplication;
let server: Server;
let db: PrismaService;
let core: CoreService;
let service: GenerationService;
let base: string;
const fake = new FakeAIProvider();
const users: string[] = [];
type Browser = { auth: AuthContext; cookie: string };
before(async () => {
  assert.match(new URL(env.databaseUrl).pathname, /_test$/);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(AI_PROVIDER)
    .useValue(fake)
    .compile();
  app = module.createNestApplication();
  configureApp(app, env);
  await app.listen(0, '127.0.0.1');
  server = app.getHttpServer() as Server;
  base = await app.getUrl();
  db = app.get(PrismaService);
  core = app.get(CoreService);
  service = app.get(GenerationService);
});
beforeEach(() => {
  fake.available = true;
  fake.calls = [];
  fake.scripts = [];
  fake.aborted = 0;
});
after(async () => {
  if (db) {
    const where = { userId: { in: users } };
    await db.idempotencyRecord.deleteMany({ where });
    await db.generationAttempt.deleteMany({ where });
    await db.job.deleteMany({ where });
    await db.message.deleteMany({ where });
    await db.conversation.deleteMany({ where });
    await db.session.deleteMany({ where });
    await db.authIdentity.deleteMany({ where });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await app?.close();
});
async function browser(): Promise<Browser> {
  const user = await db.user.create({
    data: {
      email: `${randomUUID()}@example.test`,
      displayName: 'Fixture person',
    },
  });
  users.push(user.id);
  const raw = token();
  const tokenHash = hash(raw);
  const session = await db.session.create({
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
      sessionId: session.id,
      tokenHash,
      csrfToken: csrfFor(raw),
    },
    cookie: `aevum_session=${raw}`,
  };
}
async function source(
  b: Browser,
  content = 'A non-sensitive fixture question',
) {
  const c = await core.createConversation(b.auth, {}, randomUUID());
  const m = await core.createMessage(b.auth, c.id, { content }, randomUUID());
  return { c, m };
}
function post(
  b: Browser,
  id: string,
  userMessageId: string,
  key = randomUUID(),
) {
  return request(server)
    .post(`/api/v1/conversations/${id}/generations`)
    .set('Cookie', b.cookie)
    .set('Origin', env.webOrigin)
    .set('X-CSRF-Token', b.auth.csrfToken)
    .set('Idempotency-Key', key)
    .send({ userMessageId });
}
function events(text: string): GenerationEvent[] {
  return text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as GenerationEvent);
}
async function run(b: Browser, id: string, userMessageId: string) {
  const admission = await service.admit(
    b.auth,
    id,
    userMessageId,
    randomUUID(),
  );
  const emitted: GenerationEvent[] = [];
  await service.run(
    b.auth,
    admission,
    randomUUID(),
    new AbortController().signal,
    async (event) => {
      emitted.push(event);
    },
  );
  return { emitted, admission };
}

test('NDJSON success persists exactly one Assistant, usage/prompt version; same-key replay never calls provider', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const key = randomUUID();
  const response = await post(b, c.id, m.id, key)
    .expect(200)
    .expect('Content-Type', /application\/x-ndjson/);
  const stream = events(response.text);
  assert.deepEqual(
    stream.map((e) => e.type),
    ['started', 'context', 'text_delta', 'completed'],
  );
  const attempt = await db.generationAttempt.findUniqueOrThrow({
    where: { id: stream[0]!.generationAttemptId },
  });
  assert.equal(attempt.status, 'COMPLETED');
  assert.equal(attempt.totalTokens, 30);
  assert.equal(attempt.promptVersion, 'conversation-v4');
  assert.ok(attempt.assistantMessageId);
  assert.equal(
    await db.job.count({
      where: {
        userId: b.auth.userId,
        type: 'REINDEX_SEARCH_DOCUMENT',
        sourceMessageId: attempt.assistantMessageId,
      },
    }),
    1,
  );
  const history = await core.listMessages(b.auth, c.id, {});
  assert.deepEqual(
    history.data.map((v) => v.role),
    ['USER', 'ASSISTANT'],
  );
  assert.deepEqual(
    history.data.map((v) => v.sequence),
    ['1', '2'],
  );
  const current = await core.getConversation(b.auth, c.id);
  assert.equal(current.version, c.version);
  assert.equal(current.updatedAt, c.updatedAt);
  const replay = events((await post(b, c.id, m.id, key).expect(200)).text);
  assert.equal(replay[0]!.assistantMessageId, attempt.assistantMessageId);
  assert.equal(fake.calls.length, 1);
  await post(b, c.id, m.id).expect(409);
  await core.deleteMessage(b.auth, attempt.assistantMessageId!);
  await post(b, c.id, m.id).expect(409);
  assert.equal(
    (await service.state(b.auth, c.id)).reason,
    'MESSAGE_ALREADY_ANSWERED',
  );
});
test('generation owner isolation, strict DTO/CSRF and missing-key behavior preserve non-AI routes', async () => {
  const a = await browser();
  const b = await browser();
  const { c, m } = await source(a);
  await post(b, c.id, m.id).expect(404);
  await request(server)
    .get(`/api/v1/conversations/${c.id}/generation-state`)
    .set('Cookie', b.cookie)
    .expect(404);
  await request(server)
    .post(`/api/v1/conversations/${c.id}/generations`)
    .set('Cookie', a.cookie)
    .send({ userMessageId: m.id })
    .expect(403);
  await post(a, c.id, m.id).send({ userId: b.auth.userId }).expect(422);
  fake.available = false;
  const unavailable = await post(a, c.id, m.id).expect(503);
  assert.equal(unavailable.body.code, 'AI_PROVIDER_UNAVAILABLE');
  await request(server)
    .get('/api/v1/users/me')
    .set('Cookie', a.cookie)
    .expect(200);
  await request(server)
    .get(`/api/v1/conversations/${c.id}/messages`)
    .set('Cookie', a.cookie)
    .expect(200);
  assert.equal(
    await db.generationAttempt.count({ where: { conversationId: c.id } }),
    0,
  );
});
test('pre-output retries remain in one Attempt; no hidden retry after output; explicit Retry preserves USER', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  fake.scripts = [
    [{ failure: 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE', retryable: true }],
    [{ text: 'Answer' }, { complete: {} }],
  ];
  const first = await run(b, c.id, m.id);
  assert.equal(first.emitted.at(-1)!.type, 'completed');
  assert.equal(fake.calls.length, 2);
  const other = await source(b);
  fake.calls = [];
  fake.scripts = [
    [
      { text: 'Partial' },
      { failure: 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE', retryable: true },
    ],
  ];
  const failed = await run(b, other.c.id, other.m.id);
  assert.equal(failed.emitted.at(-1)!.type, 'failed');
  assert.equal(fake.calls.length, 1);
  assert.equal(
    await db.message.count({
      where: { conversationId: other.c.id, role: 'ASSISTANT' },
    }),
    0,
  );
  const retry = await run(b, other.c.id, other.m.id);
  assert.notEqual(retry.admission.attempt.id, failed.admission.attempt.id);
  assert.equal(
    await db.message.count({
      where: { conversationId: other.c.id, role: 'USER' },
    }),
    1,
  );
});
test('concurrent admissions, SQL partial uniqueness, active-send blocking and persisted per-user limits', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const results = await Promise.allSettled([
    service.admit(b.auth, c.id, m.id, randomUUID()),
    service.admit(b.auth, c.id, m.id, randomUUID()),
  ]);
  assert.equal(results.filter((v) => v.status === 'fulfilled').length, 1);
  await assert.rejects(
    core.createMessage(b.auth, c.id, { content: 'Blocked' }, randomUUID()),
    (error: unknown) => error instanceof Problem && error.getStatus() === 409,
  );
  const data = {
    userId: b.auth.userId,
    conversationId: c.id,
    userMessageId: m.id,
    provider: 'openai',
    model: env.aiModel,
    promptVersion: 'conversation-v1',
    deadlineAt: new Date(Date.now() + 100000),
  };
  await assert.rejects(db.generationAttempt.create({ data }));
  const other = await source(b);
  await post(b, other.c.id, other.m.id).expect(429);
  await db.generationAttempt.updateMany({
    where: { conversationId: c.id },
    data: {
      deadlineAt: new Date(Date.now() - 1),
      startedAt: new Date(Date.now() - 150000),
    },
  });
  assert.equal((await service.state(b.auth, c.id)).activeAttempt, null);
  await run(b, other.c.id, other.m.id);
});
test('older source, archived source and excessive mandatory context are rejected without losing USER content', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const latest = await core.createMessage(
    b.auth,
    c.id,
    { content: 'Newer question' },
    randomUUID(),
  );
  await post(b, c.id, m.id).expect(409);
  const archived = await core.patchConversation(
    b.auth,
    c.id,
    { archived: true },
    '1',
  );
  await post(b, c.id, latest.id).expect(409);
  await core.patchConversation(
    b.auth,
    c.id,
    { archived: false },
    String(archived.version),
  );
  await run(b, c.id, latest.id);
  const long = await source(b, '字'.repeat(20000));
  const failure = await post(b, long.c.id, long.m.id).expect(422);
  assert.equal(failure.body.code, 'AI_CONTEXT_TOO_LARGE');
  assert.equal(await db.message.count({ where: { id: long.m.id } }), 1);
});
test('cancellation and archive/message/conversation deletion fence late provider output', async () => {
  for (const action of [
    'cancel',
    'archive',
    'message',
    'conversation',
  ] as const) {
    const b = await browser();
    const { c, m } = await source(b);
    const gate = barrier();
    const emitted = barrier();
    fake.scripts = [
      [{ text: 'Partial' }, { wait: gate.promise }, { complete: {} }],
    ];
    const admission = await service.admit(b.auth, c.id, m.id, randomUUID());
    const controller = new AbortController();
    const running = service.run(
      b.auth,
      admission,
      randomUUID(),
      controller.signal,
      async (event) => {
        if (event.type === 'text_delta') emitted.release();
      },
    );
    await emitted.promise;
    if (action === 'cancel') controller.abort();
    if (action === 'archive')
      await core.patchConversation(b.auth, c.id, { archived: true }, '1');
    if (action === 'message') await core.deleteMessage(b.auth, m.id);
    if (action === 'conversation')
      await core.deleteConversation(b.auth, c.id, '1');
    gate.release();
    await running;
    assert.equal(
      await db.message.count({
        where: { conversationId: c.id, role: 'ASSISTANT' },
      }),
      0,
    );
    if (action !== 'conversation')
      assert.equal(
        (
          await db.generationAttempt.findUniqueOrThrow({
            where: { id: admission.attempt.id },
          })
        ).status,
        'CANCELLED',
      );
  }
});
test('source deletion preserves Assistant traceability; conversation deletion scrubs receipts and all Attempts', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const key = randomUUID();
  await post(b, c.id, m.id, key).expect(200);
  await core.deleteMessage(b.auth, m.id);
  const attempt = await db.generationAttempt.findFirstOrThrow({
    where: { conversationId: c.id },
  });
  assert.equal(attempt.userMessageId, null);
  assert.ok(attempt.assistantMessageId);
  await post(b, c.id, m.id, key).expect(404);
  await core.deleteConversation(b.auth, c.id, '1');
  assert.equal(
    await db.generationAttempt.count({ where: { conversationId: c.id } }),
    0,
  );
  const receipts = await db.idempotencyRecord.findMany({
    where: { userId: b.auth.userId },
  });
  assert.ok(
    receipts.every(
      (r) =>
        r.state === 'RETIRED' && r.response === null && r.fingerprint === null,
    ),
  );
});
test('confirmed persistence failure and ambiguous commit use distinct terminal events', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const admission = await service.admit(b.auth, c.id, m.id, randomUUID());
  const uow = app.get(UnitOfWork);
  const original = uow.run.bind(uow);
  const failPersist = () => {
    uow.run = async () => {
      throw new Error('fixture failed transaction');
    };
  };
  try {
    const emitted: GenerationEvent[] = [];
    await service.run(
      b.auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        emitted.push(e);
        if (e.type === 'text_delta') failPersist();
      },
    );
    assert.equal(emitted.at(-1)!.type, 'generated_but_not_saved');
    assert.equal(
      await db.message.count({
        where: { conversationId: c.id, role: 'ASSISTANT' },
      }),
      0,
    );
  } finally {
    uow.run = original;
  }
  const next = await service.admit(b.auth, c.id, m.id, randomUUID());
  const retryOriginal = uow.retry.bind(uow);
  const failUnknown = () => {
    uow.run = async () => {
      throw new Error('fixture lost connection');
    };
    uow.retry = async () => {
      throw new Error('fixture cannot confirm');
    };
  };
  try {
    const emitted: GenerationEvent[] = [];
    await service.run(
      b.auth,
      next,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        emitted.push(e);
        if (e.type === 'text_delta') failUnknown();
      },
    );
    assert.equal(emitted.at(-1)!.type, 'save_status_unconfirmed');
  } finally {
    uow.run = original;
    uow.retry = retryOriginal;
  }
});
test('HTTP disconnect aborts provider and leaves no durable partial Assistant', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const gate = barrier();
  fake.scripts = [
    [{ text: 'Partial' }, { wait: gate.promise }, { complete: {} }],
  ];
  const controller = new AbortController();
  const response = await fetch(
    `${base}/api/v1/conversations/${c.id}/generations`,
    {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Cookie: b.cookie,
        Origin: env.webOrigin,
        'X-CSRF-Token': b.auth.csrfToken,
        'Idempotency-Key': randomUUID(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userMessageId: m.id }),
    },
  );
  const reader = response.body!.getReader();
  await reader.read();
  controller.abort();
  await reader.cancel().catch(() => undefined);
  for (let count = 0; count < 40; count++) {
    const attempt = await db.generationAttempt.findFirst({
      where: { conversationId: c.id },
    });
    if (attempt?.status === 'CANCELLED') break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  gate.release();
  assert.equal(
    (
      await db.generationAttempt.findFirstOrThrow({
        where: { conversationId: c.id },
      })
    ).status,
    'CANCELLED',
  );
  assert.equal(
    await db.message.count({
      where: { conversationId: c.id, role: 'ASSISTANT' },
    }),
    0,
  );
});

test('first-text and overall deadlines terminate without saving partial output; retry budget is bounded', async () => {
  for (const overall of [false, true]) {
    const b = await browser();
    const { c, m } = await source(b);
    const timers: (() => void)[] = [];
    const waiting = barrier();
    const never = barrier();
    const runtime: GenerationRuntime = {
      ...generationRuntime,
      timeout(fn) {
        timers.push(fn);
        return () => {};
      },
    };
    const timed = new GenerationService(
      db,
      app.get(UnitOfWork),
      app.get(IdempotencyService),
      env,
      fake,
      runtime,
      app.get(EvidenceService),
    );
    fake.scripts = [
      [...(overall ? [{ text: 'Partial' }] : []), { wait: never.promise }],
    ];
    const admission = await timed.admit(b.auth, c.id, m.id, randomUUID());
    const emitted: GenerationEvent[] = [];
    const running = timed.run(
      b.auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        emitted.push(e);
        if (e.type === (overall ? 'text_delta' : 'context')) waiting.release();
      },
    );
    await waiting.promise;
    // Provider clocks start only after context preparation/fencing.
    while (timers.length < 4)
      await new Promise((resolve) => setTimeout(resolve, 1));
    timers[overall ? 3 : 2]!();
    await running;
    never.release();
    assert.equal(
      emitted.at(-1)!.code,
      overall ? 'AI_GENERATION_TIMEOUT' : 'AI_FIRST_TEXT_TIMEOUT',
    );
    assert.equal(
      await db.message.count({
        where: { conversationId: c.id, role: 'ASSISTANT' },
      }),
      0,
    );
  }
  const b = await browser();
  const { c, m } = await source(b);
  fake.calls = [];
  fake.scripts = Array.from({ length: 3 }, () => [
    { failure: 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE', retryable: true },
  ]);
  assert.equal((await run(b, c.id, m.id)).emitted.at(-1)!.type, 'failed');
  assert.equal(fake.calls.length, 3);
  assert.equal(
    await db.generationAttempt.count({ where: { conversationId: c.id } }),
    1,
  );
});

test('lost commit acknowledgement reconciles exactly one Assistant; revoked sessions cannot finalize', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const admission = await service.admit(b.auth, c.id, m.id, randomUUID());
  const uow = app.get(UnitOfWork);
  const original = uow.run.bind(uow);
  let lost = false;
  uow.run = async (auth, work, options) => {
    const value = await original(auth, work, options);
    if (!lost && options?.maxAttempts === 1 && fake.calls.length > 0) {
      lost = true;
      throw new Error('fixture lost commit acknowledgement');
    }
    return value;
  };
  try {
    const emitted: GenerationEvent[] = [];
    await service.run(
      b.auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        emitted.push(e);
      },
    );
    assert.equal(emitted.at(-1)!.type, 'completed');
    assert.equal(lost, true);
    assert.equal(
      await db.message.count({
        where: { conversationId: c.id, role: 'ASSISTANT' },
      }),
      1,
    );
  } finally {
    uow.run = original;
  }
  const other = await source(b);
  const pending = await service.admit(
    b.auth,
    other.c.id,
    other.m.id,
    randomUUID(),
  );
  await db.session.update({
    where: { id: b.auth.sessionId },
    data: { revokedAt: new Date() },
  });
  const emitted: GenerationEvent[] = [];
  await service.run(
    b.auth,
    pending,
    randomUUID(),
    new AbortController().signal,
    async (e) => {
      emitted.push(e);
    },
  );
  assert.equal(emitted.at(-1)!.type, 'cancelled');
  assert.equal(
    await db.message.count({
      where: { conversationId: other.c.id, role: 'ASSISTANT' },
    }),
    0,
  );
});

test('persisted minute/hour limits include failed attempts and reset only through the approved retention/deletion behavior', async () => {
  for (const window of ['minute', 'hour'] as const) {
    const b = await browser();
    const { c, m } = await source(b);
    const startedAt = new Date(
      Date.now() - (window === 'minute' ? 10000 : 120000),
    );
    await db.generationAttempt.createMany({
      data: Array.from(
        { length: window === 'minute' ? env.aiPerMinute : env.aiPerHour },
        () => ({
          userId: b.auth.userId,
          conversationId: c.id,
          userMessageId: m.id,
          status: 'FAILED' as const,
          provider: 'openai',
          model: env.aiModel,
          promptVersion: 'conversation-v1',
          startedAt,
          deadlineAt: new Date(startedAt.getTime() + 130000),
          completedAt: new Date(),
          failureCode: 'AI_GENERATION_FAILED',
        }),
      ),
    });
    await post(b, c.id, m.id).expect(429);
    await core.deleteConversation(b.auth, c.id, '1');
    const next = await source(b);
    await post(b, next.c.id, next.m.id).expect(200);
  }
});

test('separate API instances share admission integrity and context is restricted to the owned current conversation', async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(AI_PROVIDER)
    .useValue(fake)
    .compile();
  const second = module.createNestApplication();
  await second.init();
  try {
    const b = await browser();
    await source(b, 'UNRELATED_PRIVATE_CONTEXT');
    const { c, m } = await source(b, 'CURRENT_CONTEXT_ONLY');
    const results = await Promise.allSettled([
      service.admit(b.auth, c.id, m.id, randomUUID()),
      second.get(GenerationService).admit(b.auth, c.id, m.id, randomUUID()),
    ]);
    const successful = results.filter((v) => v.status === 'fulfilled');
    assert.equal(successful.length, 1);
    const admission = successful[0]!.value;
    assert.ok(
      !JSON.stringify(admission.request).includes('UNRELATED_PRIVATE_CONTEXT'),
    );
    assert.equal(
      admission.request!.messages.filter(
        (v) => v.content === 'CURRENT_CONTEXT_ONLY',
      ).length,
      1,
    );
    await service.run(
      b.auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async () => {},
    );
  } finally {
    await second.close();
  }
});

test('OpenAPI advertises NDJSON, idempotency, owner session and CSRF contracts', async () => {
  const doc = (await request(server).get('/api/v1/openapi.json').expect(200))
    .body;
  const post =
    doc.paths['/api/v1/conversations/{conversationId}/generations'].post;
  assert.ok(post.responses['200'].content['application/x-ndjson']);
  assert.ok(
    post.parameters.some(
      (p: { name: string; required: boolean }) =>
        p.name === 'Idempotency-Key' && p.required,
    ),
  );
  assert.deepEqual(post.security, [{ session: [], csrf: [] }]);
  assert.ok(post.responses['429'].content['application/problem+json']);
  assert.deepEqual(
    doc.paths['/api/v1/conversations/{conversationId}/generation-state'].get
      .security,
    [{ session: [] }],
  );
});

test('startup recovery winning during final persistence rolls back the late Assistant', async () => {
  const b = await browser();
  const { c, m } = await source(b);
  const admission = await service.admit(b.auth, c.id, m.id, randomUUID());
  const uow = app.get(UnitOfWork);
  const original = uow.run.bind(uow);
  let raced = false;
  uow.run = (auth, work, options) =>
    original(
      auth,
      async (tx) => {
        if (options?.maxAttempts !== 1 || raced) return work(tx);
        const create = tx.message.create.bind(tx.message);
        tx.message.create = (async (...args: Parameters<typeof create>) => {
          const result = await create(...args);
          raced = true;
          // Simulate the set-based startup recovery that does not take the owner lock.
          await db.generationAttempt.updateMany({
            where: { id: admission.attempt.id, status: 'GENERATING' },
            data: {
              status: 'FAILED',
              failureCode: 'AI_GENERATION_INTERRUPTED',
              completedAt: new Date(),
            },
          });
          return result;
        }) as unknown as typeof tx.message.create;
        return work(tx);
      },
      options,
    );
  try {
    const emitted: GenerationEvent[] = [];
    await service.run(
      b.auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        emitted.push(e);
      },
    );
    assert.equal(raced, true);
    assert.equal(emitted.at(-1)!.code, 'AI_GENERATION_INTERRUPTED');
    assert.equal(
      await db.message.count({
        where: { conversationId: c.id, role: 'ASSISTANT' },
      }),
      0,
    );
    assert.equal(
      (await db.conversation.findUniqueOrThrow({ where: { id: c.id } }))
        .nextMessageSequence,
      2n,
    );
  } finally {
    uow.run = original;
  }
});

test('Sources endpoint is owner-safe, no-store, lazy, legacy-compatible and sanitizes persistence failures', async () => {
  const b = await browser(),
    other = await browser();
  const { c, m } = await source(b);
  const response = await post(b, c.id, m.id).expect(200);
  const id = events(response.text).at(-1)!.assistantMessageId!;
  const path = `/api/v1/messages/${id}/sources`;
  await request(server).get(path).expect(401);
  await request(server).get(path).set('Cookie', other.cookie).expect(404);
  await request(server)
    .get('/api/v1/messages/not-a-uuid/sources')
    .set('Cookie', b.cookie)
    .expect(422);
  await request(server)
    .get(`/api/v1/messages/${m.id}/sources`)
    .set('Cookie', b.cookie)
    .expect(404);
  const empty = await request(server)
    .get(path)
    .set('Cookie', b.cookie)
    .expect(200)
    .expect('Cache-Control', 'no-store');
  assert.deepEqual(empty.body, { data: [] });
  const uow = app.get(UnitOfWork),
    original = uow.run.bind(uow);
  uow.run = async () => {
    throw new Error('private persistence detail');
  };
  try {
    const failed = await request(server)
      .get(path)
      .set('Cookie', b.cookie)
      .expect(503);
    assert.ok(!failed.text.includes('private persistence detail'));
  } finally {
    uow.run = original;
  }
});
