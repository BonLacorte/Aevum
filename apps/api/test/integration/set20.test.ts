import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { searchFixture } from '../search-fixture';
import { FakeEmbeddingProvider, fakeVector } from '../fake-embedding-provider';
import { FakeAIProvider, barrier } from '../fake-ai-provider';
import type { GenerationEvent } from '../../src/generation/contracts';
import { PublicSearchService } from '../../src/search/public-search';
import { SurfacesService } from '../../src/surfaces/service';
import { GenerationService } from '../../src/generation/generation.service';
import { SearchMaintenance } from '../../src/search/maintenance';
import { hash, token, purposeKey } from '../../src/http/crypto';
import { ENVIRONMENT, type Environment } from '../../src/config/environment';
import { Problem } from '../../src/http/problem';

const signal = () => new AbortController().signal;
const invalid = (e: unknown) => e instanceof Problem && e.getStatus() === 422;

test('Set20 Goal/Project mutation races fence evidence without expanding parent/Memory relationships', async () => {
  for (const action of [
    'before',
    'after',
    'reassign',
    'delete',
    'parent',
  ] as const) {
    const fake = new FakeAIProvider(),
      f = await searchFixture(
        { unavailable: 'EMBEDDINGS_DISABLED' },
        undefined,
        fake,
      );
    try {
      const a = await f.owner(),
        g = await f.goals.createGoal(
          a,
          { title: 'Unrelated parent' },
          randomUUID(),
        );
      const other = await f.goals.createGoal(
        a,
        { title: 'Another parent' },
        randomUUID(),
      );
      const p = await f.goals.createProject(
        a,
        { title: 'lavender plan', goalId: g.id },
        randomUUID(),
      );
      await f.drain(a.userId);
      const m = await f.message(a, 'lavender'),
        gen = f.app.get(GenerationService),
        admission = await gen.admit(a, m.conversationId, m.id, randomUUID());
      const events: GenerationEvent[] = [];
      let changed = false;
      await gen.run(a, admission, randomUUID(), signal(), async (e) => {
        events.push(e);
        if (
          changed ||
          e.type !== (action === 'before' ? 'context' : 'text_delta')
        )
          return;
        changed = true;
        if (action === 'delete') await f.goals.removeProject(a, p.id, '1');
        else if (action === 'parent')
          await f.goals.patchGoal(
            a,
            g.id,
            { title: 'Changed unrelated parent' },
            '1',
          );
        else
          await f.goals.patchProject(
            a,
            p.id,
            action === 'reassign' ? { goalId: other.id } : { status: 'PAUSED' },
            '1',
          );
      });
      assert.equal(
        events.at(-1)!.type,
        action === 'before' || action === 'parent'
          ? 'completed'
          : action === 'delete'
            ? 'failed'
            : 'generated_but_not_saved',
        action,
      );
      assert.equal(fake.calls.length, 1);
      assert.ok(
        !fake.calls[0]!.messages.some((m) =>
          m.content.includes('Unrelated parent'),
        ),
      );
      if (action === 'before')
        assert.equal(events.filter((e) => e.type === 'context').length, 2);
      if (action === 'delete')
        assert.equal(
          await f.db.generationEvidence.count({ where: { projectId: p.id } }),
          0,
        );
    } finally {
      await f.close();
    }
  }
});

test('Set20 late Goal embeddings cannot write after canonical content changes', async () => {
  const fake = new FakeEmbeddingProvider(),
    f = await searchFixture({}, fake);
  try {
    const a = await f.owner(),
      g = await f.goals.createGoal(
        a,
        { title: 'Cycling old plan' },
        randomUUID(),
      );
    const reindex = await f.worker.claim(a.userId);
    assert.ok(reindex);
    await f.worker.process(reindex);
    const embedding = await f.worker.claim(a.userId);
    assert.equal(embedding?.type, 'GENERATE_EMBEDDING');
    const entered = barrier(),
      release = barrier();
    fake.handle = async (request) => {
      entered.release();
      await release.promise;
      return {
        vector: fakeVector(request.input),
        model: request.model,
        dimensions: 1536,
      };
    };
    const pending = f.worker.process(embedding!);
    await entered.promise;
    await f.goals.patchGoal(a, g.id, { title: 'Entirely changed source' }, '1');
    release.release();
    await pending;
    assert.equal(
      (await f.db.searchDocument.findFirstOrThrow({ where: { goalId: g.id } }))
        .embeddedContentHash,
      null,
    );
    fake.handle = undefined;
    await f.drain(a.userId);
    const current = await f.db.searchDocument.findFirstOrThrow({
      where: { goalId: g.id },
    });
    assert.equal(current.embeddedContentHash, current.contentHash);
  } finally {
    await f.close();
  }
});

