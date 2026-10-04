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
import { JournalService } from '../../src/journal/service';
import { PrismaService } from '../../src/database/prisma.service';
import { MemoryWorker } from '../../src/memory/worker';
import { MemoryService } from '../../src/memory/memory.service';
import { CoreService } from '../../src/core/core.service';
import { UnitOfWork } from '../../src/database/unit-of-work';
import { configureApp } from '../../src/configure-app';
import { hash, token, csrfFor } from '../../src/http/crypto';
import type { AuthContext } from '../../src/auth/auth-context';
import {
  FakeMemoryProvider,
  candidate,
  decision,
} from '../fake-memory-provider';
import { MemoryFailure } from '../../src/memory/domain';
import { localDate } from '../../src/journal/contracts';
import { Problem } from '../../src/http/problem';
const problem = (code: string) => (e: unknown) =>
  e instanceof Problem && (e.getResponse() as { code: string }).code === code;
const env = readEnvironment({
    ...process.env,
    NODE_ENV: 'test',
    OPENAI_API_KEY: '',
    AUTH_SECRET: 'ab'.repeat(32),
  }),
  settings = readMemoryEnvironment({
    NODE_ENV: 'test',
    AEVUM_MEMORY_RETRY_FIRST_MS: '1',
    AEVUM_MEMORY_RETRY_LATER_MS: '1',
  }),
  fake = new FakeMemoryProvider();
let app: INestApplication,
  db: PrismaService,
  service: JournalService,
  worker: MemoryWorker,
  mem: MemoryService,
  core: CoreService;
const owners: AuthContext[] = [];
before(async () => {
  assert.match(new URL(env.databaseUrl).pathname, /_test$/);
  const m = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(MEMORY_ENV)
    .useValue(settings)
    .overrideProvider(MEMORY_EXTRACTION_PROVIDER)
    .useValue(fake)
    .overrideProvider(MEMORY_RECONCILIATION_PROVIDER)
    .useValue(fake)
    .compile();
  app = m.createNestApplication();
  configureApp(app, env);
  await app.init();
  db = app.get(PrismaService);
  service = app.get(JournalService);
  worker = app.get(MemoryWorker);
  mem = app.get(MemoryService);
  core = app.get(CoreService);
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
    for (const a of owners) {
      for (const e of await db.journalEntry.findMany({
        where: { userId: a.userId },
      }))
        await service.remove(a, e.id, String(e.version));
      for (const m of await db.memory.findMany({
        where: { userId: a.userId },
      })) {
        const live = await db.memory.findUnique({ where: { id: m.id } });
        if (live) await mem.remove(a, m.id, String(live.version));
      }
      for (const c of await db.conversation.findMany({
        where: { userId: a.userId },
      }))
        await core.deleteConversation(a, c.id, String(c.version));
      await db.idempotencyRecord.deleteMany({ where: { userId: a.userId } });
      await db.job.deleteMany({ where: { userId: a.userId } });
      await db.session.deleteMany({ where: { userId: a.userId } });
      await db.user.delete({ where: { id: a.userId } });
    }
  await app?.close();
});
async function owner() {
  const u = await db.user.create({
      data: { email: `${randomUUID()}@example.test`, timezone: 'Asia/Manila' },
    }),
    raw = token(),
    s = await db.session.create({
      data: {
        userId: u.id,
        tokenHash: hash(raw),
        expiresAt: new Date(Date.now() + 86400000),
        absoluteExpiresAt: new Date(Date.now() + 86400000),
      },
    });
  const auth = {
    userId: u.id,
    sessionId: s.id,
    tokenHash: s.tokenHash,
    csrfToken: csrfFor(raw),
  };
  owners.push(auth);
  return { auth, cookie: `aevum_session=${raw}` };
}
const create = (a: AuthContext, body = 'I prefer tea') =>
  service.create(a, { body, entryDate: '2026-09-27' }, randomUUID());
