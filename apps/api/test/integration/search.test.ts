import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { searchFixture } from '../search-fixture';
import { FakeEmbeddingProvider, fakeVector } from '../fake-embedding-provider';
import { SearchMaintenance } from '../../src/search/maintenance';
import { enqueueReindex } from '../../src/search/scheduling';
import { SearchFailure } from '../../src/search/provider';
import { appendVersion } from '../../src/memory/persistence';
import { barrier } from '../fake-ai-provider';

test('disabled embeddings index both Message roles and Memories without embedding Jobs; extraction status is isolated', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    const user = await f.message(a, '**Tea** is pleasant');
    const assistant = await f.message(a, 'Tea is popular', 'ASSISTANT');
    await f.drain(a.userId);
    assert.equal(
      await f.db.searchDocument.count({ where: { userId: a.userId } }),
      3,
    );
    assert.equal(
      await f.db.job.count({
        where: { userId: a.userId, type: 'GENERATE_EMBEDDING' },
      }),
      0,
    );
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
    const result = await f.retrieval.retrieve(a, {
      query: 'tea',
      purpose: 'PERSONAL_CONTEXT',
      memoryStatuses: ['ACTIVE', 'ARCHIVED', 'SUPERSEDED'],
    });
    assert.equal(result.mode, 'LEXICAL_ONLY');
    assert.ok(result.hits.some((h) => h.sourceId === m.id));
    assert.ok(result.hits.some((h) => h.sourceId === user.id));
    assert.ok(!result.hits.some((h) => h.sourceId === assistant.id));
    const search = await f.retrieval.retrieve(a, {
      query: 'tea',
      purpose: 'USER_SEARCH',
    });
    assert.ok(search.hits.some((h) => h.sourceId === assistant.id));
    assert.equal(
      (await f.mem.processing(a, user.id)).processing?.status,
      'PENDING',
    );
    const c = await f.db.conversation.findFirstOrThrow({
      where: { id: user.conversationId },
    });
    await f.core.patchConversation(
      a,
      c.id,
      { archived: true },
      String(c.version),
    );
    assert.ok(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'PERSONAL_CONTEXT',
        })
      ).hits.some((h) => h.sourceId === user.id),
    );
  } finally {
    await f.close();
  }
});

test('vectors are owned, version-fenced, reusable, and removed by source deletion', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner(),
      b = await f.owner();
    const m = await f.memory(a, 'I prefer tea'),
      foreign = await f.memory(b, 'I prefer tea');
    await f.drain(a.userId);
    await f.drain(b.userId);
    const fake = f.provider as FakeEmbeddingProvider;
    assert.equal(fake.calls.length, 2);
    const found = await f.retrieval.retrieve(a, {
      query: 'chai',
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.equal(found.mode, 'HYBRID');
    assert.deepEqual(
      found.hits.map((h) => h.sourceId),
      [m.id],
    );
    assert.ok(!found.hits.some((h) => h.sourceId === foreign.id));
    const first = await f.db.searchDocument.findFirstOrThrow({
      where: { memoryId: m.id },
    });
    const corrected = await f.mem.correct(
      a,
      m.id,
      { type: 'FACT', content: 'I prefer tea' },
      randomUUID(),
      String(m.version),
    );
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'PERSONAL_CONTEXT',
        })
      ).hits.length,
      0,
    );
    const count = fake.calls.length;
    await f.drain(a.userId);
    assert.equal(fake.calls.length, count);
    const same = await f.db.searchDocument.findUniqueOrThrow({
      where: { id: first.id },
    });
    assert.equal(same.revision, first.revision + 1n);
    assert.equal(same.embeddedAt?.getTime(), first.embeddedAt?.getTime());
    await f.mem.correct(
      a,
      m.id,
      { type: 'FACT', content: 'I enjoy cycling' },
      randomUUID(),
      String(corrected.version),
    );
    await f.drain(a.userId);
    assert.equal(fake.calls.length, count + 1);
    await f.mem.remove(a, m.id, String(corrected.version + 1));
    assert.equal(
      await f.db.searchDocument.count({ where: { memoryId: m.id } }),
      0,
    );
    assert.equal(await f.db.job.count({ where: { sourceMemoryId: m.id } }), 0);
  } finally {
    await f.close();
  }
});