test('Set20 typed indexing is atomic, coalesced, owner isolated, stale-safe and metadata edits reuse vectors', async () => {
  const fake = new FakeEmbeddingProvider(),
    f = await searchFixture({}, fake);
  try {
    const a = await f.owner(),
      b = await f.owner();
    const g = await f.goals.createGoal(
      a,
      { title: 'Cycling expedition', description: '**bicycle** training' },
      randomUUID(),
    );
    const p = await f.goals.createProject(
      a,
      { title: 'Cycling preparation', goalId: g.id },
      randomUUID(),
    );
    await f.drain(a.userId);
    const d = await f.db.searchDocument.findFirstOrThrow({
      where: { goalId: g.id },
    });
    assert.equal(d.searchableText, 'Cycling expedition\nbicycle training');
    assert.equal(d.indexVersion, 'goal-project-search-document-v1');
    assert.equal(fake.calls.length, 2);
    const oldCalls = fake.calls.length;
    await f.goals.patchGoal(a, g.id, { targetDate: '2027-01-01' }, '1');
    await f.goals.patchProject(a, p.id, { status: 'PAUSED' }, '1');
    await f.drain(a.userId);
    assert.equal(fake.calls.length, oldCalls);
    assert.equal(
      (await f.db.searchDocument.findUniqueOrThrow({ where: { id: d.id } }))
        .revision,
      d.revision,
    );
    assert.equal(
      (
        await f.retrieval.retrieve(b, {
          query: 'cycling',
          purpose: 'USER_SEARCH',
        })
      ).hits.length,
      0,
    );
    await f.goals.patchGoal(
      a,
      g.id,
      { title: 'New unrelated title', description: 'different' },
      '2',
    );
    assert.ok(
      !(
        await f.retrieval.retrieve(a, {
          query: 'cycling',
          purpose: 'USER_SEARCH',
        })
      ).hits.some((h) => h.sourceId === g.id),
    );
    await f.drain(a.userId);
    assert.equal(
      (await f.db.searchDocument.findUniqueOrThrow({ where: { id: d.id } }))
        .revision,
      d.revision + 1n,
    );
    // Foreign-owner and ambiguous source identities fail at the database boundary.
    await assert.rejects(
      f.db.searchDocument.create({
        data: {
          userId: b.userId,
          goalId: g.id,
          searchableText: 'x',
          contentHash: 'a'.repeat(64),
          indexVersion: 'goal-project-search-document-v1',
          sourceCreatedAt: new Date(),
        },
      }),
    );
    await assert.rejects(
      f.db.searchDocument.update({
        where: { id: d.id },
        data: { projectId: p.id },
      }),
    );
  } finally {
    await f.close();
  }
});

test('Set20 historical gates are stronger, lexical-only works, current unrelated authority does not force ranking', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner();
    const weak = await f.goals.createGoal(
      a,
      { title: 'lavender', status: 'COMPLETED' },
      randomUUID(),
    );
    const strong = await f.goals.createGoal(
      a,
      { title: 'lavender lavender lavender', status: 'COMPLETED' },
      randomUUID(),
    );
    const current = await f.goals.createGoal(
      a,
      { title: 'lavender' },
      randomUUID(),
    );
    await f.drain(a.userId);
    const context = await f.retrieval.retrieve(a, {
      query: 'lavender',
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.ok(!context.hits.some((h) => h.sourceId === weak.id));
    assert.ok(context.hits.some((h) => h.sourceId === strong.id));
    assert.ok(
      context.hits.findIndex((h) => h.sourceId === strong.id) <
        context.hits.findIndex((h) => h.sourceId === current.id),
    );
    const search = await f.retrieval.retrieve(a, {
      query: 'lavender',
      purpose: 'USER_SEARCH',
    });
    assert.ok(search.hits.some((h) => h.sourceId === weak.id));
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
  } finally {
    await f.close();
  }
});

