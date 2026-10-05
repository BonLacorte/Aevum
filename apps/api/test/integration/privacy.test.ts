import 'dotenv/config';
import assert from 'node:assert/strict';
import { before, after, test, mock } from 'node:test';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Request, Response } from 'express';
import { searchFixture } from '../search-fixture';
import { token, hash, csrfFor } from '../../src/http/crypto';
import { PrivacyService } from '../../src/privacy/service';
import { ExportService } from '../../src/privacy/export.service';
import { eraseWorkspace, assertEmpty } from '../../src/privacy/inventory';
import { PRIVACY_ENV, type PrivacyEnvironment } from '../../src/privacy/config';
import { JournalService } from '../../src/journal/service';
import { SessionService } from '../../src/auth/session.service';
import { GenerationService } from '../../src/generation/generation.service';
import { MemoryWorker } from '../../src/memory/worker';
import { FakeAIProvider, barrier } from '../fake-ai-provider';
import type { AuthContext } from '../../src/auth/auth-context';
import { EXPORT_FIELDS } from '@aevum/shared';
import { Problem } from '../../src/http/problem';
import type pg from 'pg';
let f: Awaited<ReturnType<typeof searchFixture>>;
const owners: string[] = [],
  fake = new FakeAIProvider();
before(async () => {
  f = await searchFixture({}, undefined, fake);
  f.app.get<PrivacyEnvironment>(PRIVACY_ENV).pageSize = 1;
});
after(async () => {
  mock.restoreAll();
  if (f) {
    for (const userId of owners)
      await f.db.$transaction(async (tx) => {
        await eraseWorkspace(tx, userId);
        await tx.authIdentity.deleteMany({ where: { userId } });
        await tx.user.deleteMany({ where: { id: userId } });
      });
    await f.app.close();
  }
});
async function owner() {
  const a = await f.owner(),
    raw = token();
  owners.push(a.userId);
  await f.db.session.update({
    where: { id: a.sessionId },
    data: { tokenHash: hash(raw) },
  });
  a.tokenHash = hash(raw);
  a.csrfToken = csrfFor(raw);
  const user = await f.db.user.findUniqueOrThrow({ where: { id: a.userId } });
  const sub = randomUUID();
  await f.db.authIdentity.create({
    data: { userId: a.userId, providerAccountId: sub, email: user.email },
  });
  return { ...a, raw, email: user.email, sub };
}
const reset = (a: AuthContext) =>
  f.app
    .get(PrivacyService)
    .erase(a, false, { confirmation: 'DELETE ALL WORKSPACE DATA' });
const remove = (a: AuthContext & { email: string }) =>
  f.app
    .get(PrivacyService)
    .erase(a, true, { confirmation: 'DELETE MY ACCOUNT', email: a.email });