async function run(a: AuthContext) {
  const j = await worker.claim(a.userId);
  assert.ok(j);
  await worker.process(j);
  return db.job.findUniqueOrThrow({ where: { id: j.id } });
}
test('Journal canonical saves are atomic, idempotent, versioned, date-only and immutable', async () => {
  const { auth: a } = await owner(),
    key = randomUUID();
  const [e, replay] = await Promise.all([
    service.create(a, { body: '  **tea**\n' }, key),
    service.create(a, { body: '  **tea**\n' }, key),
  ]);
  assert.deepEqual(e, replay);
  assert.equal(e.processing?.status, 'PENDING');
  assert.equal(e.currentVersion.body, '  **tea**\n');
  await assert.rejects(
    service.create(a, { body: 'different' }, key),
    problem('IDEMPOTENCY_CONFLICT'),
  );
  assert.equal(await db.journalEntry.count({ where: { userId: a.userId } }), 1);
  const noop = await service.patch(
    a,
    e.id,
    { title: '  ', body: e.currentVersion.body },
    '1',
  );
  assert.deepEqual(noop, e);
  const tags = await service.patch(
    a,
    e.id,
    { tags: [' Tea ', 'TEA', 'travel'] },
    '1',
  );
  assert.equal(tags.version, 2);
  assert.equal(tags.currentVersion.ordinal, 2);
  assert.deepEqual(tags.currentVersion.tags, ['Tea', 'travel']);
  assert.equal(
    await db.job.count({
      where: { userId: a.userId, type: 'EXTRACT_MEMORIES' },
    }),
    1,
  );
  assert.deepEqual(
    await service.patch(a, e.id, { tags: ['travel', 'Tea'] }, '2'),
    tags,
  );
  const material = await service.patch(a, e.id, { title: 'Changed' }, '2');
  assert.equal(material.version, 3);
  assert.equal(
    (await db.journalEntry.findUniqueOrThrow({ where: { id: e.id } }))
      .materialRevision,
    2,
  );
  const jobs = await db.job.findMany({
    where: { userId: a.userId, type: 'EXTRACT_MEMORIES' },
    orderBy: { createdAt: 'asc' },
  });
  assert.equal(jobs[0]!.lastErrorCode, 'MEMORY_SOURCE_STALE');
  assert.equal(jobs[0]!.attemptCount, 0);
  assert.equal(jobs[1]!.status, 'PENDING');
  await assert.rejects(
    service.patch(a, e.id, { body: 'stale' }, '1'),
    problem('STALE_VERSION'),
  );
  await assert.rejects(service.remove(a, e.id), problem('VERSION_REQUIRED'));
  await assert.rejects(
    db.journalEntryVersion.update({
      where: { id: e.currentVersion.id },
      data: { body: 'overwrite' },
    }),
  );
  await assert.rejects(
    db.journalEntryVersion.delete({ where: { id: e.currentVersion.id } }),
  );
  const versions = await service.versions(a, e.id, {});
  assert.equal(versions.data.length, 3);
  assert.ok(!('body' in versions.data[0]!));
  assert.equal(
    (await service.historical(a, e.id, e.currentVersion.id)).body,
    e.currentVersion.body,
  );
  await service.remove(a, e.id, '3');
  await assert.rejects(service.create(a, { body: '  **tea**\n' }, key));
  assert.equal(
    await db.journalEntryVersion.count({ where: { userId: a.userId } }),
    0,
  );
  assert.equal(await db.job.count({ where: { userId: a.userId } }), 0);
  const receipt = await db.idempotencyRecord.findFirstOrThrow({
    where: { userId: a.userId },
  });
  assert.equal(receipt.state, 'RETIRED');
  assert.equal(receipt.response, null);
  assert.equal(receipt.fingerprint, null);
});
test('Journal tags-only edits preserve in-flight exact-version provenance; material edit removes last support', async () => {
  const { auth: a } = await owner(),
    e = await create(a);
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>((r) => (release = r)),
    started = new Promise<void>((r) => (entered = r));
  fake.extraction = async () => {
    entered();
    await gate;
    return { candidates: [candidate('I prefer tea')] };
  };
  const job = await worker.claim(a.userId);
  assert.ok(job);
  const task = worker.process(job);
  await started;
  const tags = await service.patch(a, e.id, { tags: ['tea'] }, '1');
  release();
  await task;
  const p = await db.memoryProvenance.findFirstOrThrow({
    where: { userId: a.userId },
  });
  assert.equal(p.originKind, 'USER_JOURNAL');
  assert.equal(p.journalEntryVersionId, e.currentVersion.id);
  assert.notEqual(p.journalEntryVersionId, tags.currentVersion.id);
  assert.equal(
    (await service.processing(a, e.id)).processing?.status,
    'COMPLETED',
  );
  const m = await db.memory.findFirstOrThrow({ where: { userId: a.userId } });
  assert.equal(
    await db.searchDocument.count({ where: { userId: a.userId } }),
    0,
  );
  await service.patch(a, e.id, { body: 'I prefer coffee' }, '2');
  assert.equal(await db.memory.count({ where: { id: m.id } }), 0);
  assert.equal(
    await db.memoryProvenance.count({ where: { userId: a.userId } }),
    0,
  );
  assert.equal(
    await db.generationEvidence.count({ where: { userId: a.userId } }),
    0,
  );
  fake.extraction = async () => ({
    candidates: [candidate('I prefer coffee')],
  });
  assert.equal((await run(a)).status, 'COMPLETED');
  assert.notEqual(
    (await db.memory.findFirstOrThrow({ where: { userId: a.userId } })).id,
    m.id,
  );
});
test('Journal edits and deletion fence already-dispatched extraction and reconciliation', async () => {
  for (const phase of ['extract', 'reconcile'] as const)
    for (const action of ['edit', 'delete'] as const) {
      const { auth: a } = await owner(),
        e = await create(a);
      let release!: () => void, entered!: () => void;
      const gate = new Promise<void>((r) => (release = r)),
        started = new Promise<void>((r) => (entered = r));
      fake.extraction = async () => ({
        candidates: [candidate('I prefer tea')],
      });
      fake.reconciliation = async () => ({ decisions: [decision()] });
      if (phase === 'extract')
        fake.extraction = async () => {
          entered();
          await gate;
          return { candidates: [candidate('I prefer tea')] };
        };
      else
        fake.reconciliation = async () => {
          entered();
          await gate;
          return { decisions: [decision()] };
        };
      const j = await worker.claim(a.userId);
      assert.ok(j);
      const task = worker.process(j);
      await started;
      if (action === 'edit')
        await service.patch(a, e.id, { body: 'I prefer coffee' }, '1');
      else await service.remove(a, e.id, '1');
      release();
      await task;
      assert.equal(await db.memory.count({ where: { userId: a.userId } }), 0);
      assert.equal(
        await db.memoryProvenance.count({ where: { userId: a.userId } }),
        0,
      );
      assert.equal(
        await db.searchDocument.count({ where: { userId: a.userId } }),
        0,
      );
    }
});
test('Journal and Message support share privacy cleanup and retain corrected Memory authority', async () => {
  const { auth: a } = await owner(),
    e = await create(a);
  fake.extraction = async () => ({ candidates: [candidate('I prefer tea')] });
  await run(a);
  const m = await db.memory.findFirstOrThrow({ where: { userId: a.userId } });
  const c = await core.createConversation(a, {}, randomUUID());
  await core.createMessage(a, c.id, { content: 'I prefer tea' }, randomUUID());
  await run(a);
  assert.equal(
    await db.memoryProvenance.count({ where: { userId: a.userId } }),
    2,
  );
  await service.patch(a, e.id, { body: 'No preference now' }, '1');
  assert.equal(await db.memory.count({ where: { id: m.id } }), 1);
  assert.equal(
    await db.memoryProvenance.count({
      where: { userId: a.userId, originKind: 'USER_JOURNAL' },
    }),
    0,
  );
  const current = await mem.get(a, m.id);
  await mem.correct(
    a,
    m.id,
    { type: 'PREFERENCE', content: 'My correction' },
    randomUUID(),
    String(current.version),
  );
  await core.deleteConversation(a, c.id, String(c.version));
  assert.equal(
    (await mem.get(a, m.id)).activeVersion.authorKind,
    'USER_CORRECTION',
  );
});
test('Journal Retry is version-bound, preserves attempt counts and rejects old material/source versions', async () => {
  const { auth: a } = await owner(),
    e = await create(a);
  fake.extraction = async () => {
    throw new MemoryFailure('MEMORY_PROVIDER_UNAVAILABLE');
  };
  const failed = await run(a);
  assert.equal(failed.status, 'FAILED');
  const t = await service.patch(a, e.id, { tags: ['x'] }, '1');
  await assert.rejects(
    service.retry(
      a,
      e.id,
      e.currentVersion.id,
      randomUUID(),
      String(failed.version),
    ),
    problem('JOURNAL_SOURCE_CHANGED'),
  );
  const key = randomUUID(),
    r = await service.retry(
      a,
      e.id,
      t.currentVersion.id,
      key,
      String(failed.version),
    );
  assert.deepEqual(
    await service.retry(
      a,
      e.id,
      t.currentVersion.id,
      key,
      String(failed.version),
    ),
    r,
  );
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: failed.id } })).attemptCount,
    1,
  );
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: failed.id } })).maxAttempts,
    2,
  );
  await service.patch(a, e.id, { body: 'new text' }, '2');
  await assert.rejects(
    service.retry(
      a,
      e.id,
      t.currentVersion.id,
      randomUUID(),
      String(r.processing!.version),
    ),
    problem('JOURNAL_SOURCE_CHANGED'),
  );
  assert.equal(
    (await db.job.findUniqueOrThrow({ where: { id: failed.id } }))
      .lastErrorCode,
    'MEMORY_SOURCE_STALE',
  );
});
test('Journal API rejects foreign/unknown input, binds cursors and filters dates/tags without direct retrieval', async () => {
  const a = await owner(),
    b = await owner(),
    e = await create(a.auth),
    base = '/api/v1/journal-entries';
  await request(app.getHttpServer()).get(base).expect(401);
  await request(app.getHttpServer())
    .get(`${base}/${e.id}`)
    .set('Cookie', b.cookie)
    .expect(404);
  await request(app.getHttpServer())
    .patch(`${base}/${e.id}`)
    .set('Cookie', b.cookie)
    .set('Origin', env.webOrigins[0]!)
    .set('X-CSRF-Token', b.auth.csrfToken)
    .set('X-Resource-Version', '1')
    .send({ body: 'hack' })
    .expect(404);
  await request(app.getHttpServer())
    .post(base)
    .set('Cookie', a.cookie)
    .send({ body: 'x' })
    .expect(403);
  for (const body of [
    { body: 'x', userId: b.auth.userId },
    { body: ' ' },
    { body: 'x', entryDate: '2025-02-29' },
    { title: 'missing body' },
    { body: 'x', tags: [42] },
  ])
    await request(app.getHttpServer())
      .post(base)
      .set('Cookie', a.cookie)
      .set('Origin', env.webOrigins[0]!)
      .set('X-CSRF-Token', a.auth.csrfToken)
      .set('Idempotency-Key', randomUUID())
      .send(body)
      .expect(422);
  await service.patch(a.auth, e.id, { tags: ['Tea', 'Travel'] }, '1');
  await create(a.auth);
  const p = await service.list(a.auth, { limit: '1' });
  assert.ok(p.page.nextCursor);
  await assert.rejects(
    service.list(b.auth, { limit: '1', cursor: p.page.nextCursor }),
  );
  assert.equal(
    (
      await service.list(a.auth, {
        tag: ['TEA', 'travel'],
        dateFrom: '2026-09-27',
        dateTo: '2026-09-27',
      })
    ).data.length,
    1,
  );
  assert.equal(
    (await service.list(a.auth, { tag: ['Tea', 'other'] })).data.length,
    0,
  );
  const spec = await request(app.getHttpServer())
    .get('/api/v1/openapi.json')
    .expect(200);
  assert.ok(spec.body.paths[`${base}/{id}/versions/{versionId}`]);
  assert.equal(
    await db.searchDocument.count({ where: { userId: a.auth.userId } }),
    0,
  );
  assert.equal(
    await db.generationEvidence.count({ where: { userId: a.auth.userId } }),
    0,
  );
  const uow = app.get(UnitOfWork);
  await assert.rejects(
    uow.run(a.auth, (tx) =>
      tx.journalEntry.create({ data: { userId: a.auth.userId } }),
    ),
  );
  await assert.rejects(
    db.journalEntryVersion.create({
      data: {
        userId: b.auth.userId,
        journalEntryId: e.id,
        ordinal: 3,
        materialRevision: 1,
        entryDate: new Date('2026-09-27'),
        body: 'x',
        tags: [],
        tagKeys: [],
      },
    }),
  );
});