test('Set20 Search pages a bounded window and encrypted cursors bind query, owner, filters, size, configuration and mode', async () => {
  const f = await searchFixture({
    unavailable: 'EMBEDDINGS_DISABLED',
    lexicalCandidates: 3,
  });
  try {
    const a = await f.owner(),
      b = await f.owner(),
      search = f.app.get(PublicSearchService);
    for (let i = 0; i < 5; i++)
      await f.goals.createGoal(
        a,
        { title: `lavender item ${i}` },
        randomUUID(),
      );
    await f.drain(a.userId);
    const q = { q: 'lavender', limit: '2', sourceTypes: 'GOAL' };
    const first = await search.search(a, q, signal());
    assert.equal(first.data.length, 2);
    assert.ok(first.notice);
    assert.ok(first.page.nextCursor);
    const { jwtDecrypt, EncryptJWT } = await import('jose');
    const key = purposeKey(
      f.app.get<Environment>(ENVIRONMENT).authSecret,
      'search-cursor',
    );
    const { payload } = await jwtDecrypt(first.page.nextCursor!, key);
    assert.deepEqual(Object.keys(payload).sort(), [
      'anchor',
      'configuration',
      'exp',
      'expires',
      'mode',
      'offset',
      'scope',
    ]);
    assert.ok(!JSON.stringify(payload).includes('lavender'));
    const expired = await new EncryptJWT({
      ...payload,
      expires: Date.now() - 1,
    })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1)
      .encrypt(key);
    await assert.rejects(
      search.search(a, { ...q, cursor: expired }, signal()),
      invalid,
    );
    const original = f.retrieval.retrieve.bind(f.retrieval);
    f.retrieval.retrieve = async (...args) => ({
      ...(await original(...args)),
      mode: 'HYBRID',
    });
    await assert.rejects(
      search.search(a, { ...q, cursor: first.page.nextCursor! }, signal()),
      invalid,
    );
    f.retrieval.retrieve = original;
    assert.ok(!JSON.stringify(first).includes('fusedScore'));
    const second = await search.search(
      a,
      { ...q, cursor: first.page.nextCursor! },
      signal(),
    );
    assert.equal(second.data.length, 1);
    assert.equal(second.page.nextCursor, null);
    assert.ok(!first.data.some((x) => second.data.some((y) => x.id === y.id)));
    for (const changed of [
      { q: 'different' },
      { limit: '1' },
      { goalStatuses: 'ACTIVE' },
      { sourceTypes: 'PROJECT' },
    ])
      await assert.rejects(
        search.search(
          a,
          { ...q, ...changed, cursor: first.page.nextCursor! },
          signal(),
        ),
        invalid,
      );
    await assert.rejects(
      search.search(b, { ...q, cursor: first.page.nextCursor! }, signal()),
      invalid,
    );
    await assert.rejects(
      search.search(
        a,
        { ...q, cursor: first.page.nextCursor! + 'x' },
        signal(),
      ),
      invalid,
    );
    f.env.lexicalThreshold = 0.06;
    await assert.rejects(
      search.search(a, { ...q, cursor: first.page.nextCursor! }, signal()),
      invalid,
    );
    await assert.rejects(
      search.search(a, { q: ' ', limit: '2' }, signal()),
      invalid,
    );
  } finally {
    await f.close();
  }
});

test('Set20 HTTP Search/Today/Timeline require sessions, validate filters and never expose diagnostics', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner(),
      raw = token();
    await f.db.session.update({
      where: { id: a.sessionId },
      data: { tokenHash: hash(raw) },
    });
    const cookie = `aevum_session=${raw}`;
    for (const path of ['/search?q=lavender', '/today', '/timeline']) {
      await request(f.app.getHttpServer())
        .get('/api/v1' + path)
        .expect(401);
      await request(f.app.getHttpServer())
        .get('/api/v1' + path)
        .set('Cookie', cookie)
        .expect(200)
        .expect('Cache-Control', /no-store/);
    }
    for (const path of [
      '/search?q=lavender&userId=x',
      '/search?q=lavender&sourceTypes=INVALID',
      '/search?q=lavender&sourceTypes=GOAL&memoryStatuses=ACTIVE',
      '/search?q=lavender&limit=101',
    ])
      await request(f.app.getHttpServer())
        .get('/api/v1' + path)
        .set('Cookie', cookie)
        .expect(422);
  } finally {
    await f.close();
  }
});