test('a provider response after correction or deletion cannot restore stale content', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.worker.process((await f.worker.claim(a.userId))!);
    const job = (await f.worker.claim(a.userId))!;
    assert.equal(job.type, 'GENERATE_EMBEDDING');
    const fake = f.provider as FakeEmbeddingProvider;
    fake.handle = async (r) => {
      await f.mem.correct(
        a,
        m.id,
        { type: 'PREFERENCE', content: 'I enjoy cycling' },
        randomUUID(),
        String(m.version),
      );
      return { vector: fakeVector(r.input), model: r.model, dimensions: 1536 };
    };
    await f.worker.process(job);
    assert.equal(
      (
        await f.db.searchDocument.findFirstOrThrow({
          where: { memoryId: m.id },
        })
      ).embeddedAt,
      null,
    );
    fake.handle = async (r) => {
      await f.mem.remove(a, m.id, String(m.version + 1));
      return { vector: fakeVector(r.input), model: r.model, dimensions: 1536 };
    };
    await f.drain(a.userId);
    assert.equal(
      await f.db.searchDocument.count({ where: { memoryId: m.id } }),
      0,
    );
  } finally {
    await f.close();
  }
});

test('lifecycle widening requires explicit historical scope; canonical recency is retained', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.drain(a.userId);
    await f.db.memory.update({
      where: { id: m.id },
      data: { status: 'SUPERSEDED' },
    });
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'PERSONAL_CONTEXT',
          memoryStatuses: ['SUPERSEDED'],
        })
      ).hits.length,
      0,
    );
    assert.equal(
      (
        await f.retrieval.retrieveHistoricalContext(a, {
          query: 'tea',
          memoryStatuses: ['SUPERSEDED'],
        })
      ).hits.length,
      1,
    );
    await f.db.memory.update({
      where: { id: m.id },
      data: { status: 'ARCHIVED' },
    });
    assert.equal(
      (
        await f.retrieval.retrieveHistoricalContext(a, {
          query: 'tea',
          memoryStatuses: ['ARCHIVED'],
        })
      ).hits.length,
      0,
    );
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'USER_SEARCH',
          memoryStatuses: ['ARCHIVED'],
        })
      ).hits.length,
      1,
    );
    assert.equal(
      await f.db.searchDocument.count({ where: { memoryId: m.id } }),
      1,
    );
  } finally {
    await f.close();
  }
});

test('provider failures and incompatible spaces degrade; lexical database failures do not become empty success', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.drain(a.userId);
    (f.provider as FakeEmbeddingProvider).handle = async () => {
      throw new Error('private text must not escape');
    };
    const failed = await f.retrieval.retrieve(a, {
      query: 'tea',
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.equal(failed.mode, 'LEXICAL_ONLY');
    assert.equal(failed.hits[0]!.sourceId, m.id);
    await f.db
      .$executeRaw`UPDATE search_documents SET embedding_version='other-version' WHERE memory_id=${m.id}::uuid`;
    const calls = (f.provider as FakeEmbeddingProvider).calls.length;
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'PERSONAL_CONTEXT',
        })
      ).degradedReason,
      'NO_COMPATIBLE_EMBEDDINGS',
    );
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, calls);
    await assert.rejects(
      () =>
        f.retrieval.retrieve(
          { ...a, tokenHash: 'wrong' },
          { query: 'tea', purpose: 'PERSONAL_CONTEXT' },
        ),
      { status: 401 },
    );
    const original = f.uow.run.bind(f.uow);
    f.uow.run = async () => {
      throw new Error('private database failure');
    };
    await assert.rejects(
      () =>
        f.retrieval.retrieve(a, { query: 'tea', purpose: 'PERSONAL_CONTEXT' }),
      { status: 503 },
    );
    f.uow.run = original;
  } finally {
    await f.close();
  }
});