test('Journal material revisions ground dates and Unicode offsets without title or tag evidence', async () => {
  const { auth: a } = await owner();
  const body = '😀 today I started walking';
  const e = await service.create(
    a,
    {
      body,
      title: 'Interpretation only',
      entryDate: '2024-02-29',
      tags: ['not evidence'],
    },
    randomUUID(),
  );
  fake.extraction = async (r) => {
    assert.equal(r.sourceKind, 'USER_JOURNAL');
    const input = r.input as {
      target: { content: string; entryDate: string };
      tags?: unknown;
      preceding?: unknown;
    };
    assert.equal(input.target.content, body);
    assert.equal(input.target.entryDate, '2024-02-29');
    assert.equal(input.tags, undefined);
    assert.equal(input.preceding, undefined);
    return {
      candidates: [
        {
          ...candidate('Started walking', 'today'),
          sourceStart: 2,
          sourceEnd: 7,
          validFrom: '2024-02-29',
          originalTemporalExpression: 'today',
          resolvedTemporalValue: '2024-02-29',
        },
      ],
    };
  };
  assert.equal((await run(a)).status, 'COMPLETED');
  const p = await db.memoryProvenance.findFirstOrThrow({
    where: { userId: a.userId },
  });
  assert.equal(p.sourceStart, 2);
  assert.equal(p.sourceEnd, 7);
  assert.equal(p.journalEntryVersionId, e.currentVersion.id);
  await assert.rejects(
    db.memoryProvenance.update({
      where: { id: p.id },
      data: {
        sourceExcerpt: 'Interpretation only',
        sourceStart: null,
        sourceEnd: null,
      },
    }),
  );
  const updated = await service.patch(
    a,
    e.id,
    { entryDate: '2024-03-01' },
    '1',
  );
  assert.equal(updated.currentVersion.entryDate, '2024-03-01');
  assert.equal(await db.memory.count({ where: { userId: a.userId } }), 0);
});