function post(a: AuthContext & { raw: string }, path: string) {
  return request(f.app.getHttpServer())
    .post('/api/v1/privacy/' + path)
    .set('Cookie', 'aevum_session=' + a.raw)
    .set('Origin', 'http://localhost:3000')
    .set('X-CSRF-Token', a.csrfToken);
}
async function collect(
  a: AuthContext,
  hook?: (type: string, data: Record<string, unknown>) => Promise<void>,
) {
  const rows: { type: string; data: Record<string, unknown> }[] = [];
  await f.app
    .get(ExportService)
    .stream(a, new AbortController().signal, async (type, data) => {
      rows.push({ type, data: data as Record<string, unknown> });
      await hook?.(type, data as Record<string, unknown>);
    });
  return rows;
}
async function seed(a: AuthContext) {
  const m = await f.memory(a, 'I prefer lavender tea.');
  const g = await f.goals.createGoal(
    a,
    { title: 'Lavender garden', targetDate: '2027-01-01' },
    randomUUID(),
  );
  const p = await f.goals.createProject(
    a,
    { goalId: g.id, title: 'Lavender plants' },
    randomUUID(),
  );
  await f.db.memoryGoalRelation.create({
    data: { userId: a.userId, memoryId: m.id, goalId: g.id },
  });
  await f.db.memoryProjectRelation.create({
    data: { userId: a.userId, memoryId: m.id, projectId: p.id },
  });
  const j = f.app.get(JournalService);
  const e = await j.create(
    a,
    {
      body: '**lavender** 😀\nExact text',
      entryDate: '2020-01-02',
      tags: ['Garden'],
    },
    randomUUID(),
  );
  await j.patch(a, e.id, { tags: ['Current'] }, '1');
  await f.message(a, 'I grow lavender.');
  await f.drain(a.userId);
  const q = await f.message(a, 'lavender');
  const gen = f.app.get(GenerationService),
    admission = await gen.admit(a, q.conversationId, q.id, randomUUID());
  await gen.run(
    a,
    admission,
    randomUUID(),
    new AbortController().signal,
    async () => {},
  );
  return { m, g, p, e, q };
}
test('export covers canonical histories, all relations and saved Sources; exact allowlists exclude internals', async () => {
  const a = await owner();
  const seeded = await seed(a);
  const rows = await collect(a);
  assert.equal(rows[0]?.type, 'manifest');
  assert.equal(rows.at(-1)?.type, 'completion');
  for (const [type, fields] of Object.entries(EXPORT_FIELDS)) {
    const records = rows.filter((r) => r.type === type);
    assert.ok(records.length, type);
    for (const r of records)
      assert.deepEqual(
        Object.keys(r.data).sort(),
        fields.split(' ').sort(),
        type,
      );
  }
  assert.equal(
    rows.filter((r) => r.type === 'journal_entry_version').length,
    2,
  );
  const journal = rows.find((r) => r.type === 'journal_entry_version')!;
  assert.equal(journal.data.entryDate, '2020-01-02');
  assert.equal(journal.data.body, '**lavender** 😀\nExact text');
  const persisted = await f.db.generationEvidence.findMany({
    where: { userId: a.userId },
  });
  const kinds = rows
    .filter((r) => r.type === 'generation_evidence')
    .map((r) => (r.data.source as { type: string }).type);
  assert.deepEqual([...new Set(kinds)].sort(), [
    'GOAL',
    'JOURNAL',
    'MEMORY',
    'MESSAGE',
    'PROJECT',
  ]);
  for (const r of rows.filter((r) => r.type === 'generation_evidence'))
    assert.equal(
      r.data.evidenceText,
      persisted.find((e) => e.id === r.data.id)?.evidenceText,
    );
  const bytes = JSON.stringify(rows);
  for (const secret of [
    a.tokenHash,
    'tokenHash',
    'tagKeys',
    'providerRequestId',
    'promptVersion',
    'normalizedContent',
    'leaseToken',
  ])
    assert.ok(!bytes.includes(secret), secret);
  assert.ok(!rows.some((r) => r.type === 'generation_attempt'));
  assert.ok(seeded.m.id);
  const other = await owner();
  assert.ok(!JSON.stringify(await collect(other)).includes(seeded.m.id));
});
test('repeatable-read snapshot is consistent across keyset pages while canonical records change', async () => {
  const a = await owner();
  const m = await f.message(a, 'Before snapshot');
  let edited = false;
  const rows = await collect(a, async (type) => {
    if (type === 'manifest' && !edited) {
      edited = true;
      await f.core.deleteConversation(a, m.conversationId, '1');
      await f.message(a, 'After snapshot');
    }
  });
  const messages = rows.filter((r) => r.type === 'message');
  assert.equal(messages.length, 1);
  assert.equal(messages[0]?.data.content, 'Before snapshot');
});
test('reset deletes all inventory, preserves profile/identity/counter and isolates another owner', async () => {
  const a = await owner(),
    b = await owner();
  await seed(a);
  await f.message(b, 'Keep me');
  await f.db.session.create({
    data: {
      userId: a.userId,
      tokenHash: hash(token()),
      expiresAt: new Date(0),
      absoluteExpiresAt: new Date(0),
    },
  });
  const profile = await f.db.user.findUnique({ where: { id: a.userId } });
  const identity = await f.db.authIdentity.findUnique({
    where: { userId: a.userId },
  });
  const other = JSON.stringify(await collect(b));
  await reset(a);
  await assertEmpty(f.db, a.userId, false);
  assert.deepEqual(
    await f.db.user.findUnique({ where: { id: a.userId } }),
    profile,
  );
  assert.deepEqual(
    await f.db.authIdentity.findUnique({ where: { userId: a.userId } }),
    identity,
  );
  assert.equal(await f.db.message.count({ where: { userId: b.userId } }), 1);
  assert.ok(other.includes('Keep me'));
  await assert.rejects(reset(a));
  await assert.rejects(f.core.createConversation(a, {}, randomUUID()));
});
test('failure after set-based cleanup rolls back every row including sessions and receipts', async () => {
  const a = await owner();
  await seed(a);
  const beforeRows = await collect(a);
  await assert.rejects(
    f.uow.run(a, async (tx) => {
      await eraseWorkspace(tx, a.userId);
      await assertEmpty(tx, a.userId, false);
      throw new Error('injected');
    }),
  );
  const afterRows = await collect(a);
  assert.deepEqual(afterRows.slice(1, -1), beforeRows.slice(1, -1));
  assert.ok(
    await f.db.idempotencyRecord.count({ where: { userId: a.userId } }),
  );
});
test('account deletion satisfies restrictive FKs and later verified login creates a fresh UUID', async () => {
  const a = await owner();
  await seed(a);
  await remove(a);
  await assertEmpty(f.db, a.userId, true);
  await f.app
    .get(SessionService)
    .login(
      { sub: a.sub, email: a.email },
      { headers: {} } as Request,
      { append: () => {} } as unknown as Response,
    );
  const identity = await f.db.authIdentity.findUniqueOrThrow({
    where: {
      provider_providerAccountId: {
        provider: 'GOOGLE',
        providerAccountId: a.sub,
      },
    },
  });
  owners.push(identity.userId);
  assert.notEqual(identity.userId, a.userId);
  assert.equal(
    await f.db.message.count({ where: { userId: identity.userId } }),
    0,
  );
});
test('export-only CSRF form validates exact shape, Origin, cookie and token; other mutations reject body token', async () => {
  const a = await owner();
  await post(a, 'export')
    .type('form')
    .send({ csrfToken: a.csrfToken })
    .expect(200)
    .expect('Content-Type', /ndjson/)
    .expect('Cache-Control', 'no-store, no-transform');
  await post(a, 'export')
    .type('form')
    .send({ csrfToken: a.csrfToken, extra: 'x' })
    .expect(422);
  await post(a, 'export')
    .type('form')
    .send(`csrfToken=${a.csrfToken}&csrfToken=${a.csrfToken}`)
    .expect(422);
  await post(a, 'export?csrfToken=x').send({}).expect(422);
  await post(a, 'export').type('form').send({ csrfToken: 'wrong' }).expect(403);
  await post(a, 'export')
    .set('Origin', 'https://attacker.invalid')
    .send({})
    .expect(403);
  await request(f.app.getHttpServer())
    .post('/api/v1/privacy/export')
    .send({})
    .expect(401);
  await post(a, 'reset-workspace')
    .unset('X-CSRF-Token')
    .type('form')
    .send({ csrfToken: a.csrfToken })
    .expect(403);
  await post(a, 'reset-workspace').send({ confirmation: 'wrong' }).expect(422);
  await post(a, 'delete-account')
    .send({ confirmation: 'DELETE MY ACCOUNT', email: 'wrong' })
    .expect(422);
  const r = await post(a, 'reset-workspace')
    .send({ confirmation: 'DELETE ALL WORKSPACE DATA' })
    .expect(204);
  assert.ok(JSON.stringify(r.headers['set-cookie']).includes('1970'));
  await post(a, 'reset-workspace')
    .send({ confirmation: 'DELETE ALL WORKSPACE DATA' })
    .expect(401);
});
test('revoked export aborts without completion and releases capacity for another owner', async () => {
  const a = await owner();
  await f.message(a, 'private');
  const types: string[] = [];
  await assert.rejects(
    f.app
      .get(ExportService)
      .stream(a, new AbortController().signal, async (type) => {
        types.push(type);
        if (type === 'manifest') await reset(a);
      }),
  );
  assert.ok(!types.includes('completion'));
  assert.equal((await collect(await owner())).at(-1)?.type, 'completion');
});
test('completion rechecks live session, disconnect cancels a blocked sink and snapshot is read-only', async () => {
  const a = await owner(),
    exp = f.app.get(ExportService),
    stopped = new AbortController();
  let completion = false;
  await assert.rejects(
    exp.stream(a, stopped.signal, async (type) => {
      if (type === 'manifest') {
        stopped.abort();
        await new Promise(() => {});
      }
      if (type === 'completion') completion = true;
    }),
  );
  assert.equal(completion, false);
  assert.equal((await collect(a)).at(-1)?.type, 'completion');
  const original = exp.valid.bind(exp);
  let checks = 0;
  const spy = mock.method(exp, 'valid', async (auth: AuthContext) => {
    if (++checks === 19) await reset(a); // immediately after snapshot commit
    await original(auth);
  });
  try {
    await assert.rejects(collect(a));
  } finally {
    spy.mock.restore();
  }
});
test('OAuth callback that observed a deleted identity fails instead of recreating an account', async () => {
  const a = await owner(),
    entered = barrier(),
    release = barrier();
  const original = f.uow.lockUser.bind(f.uow);
  let first = true;
  const spy = mock.method(
    f.uow,
    'lockUser',
    async (tx: Parameters<typeof original>[0], userId: string) => {
      if (userId === a.userId && first) {
        first = false;
        entered.release();
        await release.promise;
      }
      return original(tx, userId);
    },
  );
  const pending = f.app
    .get(SessionService)
    .login(
      { sub: a.sub, email: a.email },
      { headers: {} } as Request,
      { append: () => {} } as unknown as Response,
    );
  const rejected = assert.rejects(
    pending,
    (e) =>
      e instanceof Problem &&
      (e.getResponse() as { code: string }).code === 'OAUTH_FLOW_STALE',
  );
  try {
    await entered.promise;
    await remove(a);
    release.release();
    await rejected;
    assert.equal(
      await f.db.authIdentity.count({ where: { providerAccountId: a.sub } }),
      0,
    );
  } finally {
    release.release();
    spy.mock.restore();
  }
});
test('a previously authenticated create waiting behind reset cannot recreate its resource or receipt', async () => {
  const a = await owner(),
    locked = barrier(),
    finish = barrier();
  const deletion = f.uow.run(a, async (tx) => {
    await eraseWorkspace(tx, a.userId);
    locked.release();
    await finish.promise;
  });
  await locked.promise;
  const creation = f.core.createConversation(
    a,
    { title: 'Must not persist' },
    randomUUID(),
  );
  const rejected = assert.rejects(creation);
  finish.release();
  await deletion;
  await rejected;
  await assertEmpty(f.db, a.userId, false);
});
test('stale processing Jobs cannot recreate index or Memory after reset', async () => {
  const a = await owner();
  await f.message(a, 'A stale source');
  const extraction = await f.app.get(MemoryWorker).claim(a.userId);
  const indexing = await f.worker.claim(a.userId);
  await reset(a);
  if (indexing) await f.worker.process(indexing);
  if (extraction) await f.app.get(MemoryWorker).process(extraction);
  await assertEmpty(f.db, a.userId, false);
});
test('already admitted chat cannot save a late provider result after reset', async () => {
  const a = await owner(),
    m = await f.message(a, 'Hello');
  const gen = f.app.get(GenerationService),
    admission = await gen.admit(a, m.conversationId, m.id, randomUUID());
  const hold = barrier(),
    entered = barrier();
  fake.scripts.push([
    { text: 'Partial' },
    { wait: hold.promise },
    { complete: {} },
  ]);
  const running = gen.run(
    a,
    admission,
    randomUUID(),
    new AbortController().signal,
    async (event) => {
      if (event.type === 'text_delta') entered.release();
    },
  );
  await entered.promise;
  await reset(a);
  hold.release();
  await running;
  await assertEmpty(f.db, a.userId, false);
});