test('pending coalescing, processing followup, lease recovery and retry exhaustion are durable', async () => {
  const f = await searchFixture({ retryFirstMs: 1, retryLaterMs: 1 });
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await Promise.all(
      Array.from({ length: 4 }, () =>
        f.uow.run(a, (tx) => enqueueReindex(tx, a.userId, { memoryId: m.id })),
      ),
    );
    assert.equal(
      await f.db.job.count({
        where: {
          userId: a.userId,
          type: 'REINDEX_SEARCH_DOCUMENT',
          status: 'PENDING',
        },
      }),
      1,
    );
    const first = (await f.worker.claim(a.userId))!;
    await f.uow.run(a, (tx) =>
      enqueueReindex(tx, a.userId, { memoryId: m.id }),
    );
    await f.db.job.update({
      where: { id: first.id },
      data: { lockedAt: new Date(0), lockExpiresAt: new Date(1) },
    });
    await f.worker.recover();
    assert.ok(
      (await f.db.job.findUniqueOrThrow({ where: { id: first.id } }))
        .completedAt,
    );
    assert.equal(
      (await f.db.job.findUniqueOrThrow({ where: { id: first.id } })).status,
      'COMPLETED',
    );
    await f.worker.process((await f.worker.claim(a.userId))!);
    (f.provider as FakeEmbeddingProvider).handle = async () => {
      throw new SearchFailure('FAKE_TRANSIENT', true);
    };
    for (let i = 0; i < 3; i++) {
      await f.db.job.updateMany({
        where: { userId: a.userId, status: 'PENDING' },
        data: { availableAt: new Date(0) },
      });
      const j = await f.worker.claim(a.userId);
      assert.ok(j);
      await f.worker.process(j);
    }
    const failed = await f.db.job.findFirstOrThrow({
      where: { userId: a.userId, type: 'GENERATE_EMBEDDING' },
    });
    assert.equal(failed.status, 'FAILED');
    assert.equal(failed.attemptCount, 3);
  } finally {
    await f.close();
  }
});

test('maintenance dry-run, repeat backfill, rebuild, and enabling embeddings use durable work only', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.drain(a.userId);
    const maintenance = new SearchMaintenance(f.db, f.uow, f.indexer, f.env);
    const options = {
      mode: 'backfill' as const,
      source: 'all' as const,
      userId: a.userId,
      batchSize: 1,
      apply: false,
      retryFailed: false,
      regenerateEmbeddings: false,
    };
    assert.equal((await maintenance.run(options)).scheduled, 0);
    f.env.unavailable = undefined;
    const before = await f.db.job.count({ where: { userId: a.userId } });
    assert.equal((await maintenance.run(options)).scheduled, 1);
    assert.equal(await f.db.job.count({ where: { userId: a.userId } }), before);
    await maintenance.run({ ...options, apply: true });
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
    await f.drain(a.userId);
    assert.equal(
      (await maintenance.run({ ...options, apply: true })).scheduled,
      0,
    );
    const old = await f.db.searchDocument.findFirstOrThrow({
      where: { memoryId: m.id },
    });
    await maintenance.run({ ...options, mode: 'rebuild', apply: true });
    await f.drain(a.userId);
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 1);
    await maintenance.run({
      ...options,
      mode: 'rebuild',
      apply: true,
      regenerateEmbeddings: true,
    });
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 1);
    await f.drain(a.userId);
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 2);
    assert.equal(
      (
        await f.db.searchDocument.findFirstOrThrow({
          where: { memoryId: m.id },
        })
      ).id,
      old.id,
    );
  } finally {
    await f.close();
  }
});