test('Set20 Today uses profile date and canonical rows; Timeline truthfully exposes only creation/latest status', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner(),
      b = await f.owner(),
      s = f.app.get(SurfacesService);
    await f.db.user.update({
      where: { id: a.userId },
      data: { timezone: 'Asia/Manila' },
    });
    const g = await f.goals.createGoal(
      a,
      { title: 'Canonical unindexed', targetDate: '2026-09-28' },
      randomUUID(),
    );
    const p = await f.goals.createProject(
      a,
      { title: 'Paused work', goalId: g.id, status: 'PAUSED' },
      randomUUID(),
    );
    await f.goals.patchProject(a, p.id, { status: 'COMPLETED' }, '1');
    await f.goals.patchProject(a, p.id, { status: 'ACTIVE' }, '2');
    const today = await s.today(a, new Date('2026-09-27T18:00:00Z'));
    assert.equal(today.localDate, '2026-09-28');
    assert.equal(today.goals[0]!.targetDateLabel, 'Today');
    assert.equal(today.projects[0]!.goalTitle, g.title);
    assert.equal((await s.today(b)).goals.length, 0);
    const timeline = await s.timeline(a, { limit: '100' });
    assert.equal(timeline.data.filter((e) => e.id === p.id).length, 2);
    assert.ok(
      timeline.data
        .filter((e) => e.id === p.id)
        .every((e) => e.currentStatus === 'ACTIVE'),
    );
    const page = await s.timeline(a, { limit: '1' }),
      next = await s.timeline(a, { limit: '1', cursor: page.page.nextCursor! });
    assert.notEqual(page.data[0]!.key, next.data[0]!.key);
    await assert.rejects(
      () => s.timeline(b, { cursor: page.page.nextCursor! }),
      invalid,
    );
    await f.goals.removeProject(a, p.id, '3');
    assert.ok(!(await s.timeline(a, {})).data.some((e) => e.id === p.id));
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
  } finally {
    await f.close();
  }
});

test('Set20 RAG snapshots preserve history and changed versions; deletion removes evidence, Jobs and document', async () => {
  const chat = new FakeAIProvider(),
    f = await searchFixture(
      { unavailable: 'EMBEDDINGS_DISABLED' },
      undefined,
      chat,
    );
  try {
    const a = await f.owner(),
      g = await f.goals.createGoal(
        a,
        {
          title: 'lavender expedition',
          description: '**Exact** description',
          targetDate: '2027-04-01',
        },
        randomUUID(),
      );
    await f.drain(a.userId);
    const m = await f.message(a, 'lavender'),
      generation = f.app.get(GenerationService),
      key = randomUUID();
    const admission = await generation.admit(a, m.conversationId, m.id, key);
    await generation.run(a, admission, randomUUID(), signal(), async () => {});
    const attempt = await f.db.generationAttempt.findUniqueOrThrow({
      where: { id: admission.attempt.id },
    });
    assert.equal(attempt.status, 'COMPLETED');
    assert.equal(attempt.promptVersion, 'conversation-v4');
    assert.equal(attempt.contextAssemblyVersion, 'personal-context-v3');
    const before = await f.core.sources(a, attempt.assistantMessageId!);
    assert.equal(before.data[0]!.goalId, g.id);
    assert.equal(
      before.data[0]!.snapshot!.description,
      '**Exact** description',
    );
    await f.goals.patchGoal(a, g.id, { status: 'COMPLETED' }, '1');
    const changed = await f.core.sources(a, attempt.assistantMessageId!);
    assert.equal(changed.data[0]!.changedSinceResponse, true);
    assert.equal(changed.data[0]!.snapshot!.status, 'ACTIVE');
    assert.equal(changed.data[0]!.text, before.data[0]!.text);
    const replay = await generation.admit(a, m.conversationId, m.id, key);
    await generation.run(a, replay, randomUUID(), signal(), async () => {});
    assert.equal(chat.calls.length, 1);
    await f.goals.removeGoal(a, g.id, '2');
    assert.equal(
      (await f.core.sources(a, attempt.assistantMessageId!)).data.length,
      0,
    );
    assert.equal(
      await f.db.searchDocument.count({ where: { goalId: g.id } }),
      0,
    );
    assert.equal(await f.db.job.count({ where: { sourceGoalId: g.id } }), 0);
  } finally {
    await f.close();
  }
});

test('Set20 operator backfill/rebuild schedules canonical Goal/Project projections without provider calls', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner(),
      g = await f.goals.createGoal(a, { title: 'Operator goal' }, randomUUID());
    await f.goals.createProject(
      a,
      { title: 'Operator project', goalId: g.id },
      randomUUID(),
    );
    await f.db.job.deleteMany({ where: { userId: a.userId } });
    const maintenance = new SearchMaintenance(f.db, f.uow, f.indexer, f.env);
    const options = {
      mode: 'backfill' as const,
      userId: a.userId,
      source: 'all' as const,
      batchSize: 1,
      apply: false,
      retryFailed: false,
      regenerateEmbeddings: false,
    };
    await maintenance.run(options);
    assert.equal(await f.db.job.count({ where: { userId: a.userId } }), 0);
    await maintenance.run({ ...options, apply: true });
    await f.drain(a.userId);
    assert.equal(
      await f.db.searchDocument.count({ where: { userId: a.userId } }),
      2,
    );
    await maintenance.run({ ...options, mode: 'rebuild', apply: true });
    await f.drain(a.userId);
    assert.equal(
      await f.db.searchDocument.count({ where: { userId: a.userId } }),
      2,
    );
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
  } finally {
    await f.close();
  }
});