test('Journal scheduling rollback preserves source history and Memory support; rapid edits spend only latest work', async () => {
  const { auth: a } = await owner(),
    e = await create(a);
  fake.extraction = async () => ({ candidates: [candidate('I prefer tea')] });
  await run(a);
  const original = worker.enqueueJournal.bind(worker);
  worker.enqueueJournal = async () => {
    throw new Error('synthetic scheduling failure');
  };
  try {
    await assert.rejects(service.patch(a, e.id, { body: 'new body' }, '1'));
  } finally {
    worker.enqueueJournal = original;
  }
  assert.equal((await service.get(a, e.id)).version, 1);
  assert.equal(await db.memory.count({ where: { userId: a.userId } }), 1);
  assert.equal(
    await db.journalEntryVersion.count({ where: { journalEntryId: e.id } }),
    1,
  );
  await service.patch(a, e.id, { body: 'second' }, '1');
  await service.patch(a, e.id, { body: 'third' }, '2');
  await service.patch(a, e.id, { body: 'fourth' }, '3');
  const pending = await db.job.findMany({
    where: {
      sourceJournalEntryId: e.id,
      type: 'EXTRACT_MEMORIES',
      status: 'PENDING',
    },
  });
  assert.equal(pending.length, 1);
  const stale = await db.job.findMany({
    where: { sourceJournalEntryId: e.id, lastErrorCode: 'MEMORY_SOURCE_STALE' },
  });
  assert.equal(stale.length, 2);
  assert.ok(stale.every((j) => j.attemptCount === 0));
  fake.calls = [];
  fake.extraction = async () => ({ candidates: [] });
  await run(a);
  assert.equal(fake.calls.length, 1);
  assert.equal(
    (fake.calls[0]!.request.input as { target: { content: string } }).target
      .content,
    'fourth',
  );
});