test('database rejects malformed source, cross-owner references, Message vectors and duplicate projections', async () => {
  const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
  try {
    const a = await f.owner(),
      b = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.drain(a.userId);
    const doc = await f.db.searchDocument.findFirstOrThrow({
      where: { memoryId: m.id },
    });
    await assert.rejects(() =>
      f.db.searchDocument.update({
        where: { id: doc.id },
        data: { userId: b.userId },
      }),
    );
    await assert.rejects(() =>
      f.db.searchDocument.update({
        where: { id: doc.id },
        data: { memoryVersionId: null },
      }),
    );
    await assert.rejects(() =>
      f.db.searchDocument.create({
        data: {
          userId: a.userId,
          memoryId: m.id,
          memoryVersionId: doc.memoryVersionId,
          searchableText: doc.searchableText,
          contentHash: doc.contentHash,
          indexVersion: doc.indexVersion,
          sourceCreatedAt: doc.sourceCreatedAt,
        },
      }),
    );
    await assert.rejects(
      () =>
        f.db
          .$executeRaw`UPDATE search_documents SET embedding_dimensions=3072 WHERE id=${doc.id}::uuid`,
    );
    const message = await f.message(a, 'tea', 'ASSISTANT');
    await f.drain(a.userId);
    const literal = `[${fakeVector('tea').join(',')}]`;
    await assert.rejects(
      () =>
        f.db
          .$executeRaw`UPDATE search_documents SET embedding=${literal}::vector,embedding_model='test',embedding_dimensions=1536,embedding_version='test',embedded_content_hash=content_hash,embedded_at=now() WHERE message_id=${message.id}::uuid`,
    );
  } finally {
    await f.close();
  }
});

test('source privacy removes a stale indexed historical version and rebuilds surviving corrected Memory', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const source = await f.message(a, 'I prefer tea');
    const memory = await f.uow.run(a, async (tx) => {
      const m = await tx.memory.create({ data: { userId: a.userId } });
      await appendVersion(
        tx,
        a.userId,
        m.id,
        {
          type: 'PREFERENCE',
          content: 'I prefer tea',
          aiImportance: 3,
          confidence: 0.9,
          validFrom: null,
          validUntil: null,
        },
        'AI_EXTRACTION',
        { kind: 'USER_MESSAGE', messageId: source.id },
      );
      return m;
    });
    await f.drain(a.userId);
    await f.mem.correct(
      a,
      memory.id,
      { type: 'PREFERENCE', content: 'I prefer cycling' },
      randomUUID(),
      String(memory.version),
    );
    await f.core.deleteMessage(a, source.id);
    assert.equal(
      await f.db.searchDocument.count({ where: { memoryId: memory.id } }),
      0,
    );
    assert.equal(
      await f.db.memoryVersion.count({ where: { memoryId: memory.id } }),
      1,
    );
    await f.drain(a.userId);
    assert.equal(
      (
        await f.db.searchDocument.findFirstOrThrow({
          where: { memoryId: memory.id },
        })
      ).searchableText,
      'I prefer cycling',
    );
  } finally {
    await f.close();
  }
});

test('oversized embedding input stays lexical and disabled pending work spends no attempt', async () => {
  const f = await searchFixture({ documentTokens: 1 });
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea during the afternoon');
    await f.worker.process((await f.worker.claim(a.userId))!);
    f.env.unavailable = 'EMBEDDINGS_DISABLED';
    assert.equal(await f.worker.claim(a.userId), null);
    assert.equal(
      (
        await f.db.job.findFirstOrThrow({
          where: { userId: a.userId, type: 'GENERATE_EMBEDDING' },
        })
      ).attemptCount,
      0,
    );
    f.env.unavailable = undefined;
    await f.drain(a.userId);
    const j = await f.db.job.findFirstOrThrow({
      where: { userId: a.userId, type: 'GENERATE_EMBEDDING' },
    });
    assert.equal(j.status, 'FAILED');
    assert.equal(j.lastErrorCode, 'EMBEDDING_INPUT_TOO_LARGE');
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'tea',
          purpose: 'PERSONAL_CONTEXT',
        })
      ).hits[0]!.sourceId,
      m.id,
    );
  } finally {
    await f.close();
  }
});

