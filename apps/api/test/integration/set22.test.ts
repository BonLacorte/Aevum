import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { searchFixture } from '../search-fixture';
import { FakeEmbeddingProvider, fakeVector } from '../fake-embedding-provider';
import { FakeAIProvider, barrier } from '../fake-ai-provider';
import { JournalService } from '../../src/journal/service';
import { SurfacesService } from '../../src/surfaces/service';
import { PublicSearchService } from '../../src/search/public-search';
import { SearchMaintenance } from '../../src/search/maintenance';
import { GenerationService } from '../../src/generation/generation.service';
import type { GenerationEvent } from '../../src/generation/contracts';
import { journalSkipConfigHash } from '../../src/search/journal-embedding';
import { CursorService } from '../../src/core/cursor.service';
const signal = () => new AbortController().signal;

test('Set22 Journal indexing is atomic, typed, current-material-only; tags/date edits reuse exact vectors', async () => {
  const fake = new FakeEmbeddingProvider(),
    f = await searchFixture({}, fake);
  try {
    const a = await f.owner(),
      b = await f.owner(),
      j = f.app.get(JournalService);
    const e = await j.create(
      a,
      {
        title: 'Cycling',
        body: '**bicycle** memory',
        entryDate: '2020-01-01',
        tags: ['Private'],
      },
      randomUUID(),
    );
    assert.equal(
      await f.db.job.count({ where: { sourceJournalEntryId: e.id } }),
      2,
    );
    await f.drain(a.userId);
    const d = await f.db.searchDocument.findFirstOrThrow({
      where: { journalEntryId: e.id },
    });
    assert.equal(d.searchableText, 'Cycling\nbicycle memory');
    assert.equal(fake.calls.length, 1);
    await j.patch(a, e.id, { tags: ['Current'] }, '1');
    await f.drain(a.userId);
    assert.deepEqual(
      await f.db.searchDocument.findUniqueOrThrow({ where: { id: d.id } }),
      d,
    );
    const s = f.app.get(PublicSearchService);
    const found = await s.search(
      a,
      { q: 'bicycle', sourceTypes: 'JOURNAL' },
      signal(),
    );
    assert.deepEqual(found.data[0]!.tags, ['Current']);
    assert.equal(found.data[0]!.entryDate, '2020-01-01');
    assert.equal(
      (await s.search(b, { q: 'bicycle' }, signal())).data.length,
      0,
    );
    await j.patch(a, e.id, { entryDate: '2021-01-01' }, '2');
    assert.equal(
      (
        await f.retrieval.retrieve(a, {
          query: 'bicycle',
          purpose: 'PERSONAL_CONTEXT',
          sourceTypes: ['JOURNAL'],
        })
      ).hits.length,
      0,
    );
    await f.drain(a.userId);
    const next = await f.db.searchDocument.findUniqueOrThrow({
      where: { id: d.id },
    });
    assert.equal(next.revision, d.revision + 1n);
    assert.equal(next.embeddedContentHash, d.embeddedContentHash);
    assert.equal(
      fake.calls.filter((c) => c.input === d.searchableText).length,
      1,
    );
    assert.notEqual(next.journalEntryVersionId, d.journalEntryVersionId);
    await assert.rejects(
      f.db.searchDocument.update({
        where: { id: d.id },
        data: { journalMaterialRevision: 500 },
      }),
    );
    await assert.rejects(
      f.db.searchDocument.update({
        where: { id: d.id },
        data: { userId: b.userId },
      }),
    );
    await assert.rejects(
      f.db.searchDocument.update({
        where: { id: d.id },
        data: { embeddingSkipReason: 'INPUT_TOO_LARGE' },
      }),
    );
  } finally {
    await f.close();
  }
});
test('Set22 oversized Journal has durable expected lexical-only coverage, operator flags cannot override, configuration/content changes reevaluate', async () => {
  const fake = new FakeEmbeddingProvider(),
    f = await searchFixture({ documentTokens: 2 }, fake);
  try {
    const a = await f.owner(),
      j = f.app.get(JournalService),
      e = await j.create(
        a,
        { body: 'lavender '.repeat(100), entryDate: '2020-01-01' },
        randomUUID(),
      );
    await f.drain(a.userId);
    let d = await f.db.searchDocument.findFirstOrThrow({
      where: { journalEntryId: e.id },
    });
    assert.equal(d.embeddingSkipReason, 'INPUT_TOO_LARGE');
    assert.equal(d.embeddingSkipConfigHash, journalSkipConfigHash(f.env));
    assert.equal(fake.calls.length, 0);
    assert.equal(
      await f.db.job.count({
        where: { sourceJournalEntryId: e.id, type: 'GENERATE_EMBEDDING' },
      }),
      0,
    );
    const result = await f.app
      .get(PublicSearchService)
      .search(a, { q: 'lavender', sourceTypes: 'JOURNAL' }, signal());
    assert.equal(result.retrieval.status, 'COMPLETED');
    assert.equal(result.retrieval.mode, 'LEXICAL_ONLY');
    assert.equal(result.data.length, 1);
    const op = new SearchMaintenance(f.db, f.uow, f.indexer, f.env),
      opts = {
        mode: 'rebuild' as const,
        userId: a.userId,
        source: 'journal' as const,
        batchSize: 1,
        apply: true,
        retryFailed: true,
        regenerateEmbeddings: true,
      };
    await op.run(opts);
    await f.drain(a.userId);
    assert.equal(fake.calls.length, 0);
    await j.patch(a, e.id, { entryDate: '2022-02-02' }, '1');
    await f.drain(a.userId);
    d = await f.db.searchDocument.findFirstOrThrow({
      where: { journalEntryId: e.id },
    });
    assert.equal(d.embeddingSkipReason, 'INPUT_TOO_LARGE');
    f.env.documentTokens = 8000;
    await op.run({ ...opts, mode: 'backfill', regenerateEmbeddings: false });
    await f.drain(a.userId);
    d = await f.db.searchDocument.findFirstOrThrow({
      where: { journalEntryId: e.id },
    });
    assert.equal(d.embeddingSkipReason, null);
    assert.equal(d.embeddedContentHash, d.contentHash);
  } finally {
    await f.close();
  }
});
test('Set22 late embedding writes cannot survive Journal material edits or deletion', async () => {
  for (const remove of [false, true]) {
    const fake = new FakeEmbeddingProvider(),
      f = await searchFixture({}, fake);
    try {
      const a = await f.owner(),
        j = f.app.get(JournalService),
        e = await j.create(a, { body: 'cycling old' }, randomUUID());
      await f.worker.process((await f.worker.claim(a.userId))!);
      const job = (await f.worker.claim(a.userId))!,
        entered = barrier(),
        release = barrier();
      fake.handle = async (req) => {
        entered.release();
        await release.promise;
        return {
          vector: fakeVector(req.input),
          model: req.model,
          dimensions: 1536,
        };
      };
      const pending = f.worker.process(job);
      await entered.promise;
      if (remove) await j.remove(a, e.id, '1');
      else await j.patch(a, e.id, { body: 'new writing' }, '1');
      release.release();
      await pending;
      const doc = await f.db.searchDocument.findFirst({
        where: { journalEntryId: e.id },
      });
      assert.equal(doc?.embeddedAt ?? null, null);
      if (remove) assert.equal(doc, null);
    } finally {
      await f.close();
    }
  }
});
test('Set22 RAG preserves actual Journal version through tags-only edits and exact history through material changes and deletion', async () => {
  const chat = new FakeAIProvider(),
    f = await searchFixture(
      { unavailable: 'EMBEDDINGS_DISABLED' },
      undefined,
      chat,
    );
  try {
    const a = await f.owner(),
      j = f.app.get(JournalService),
      e = await j.create(
        a,
        {
          body: 'lavender **exact** 😀',
          entryDate: '2020-03-01',
          tags: ['secret-tag'],
        },
        randomUUID(),
      );
    await f.drain(a.userId);
    await j.patch(a, e.id, { tags: ['new-tag'] }, '1');
    const m = await f.message(a, 'lavender'),
      gen = f.app.get(GenerationService),
      key = randomUUID(),
      ad = await gen.admit(a, m.conversationId, m.id, key);
    await gen.run(a, ad, randomUUID(), signal(), async () => {});
    const attempt = await f.db.generationAttempt.findUniqueOrThrow({
      where: { id: ad.attempt.id },
    });
    assert.equal(attempt.status, 'COMPLETED');
    let sources = await f.core.sources(a, attempt.assistantMessageId!);
    const r = sources.data.find((s) => s.kind === 'JOURNAL')!;
    assert.ok(r);
    assert.equal(r.journalEntryVersionId, e.currentVersion.id);
    assert.equal(r.changedSinceResponse, false);
    assert.equal(r.journalSnapshot!.body, e.currentVersion.body);
    assert.equal(r.journalPartial, false);
    assert.ok(!JSON.stringify(chat.calls).includes('secret-tag'));
    assert.ok(!JSON.stringify(chat.calls).includes('new-tag'));
    await j.patch(a, e.id, { body: 'lavender changed' }, '2');
    sources = await f.core.sources(a, attempt.assistantMessageId!);
    assert.equal(sources.data[0]!.changedSinceResponse, true);
    assert.equal(sources.data[0]!.text, r.text);
    await gen.run(
      a,
      await gen.admit(a, m.conversationId, m.id, key),
      randomUUID(),
      signal(),
      async () => {},
    );
    assert.equal(chat.calls.length, 1);
    await j.remove(a, e.id, '3');
    assert.equal(
      (await f.core.sources(a, attempt.assistantMessageId!)).data.length,
      0,
    );
    assert.equal(
      await f.db.searchDocument.count({ where: { journalEntryId: e.id } }),
      0,
    );
    assert.equal(
      await f.db.job.count({ where: { sourceJournalEntryId: e.id } }),
      0,
    );
    assert.ok(
      await f.db.message.findUnique({
        where: { id: attempt.assistantMessageId! },
      }),
    );
  } finally {
    await f.close();
  }
});
test('Set22 tags-only generation races succeed while material edits and deletion cannot save stale output', async () => {
  for (const mode of ['tags', 'material', 'delete'] as const) {
    const f = await searchFixture({ unavailable: 'EMBEDDINGS_DISABLED' });
    try {
      const a = await f.owner(),
        j = f.app.get(JournalService),
        e = await j.create(a, { body: 'lavender exact' }, randomUUID());
      await f.drain(a.userId);
      const m = await f.message(a, 'lavender'),
        gen = f.app.get(GenerationService),
        ad = await gen.admit(a, m.conversationId, m.id, randomUUID()),
        events: GenerationEvent[] = [];
      await gen.run(a, ad, randomUUID(), signal(), async (event) => {
        events.push(event);
        if (event.type === 'text_delta') {
          if (mode === 'delete') await j.remove(a, e.id, '1');
          else
            await j.patch(
              a,
              e.id,
              mode === 'tags'
                ? { tags: ['updated'] }
                : { body: 'new unrelated' },
              '1',
            );
        }
      });
      assert.equal(events.at(-1)!.type === 'completed', mode === 'tags', mode);
      const attempt = await f.db.generationAttempt.findUniqueOrThrow({
        where: { id: ad.attempt.id },
      });
      assert.equal(!!attempt.assistantMessageId, mode === 'tags');
    } finally {
      await f.close();
    }
  }
});
test('Set22 Today and Timeline are canonical/provider-free with date precision, stable pagination and timezone binding', async () => {
  const f = await searchFixture();
  try {
    const a = await f.owner(),
      b = await f.owner(),
      j = f.app.get(JournalService),
      s = f.app.get(SurfacesService);
    for (const date of ['2020-01-01', '2021-02-02', '2022-03-03', '2023-04-04'])
      await j.create(
        a,
        { entryDate: date, body: '😀 **safe** '.repeat(60) },
        randomUUID(),
      );
    const today = await s.today(a);
    assert.equal(today.recentJournal.length, 3);
    assert.equal(today.recentJournal[0]!.entryDate, '2023-04-04');
    assert.equal([...today.recentJournal[0]!.preview].length, 300);
    assert.ok(!today.recentJournal[0]!.preview.includes('**'));
    assert.equal((await s.today(b)).recentJournal.length, 0);
    const one = await s.timeline(a, { limit: '1' });
    assert.equal(one.data[0]!.precision, 'DATE');
    assert.equal(one.data[0]!.occurredAt, null);
    assert.equal(one.data[0]!.entryDate, '2023-04-04');
    const next = await s.timeline(a, {
      limit: '1',
      cursor: one.page.nextCursor!,
    });
    assert.equal(next.data[0]!.entryDate, '2022-03-03');
    await assert.rejects(
      s.timeline(b, { limit: '1', cursor: one.page.nextCursor! }),
    );
    await assert.rejects(
      s.timeline(a, { limit: '2', cursor: one.page.nextCursor! }),
    );
    await f.db.user.update({
      where: { id: a.userId },
      data: { timezone: 'Asia/Manila' },
    });
    await assert.rejects(
      s.timeline(a, { limit: '1', cursor: one.page.nextCursor! }),
    );
    const old = f.app
      .get(CursorService)
      .encode(`${a.userId}:timeline:v1`, [
        '2020-01-01T00:00:00.000Z',
        'GOAL',
        randomUUID(),
        'CREATED',
      ]);
    await assert.rejects(s.timeline(a, { cursor: old }));
    assert.equal((f.provider as FakeEmbeddingProvider).calls.length, 0);
  } finally {
    await f.close();
  }
});