test('export uses one read-only repeatable-read connection, honors sink backpressure and rejects excess concurrency', async () => {
  const a = await owner(),
    exp = f.app.get(ExportService);
  const pool = (exp as unknown as { pool: pg.Pool }).pool;
  let client: pg.PoolClient | undefined;
  const original = pool.connect.bind(pool);
  const connect = mock.method(pool, 'connect', async () => {
    client = await original();
    return client;
  });
  const entered = barrier(),
    release = barrier();
  let count = 0;
  const running = exp.stream(a, new AbortController().signal, async (type) => {
    count++;
    if (type === 'manifest') {
      assert.ok(client);
      const result = await client.query(
        "SELECT current_setting('transaction_isolation') AS isolation, current_setting('transaction_read_only') AS readonly",
      );
      assert.deepEqual(result.rows[0], {
        isolation: 'repeatable read',
        readonly: 'on',
      });
      entered.release();
      await release.promise;
    }
  });
  try {
    await entered.promise;
    await assert.rejects(
      collect(a),
      (e) => e instanceof Problem && e.getStatus() === 429,
    );
    assert.equal(count, 1); // no read-ahead through the blocked consumer
    release.release();
    await running;
    assert.equal(connect.mock.callCount(), 1);
  } finally {
    release.release();
    connect.mock.restore();
  }
});