test('a lost embedding lease fences its response and correction scheduling rolls back atomically', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const m = await f.memory(a, 'I prefer tea');
    await f.worker.process((await f.worker.claim(a.userId))!);
    const j = (await f.worker.claim(a.userId))!;
    (f.provider as FakeEmbeddingProvider).handle = async (r) => {
      await f.db.job.update({
        where: { id: j.id },
        data: { leaseToken: randomUUID() },
      });
      return { model: r.model, dimensions: 1536, vector: fakeVector(r.input) };
    };
    await f.worker.process(j);
    assert.equal(
      (
        await f.db.searchDocument.findFirstOrThrow({
          where: { memoryId: m.id },
        })
      ).embeddedAt,
      null,
    );
    const count = await f.db.job.count({ where: { userId: a.userId } });
    await assert.rejects(() =>
      f.uow.run(a, async (tx) => {
        await appendVersion(
          tx,
          a.userId,
          m.id,
          {
            type: 'PREFERENCE',
            content: 'I enjoy cycling',
            aiImportance: 3,
            confidence: 1,
            validFrom: null,
            validUntil: null,
          },
          'USER_CORRECTION',
          { kind: 'USER_CORRECTION' },
        );
        throw new Error('rollback fixture');
      }),
    );
    assert.equal(await f.db.job.count({ where: { userId: a.userId } }), count);
    assert.equal(
      (await f.mem.get(a, m.id)).activeVersion.content,
      'I prefer tea',
    );
  } finally {
    await f.close();
  }
});

test('index worker shutdown during claim never starts embedding work', async () => {
  const f = await searchFixture();
  const entered = barrier(),
    release = barrier();
  try {
    const a = await f.owner();
    await f.memory(a, 'I prefer tea');
    await f.worker.process((await f.worker.claim(a.userId))!);
    const claim = f.worker.claim.bind(f.worker);
    f.worker.claim = async () => {
      const job = await claim(a.userId);
      entered.release();
      await release.promise;
      return job;
    };
    f.env.workerEnabled = true;
    f.env.pollMs = 1;
    f.worker.onApplicationBootstrap();
    await entered.promise;
    const stopping = f.worker.beforeApplicationShutdown();
    release.release();
    await stopping;
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
    assert.equal(
      await f.db.job.count({
        where: { userId: a.userId, status: 'PROCESSING' },
      }),
      0,
    );
  } finally {
    release.release();
    await f.close();
  }
});

test('authority and importance reorder relevant matches but never admit irrelevant text; hydration rechecks lifecycle', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner();
    const source = await f.message(a, 'I prefer tea');
    const extracted = await f.uow.run(a, async (tx) => {
      const m = await tx.memory.create({ data: { userId: a.userId } });
      await appendVersion(
        tx,
        a.userId,
        m.id,
        {
          type: 'PREFERENCE',
          content: 'I prefer tea',
          aiImportance: 1,
          confidence: 1,
          validFrom: null,
          validUntil: null,
        },
        'AI_EXTRACTION',
        { kind: 'USER_MESSAGE', messageId: source.id },
      );
      return m;
    });
    const manual = await f.mem.create(
      a,
      { type: 'PREFERENCE', content: 'I prefer tea', userImportance: 5 },
      randomUUID(),
    );
    const irrelevant = await f.mem.create(
      a,
      { type: 'FACT', content: 'I enjoy astronomy', userImportance: 5 },
      randomUUID(),
    );
    await f.drain(a.userId);
    const result = await f.retrieval.retrieve(a, {
      query: 'chai',
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.equal(result.hits[0]!.sourceId, manual.id);
    assert.ok(result.hits.some((h) => h.sourceId === extracted.id));
    assert.ok(!result.hits.some((h) => h.sourceId === irrelevant.id));
    (f.provider as FakeEmbeddingProvider).handle = async (request) => {
      await f.mem.patch(
        a,
        manual.id,
        { archived: true },
        String(manual.version),
      );
      return {
        model: request.model,
        dimensions: 1536,
        vector: fakeVector(request.input),
      };
    };
    const raced = await f.retrieval.retrieve(a, {
      query: 'tea',
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.ok(!raced.hits.some((h) => h.sourceId === manual.id));
  } finally {
    await f.close();
  }
});