test('Journal deletion cleans multiple Memories and preserves current manual authority', async () => {
  const { auth: a } = await owner();
  const e = await create(a, 'I prefer tea. I enjoy walking.');
  fake.extraction = async () => ({
    candidates: [
      candidate('I prefer tea', 'I prefer tea'),
      candidate('I enjoy walking', 'I enjoy walking'),
    ],
  });
  await run(a);
  const memories = await db.memory.findMany({ where: { userId: a.userId } });
  assert.equal(memories.length, 2);
  const corrected = await mem.correct(
    a,
    memories[0]!.id,
    { type: 'PREFERENCE', content: 'My explicit correction' },
    randomUUID(),
    String(memories[0]!.version),
  );
  await service.remove(a, e.id, '1');
  assert.equal(await db.memory.count({ where: { userId: a.userId } }), 1);
  assert.equal(
    (await mem.get(a, corrected.id)).activeVersion.authorKind,
    'USER_CORRECTION',
  );
  assert.equal(
    await db.memoryProvenance.count({
      where: { userId: a.userId, originKind: 'USER_JOURNAL' },
    }),
    0,
  );
});

test('Journal server default uses profile timezone and create replay never recalculates date', async () => {
  const { auth: a } = await owner(),
    key = randomUUID();
  const before = localDate(new Date(), 'Asia/Manila')
    .toISOString()
    .slice(0, 10);
  const e = await service.create(a, { body: 'Default date' }, key);
  const after = localDate(new Date(), 'Asia/Manila').toISOString().slice(0, 10);
  assert.ok([before, after].includes(e.currentVersion.entryDate));
  await db.user.update({
    where: { id: a.userId },
    data: { timezone: 'Pacific/Honolulu' },
  });
  assert.deepEqual(await service.create(a, { body: 'Default date' }, key), e);
});