test('export revocation checks account disablement, logout, and account deletion', async () => {
  for (const reason of ['disabled', 'logout', 'delete'] as const) {
    const a = await owner();
    const emitted: string[] = [];
    await assert.rejects(
      collect(a, async (type) => {
        emitted.push(type);
        if (type === 'manifest') {
          if (reason === 'disabled')
            await f.db.user.update({
              where: { id: a.userId },
              data: { status: 'DISABLED' },
            });
          if (reason === 'logout')
            await f.app
              .get(SessionService)
              .logout(a, true, { append: () => {} } as unknown as Response);
          if (reason === 'delete') await remove(a);
        }
      }),
    );
    assert.ok(!emitted.includes('completion'));
  }
});

test('export lifetime is bounded and an interrupted consumer releases the pool', async () => {
  const a = await owner(),
    settings = f.app.get<PrivacyEnvironment>(PRIVACY_ENV);
  const old = settings.lifetimeMs;
  settings.lifetimeMs = 100;
  try {
    await assert.rejects(
      f.app
        .get(ExportService)
        .stream(
          a,
          new AbortController().signal,
          async () => new Promise(() => {}),
        ),
    );
  } finally {
    settings.lifetimeMs = old;
  }
  assert.equal((await collect(a)).at(-1)?.type, 'completion');
});

test('reset removes supersession cycles of references, corrected histories, archived content and retired receipts', async () => {
  const a = await owner(),
    old = await f.memory(a, 'Old preference'),
    current = await f.memory(a, 'Current preference');
  await f.mem.correct(
    a,
    current.id,
    { type: 'PREFERENCE', content: 'Corrected preference' },
    randomUUID(),
    '1',
  );
  await f.uow.run(a, async (tx) => {
    await tx.memory.update({
      where: { id: old.id },
      data: { status: 'SUPERSEDED', supersededByMemoryId: current.id },
    });
  });
  await f.mem.patch(a, current.id, { archived: true }, '2');
  const message = await f.message(a, 'Archived history');
  await f.db.conversation.update({
    where: { id: message.conversationId },
    data: { archivedAt: new Date() },
  });
  await f.db.idempotencyRecord.create({
    data: {
      userId: a.userId,
      operation: 'synthetic:retired',
      keyHash: hash(token()),
      state: 'RETIRED',
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  const rows = await collect(a);
  assert.equal(rows.filter((r) => r.type === 'memory_version').length, 3);
  assert.equal(rows.filter((r) => r.type === 'message').length, 1);
  await reset(a);
  await assertEmpty(f.db, a.userId, false);
});
