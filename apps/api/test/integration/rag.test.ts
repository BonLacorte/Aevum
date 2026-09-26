import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { searchFixture } from '../search-fixture';
import { FakeAIProvider } from '../fake-ai-provider';
import { GenerationService } from '../../src/generation/generation.service';
import { EvidenceService } from '../../src/generation/evidence';
import type { GenerationEvent } from '../../src/generation/contracts';
import { evidenceHash } from '../../src/generation/personal-context';
import { appendVersion, addProvenance } from '../../src/memory/persistence';

async function fixture() {
  const fake = new FakeAIProvider();
  const f = await searchFixture(
    { unavailable: 'EMBEDDINGS_DISABLED' },
    undefined,
    fake,
  );
  const auth = await f.owner();
  const generation = f.app.get(GenerationService);
  async function run(
    text = 'synthetic lavender',
    action?: (e: GenerationEvent) => Promise<void>,
  ) {
    const m = await f.message(auth, text);
    const key = randomUUID();
    const admission = await generation.admit(auth, m.conversationId, m.id, key);
    const events: GenerationEvent[] = [];
    await generation.run(
      auth,
      admission,
      randomUUID(),
      new AbortController().signal,
      async (e) => {
        events.push(e);
        await action?.(e);
      },
    );
    return { m, key, admission, events };
  }
  return { ...f, auth, fake, generation, run };
}
test('RAG persists exact selected evidence; Sources survive correction with historical identity; privacy/replay never recreates evidence', async () => {
  const f = await fixture();
  try {
    const memory = await f.memory(f.auth, 'synthetic lavender preference');
    const historical = await f.message(
      f.auth,
      'synthetic lavender conversation',
    );
    await f.drain(f.auth.userId);
    const r = await f.run();
    assert.equal(r.events.at(-1)!.type, 'completed');
    const attempt = await f.db.generationAttempt.findUniqueOrThrow({
      where: { id: r.admission.attempt.id },
    });
    assert.equal(attempt.retrievalStatus, 'COMPLETED');
    assert.equal(attempt.retrievalMode, 'LEXICAL_ONLY');
    assert.equal(attempt.preparedEvidenceCount, 2);
    const rows = await f.db.generationEvidence.findMany({
      where: { generationAttemptId: attempt.id },
    });
    assert.ok(
      rows.every((row) => row.evidenceHash === evidenceHash(row.evidenceText)),
    );
    assert.ok(!rows.some((row) => row.messageId === r.m.id));
    const sources = await f.core.sources(f.auth, attempt.assistantMessageId!);
    assert.equal(sources.data.length, 2);
    const old = sources.data.find((s) => s.memoryId === memory.id)!;
    await f.mem.correct(
      f.auth,
      memory.id,
      { type: 'PREFERENCE', content: 'Updated preference' },
      randomUUID(),
      String(memory.version),
    );
    const updated = await f.core.sources(f.auth, attempt.assistantMessageId!);
    assert.equal(
      updated.data.find((s) => s.memoryId === memory.id)!.text,
      old.text,
    );
    assert.equal(
      updated.data.find((s) => s.memoryId === memory.id)!.historical,
      true,
    );
    const other = await f.owner();
    await assert.rejects(f.core.sources(other, attempt.assistantMessageId!));
    await f.core.deleteMessage(f.auth, historical.id);
    const current = await f.db.memory.findUniqueOrThrow({
      where: { id: memory.id },
    });
    await f.mem.remove(f.auth, memory.id, String(current.version));
    assert.equal(
      (await f.core.sources(f.auth, attempt.assistantMessageId!)).data.length,
      0,
    );
    assert.equal(
      (await f.core.listMessages(f.auth, r.m.conversationId, {})).data.find(
        (m) => m.id === attempt.assistantMessageId,
      )!.sourceCount,
      0,
    );
    assert.equal(
      (
        await f.db.generationAttempt.findUniqueOrThrow({
          where: { id: attempt.id },
        })
      ).preparedEvidenceCount,
      2,
    );
    const replay = await f.generation.admit(
      f.auth,
      r.m.conversationId,
      r.m.id,
      r.key,
    );
    await f.generation.run(
      f.auth,
      replay,
      randomUUID(),
      new AbortController().signal,
      async () => {},
    );
    assert.equal(f.fake.calls.length, 1);
    assert.equal(
      await f.db.generationEvidence.count({
        where: { generationAttemptId: attempt.id },
      }),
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
test('oversized query keeps complete Chat input with UNAVAILABLE; zero evidence succeeds; retrieval failure is truthful', async () => {
  const f = await fixture();
  try {
    const oversized = 'x'.repeat(2100);
    let calls = 0;
    const original = f.retrieval.retrieve.bind(f.retrieval);
    f.retrieval.retrieve = async (...args) => {
      calls++;
      return original(...args);
    };
    const r = await f.run(oversized);
    assert.equal(calls, 0);
    assert.equal(f.fake.calls[0]!.messages.at(-1)!.content, oversized);
    const a = await f.db.generationAttempt.findUniqueOrThrow({
      where: { id: r.admission.attempt.id },
    });
    assert.equal(a.retrievalReason, 'RETRIEVAL_QUERY_TOO_LARGE');
    assert.equal(a.retrievalStatus, 'UNAVAILABLE');
    assert.equal(a.preparedEvidenceCount, 0);
    const zero = await f.run('absentword');
    assert.equal(
      zero.events.find((e) => e.type === 'context')!.retrievalStatus,
      'COMPLETED',
    );
    assert.equal(
      zero.events.find((e) => e.type === 'context')!.preparedEvidenceCount,
      0,
    );
    f.retrieval.retrieve = async () => {
      throw new Error('private diagnostic');
    };
    const failed = await f.run();
    assert.equal(
      failed.events.find((e) => e.type === 'context')!.retrievalStatus,
      'UNAVAILABLE',
    );
    assert.ok(!JSON.stringify(failed.events).includes('private diagnostic'));
    assert.match(f.fake.calls.at(-1)!.instructions, /UNAVAILABLE \/ NONE/);
  } finally {
    await f.close();
  }
});
test('provider retries reuse frozen input; explicit Retry re-retrieves; pre-dispatch stale preparation is replaced once', async () => {
  const f = await fixture();
  try {
    await f.memory(f.auth, 'synthetic lavender preference');
    await f.drain(f.auth.userId);
    let retrievals = 0;
    const retrieve = f.retrieval.retrieve.bind(f.retrieval);
    f.retrieval.retrieve = async (...args) => {
      retrievals++;
      return retrieve(...args);
    };
    f.fake.scripts = [
      [{ failure: 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE', retryable: true }],
      [{ text: 'answer' }, { complete: {} }],
    ];
    await f.run();
    assert.equal(retrievals, 1);
    assert.deepEqual(f.fake.calls[0], f.fake.calls[1]);
    f.fake.scripts = [[{ failure: 'AI_STREAM_INTERRUPTED' }]];
    const failed = await f.run();
    const fresh = await f.generation.admit(
      f.auth,
      failed.m.conversationId,
      failed.m.id,
      randomUUID(),
    );
    await f.generation.run(
      f.auth,
      fresh,
      randomUUID(),
      new AbortController().signal,
      async () => {},
    );
    assert.equal(retrievals, 3);
    assert.notEqual(fresh.attempt.id, failed.admission.attempt.id);
    const evidence = f.app.get(EvidenceService),
      validate = evidence.validate.bind(evidence);
    let fences = 0;
    evidence.validate = async (...args) =>
      ++fences === 1 ? false : validate(...args);
    const prepared = await f.run();
    assert.equal(prepared.events.at(-1)!.type, 'completed');
    assert.equal(retrievals, 5);
    evidence.validate = validate;
  } finally {
    await f.close();
  }
});
test('staleness after the context event permits only one unsent reprepare', async () => {
  for (const repeat of [false, true]) {
    const f = await fixture();
    try {
      await f.memory(f.auth, 'synthetic lavender preference');
      await f.drain(f.auth.userId);
      let contextEvents = 0;
      const r = await f.run(undefined, async (e) => {
        if (e.type !== 'context') return;
        contextEvents++;
        if (contextEvents === 1 || repeat)
          await f.db.generationEvidence.deleteMany({
            where: { generationAttemptId: e.generationAttemptId },
          });
      });
      assert.equal(contextEvents, 2);
      assert.equal(r.events.at(-1)!.type, repeat ? 'failed' : 'completed');
      assert.equal(f.fake.calls.length, repeat ? 0 : 1);
      if (repeat) assert.equal(r.events.at(-1)!.code, 'AI_CONTEXT_CHANGED');
    } finally {
      await f.close();
    }
  }
});
test('correction/archive/supersession and missing original manifest forbid final persistence; importance changes do not', async () => {
  for (const action of [
    'correct',
    'archive',
    'supersede',
    'missing',
    'importance',
  ]) {
    const f = await fixture();
    try {
      const memory = await f.memory(f.auth, 'synthetic lavender preference');
      await f.drain(f.auth.userId);
      const r = await f.run(undefined, async (e) => {
        if (e.type !== 'text_delta') return;
        if (action === 'correct')
          await f.mem.correct(
            f.auth,
            memory.id,
            { type: 'PREFERENCE', content: 'changed' },
            randomUUID(),
            String(memory.version),
          );
        else if (action === 'missing')
          await f.db.generationEvidence.deleteMany({
            where: { generationAttemptId: e.generationAttemptId },
          });
        else
          await f.uow.run(f.auth, (tx) =>
            tx.memory.update({
              where: { id: memory.id },
              data:
                action === 'importance'
                  ? { userImportance: 5 }
                  : {
                      status: action === 'archive' ? 'ARCHIVED' : 'SUPERSEDED',
                    },
            }),
          );
      });
      assert.equal(
        r.events.at(-1)!.type,
        action === 'importance' ? 'completed' : 'generated_but_not_saved',
        action,
      );
      if (action !== 'importance')
        assert.equal(r.events.at(-1)!.code, 'AI_CONTEXT_CHANGED');
    } finally {
      await f.close();
    }
  }
});
test('source privacy deletion aborts in-flight generation; deleting Assistant removes snapshots but keeps no-Regenerate marker', async () => {
  const f = await fixture();
  try {
    const source = await f.message(f.auth, 'synthetic lavender conversation');
    await f.drain(f.auth.userId);
    const cancelled = await f.run(undefined, async (e) => {
      if (e.type === 'text_delta')
        await f.core.deleteMessage(f.auth, source.id);
    });
    assert.equal(cancelled.events.at(-1)!.code, 'AI_CONTEXT_CHANGED');
    assert.equal(cancelled.events.at(-1)!.type, 'failed');
    await f.memory(f.auth, 'synthetic lavender preference');
    await f.drain(f.auth.userId);
    const r = await f.run();
    const id = r.events.at(-1)!.assistantMessageId!;
    await f.core.deleteMessage(f.auth, id);
    assert.equal(
      await f.db.generationEvidence.count({
        where: { generationAttemptId: r.admission.attempt.id },
      }),
      0,
    );
    assert.equal(
      (
        await f.db.generationAttempt.findUniqueOrThrow({
          where: { id: r.admission.attempt.id },
        })
      ).status,
      'COMPLETED',
    );
    await assert.rejects(
      f.generation.admit(f.auth, r.m.conversationId, r.m.id, randomUUID()),
    );
  } finally {
    await f.close();
  }
});
test('typed storage rejects foreign owners, assistant evidence, duplicate sources, mutation, bad hashes and hard bounds', async () => {
  const f = await fixture();
  try {
    const source = await f.message(f.auth, 'synthetic lavender source');
    const current = await f.message(f.auth, 'query');
    const a = await f.generation.admit(
      f.auth,
      current.conversationId,
      current.id,
      randomUUID(),
    );
    const data = {
      userId: f.auth.userId,
      generationAttemptId: a.attempt.id,
      ordinal: 1,
      evidenceLabel: 'E1',
      messageId: source.id,
      sourceMessageRole: 'USER' as const,
      evidenceText: 'logical evidence',
      evidenceHash: evidenceHash('logical evidence'),
      retrievalChannels: ['LEXICAL' as const],
      sourceCreatedAt: new Date(),
    };
    const row = await f.db.generationEvidence.create({ data });
    await assert.rejects(
      f.db.generationEvidence.create({
        data: { ...data, ordinal: 2, evidenceLabel: 'E2' },
      }),
    );
    await assert.rejects(
      f.db.generationEvidence.update({
        where: { id: row.id },
        data: { evidenceText: 'changed' },
      }),
    );
    await assert.rejects(f.db.message.delete({ where: { id: source.id } }));
    await f.db.generationEvidence.delete({ where: { id: row.id } });
    for (const patch of [
      { ordinal: 51, evidenceLabel: 'E51' },
      { ordinal: 2, evidenceLabel: 'E1' },
      { evidenceHash: 'a'.repeat(64) },
      { lexicalScore: 2 },
      { retrievalChannels: [] },
      {
        evidenceText: 'x'.repeat(65537),
        evidenceHash: evidenceHash('x'.repeat(65537)),
      },
      { sourceMessageRole: 'ASSISTANT' as const },
    ])
      await assert.rejects(
        f.db.generationEvidence.create({ data: { ...data, ...patch } }),
      );
    const other = await f.owner();
    await assert.rejects(
      f.db.generationEvidence.create({
        data: { ...data, userId: other.userId },
      }),
    );
    await assert.rejects(
      f.db.generationAttempt.update({
        where: { id: a.attempt.id },
        data: { preparedEvidenceCount: 51 },
      }),
    );
    const text = 'x'.repeat(65536);
    for (let i = 1; i <= 17; i++) {
      const msg = await f.db.message.create({
        data: {
          userId: f.auth.userId,
          conversationId: source.conversationId,
          role: 'USER',
          content: 'fixture',
          sequence: i + 1,
        },
      });
      const insert = f.db.generationEvidence.create({
        data: {
          ...data,
          messageId: msg.id,
          ordinal: i,
          evidenceLabel: `E${i}`,
          evidenceText: text,
          evidenceHash: evidenceHash(text),
        },
      });
      if (i <= 16) await insert;
      else await assert.rejects(insert);
    }
    assert.equal(
      await f.db.generationEvidence.count({
        where: { generationAttemptId: a.attempt.id },
      }),
      16,
    );
  } finally {
    await f.close();
  }
});
test('no eligible ACTIVE Memories is successful lexical-only; unexpected missing vector coverage degrades', async () => {
  const f = await fixture();
  try {
    f.env.unavailable = undefined;
    let r = await f.run();
    assert.equal(
      r.events.find((e) => e.type === 'context')!.retrievalStatus,
      'COMPLETED',
    );
    const memory = await f.memory(f.auth, 'synthetic lavender preference');
    // Canonical existence is checked even before an index projection exists.
    r = await f.run();
    assert.equal(
      r.events.find((e) => e.type === 'context')!.retrievalStatus,
      'DEGRADED',
    );
    await f.uow.run(f.auth, (tx) =>
      tx.memory.update({
        where: { id: memory.id },
        data: { status: 'ARCHIVED' },
      }),
    );
    r = await f.run();
    assert.equal(
      r.events.find((e) => e.type === 'context')!.retrievalStatus,
      'COMPLETED',
    );
  } finally {
    await f.close();
  }
});

test('unsupported historical versions and last-source Memory deletion remove response evidence; supported versions survive', async () => {
  const f = await fixture();
  try {
    const source = await f.message(f.auth, 'synthetic lavender source');
    const memory = await f.uow.run(f.auth, async (tx) => {
      const m = await tx.memory.create({ data: { userId: f.auth.userId } });
      await appendVersion(
        tx,
        f.auth.userId,
        m.id,
        {
          type: 'PREFERENCE',
          content: 'synthetic lavender preference',
          aiImportance: 3,
          confidence: 1,
          validFrom: null,
          validUntil: null,
        },
        'AI_EXTRACTION',
        { kind: 'USER_MESSAGE', messageId: source.id },
      );
      return m;
    });
    await f.drain(f.auth.userId);
    const r = await f.run();
    const assistant = r.events.at(-1)!.assistantMessageId!;
    await f.mem.correct(
      f.auth,
      memory.id,
      { type: 'PREFERENCE', content: 'new manually corrected preference' },
      randomUUID(),
      String(memory.version),
    );
    assert.ok(
      (await f.core.sources(f.auth, assistant)).data.some(
        (s) => s.memoryId === memory.id && s.historical,
      ),
    );
    await f.core.deleteMessage(f.auth, source.id);
    assert.equal((await f.core.sources(f.auth, assistant)).data.length, 0);
    assert.equal(
      await f.db.memoryVersion.count({ where: { memoryId: memory.id } }),
      1,
    );
    assert.ok(await f.db.memory.findUnique({ where: { id: memory.id } }));
    const secondSource = await f.message(
      f.auth,
      'synthetic lavender other source',
    );
    const second = await f.uow.run(f.auth, async (tx) => {
      const m = await tx.memory.create({ data: { userId: f.auth.userId } });
      await appendVersion(
        tx,
        f.auth.userId,
        m.id,
        {
          type: 'PREFERENCE',
          content: 'synthetic lavender preference',
          aiImportance: 3,
          confidence: 1,
          validFrom: null,
          validUntil: null,
        },
        'AI_EXTRACTION',
        { kind: 'USER_MESSAGE', messageId: secondSource.id },
      );
      return m;
    });
    await f.drain(f.auth.userId);
    const completed = await f.run();
    await f.core.deleteConversation(f.auth, secondSource.conversationId, '1');
    assert.equal(
      await f.db.memory.findUnique({ where: { id: second.id } }),
      null,
    );
    const surviving = (
      await f.core.sources(f.auth, completed.events.at(-1)!.assistantMessageId!)
    ).data;
    assert.ok(
      surviving.every(
        (s) => s.memoryId !== second.id && s.messageId !== secondSource.id,
      ),
    );
    // The prior query is independent surviving USER evidence; privacy pruning must retain it.
    assert.ok(surviving.some((s) => s.messageId === r.m.id));
  } finally {
    await f.close();
  }
});
test('additional supporting provenance does not invalidate an eligible unchanged Memory', async () => {
  const f = await fixture();
  try {
    const memory = await f.memory(f.auth, 'synthetic lavender preference');
    const support = await f.message(f.auth, 'new supporting source');
    await f.drain(f.auth.userId);
    const r = await f.run(undefined, async (e) => {
      if (e.type === 'text_delta')
        await f.uow.run(f.auth, (tx) =>
          addProvenance(tx, f.auth.userId, memory.activeVersion.id, {
            kind: 'USER_MESSAGE',
            messageId: support.id,
          }),
        );
    });
    assert.equal(r.events.at(-1)!.type, 'completed');
  } finally {
    await f.close();
  }
});
test('stale context during an internal provider retry fails without replacement or another provider request', async () => {
  const f = await fixture();
  try {
    const m = await f.memory(f.auth, 'synthetic lavender preference');
    await f.drain(f.auth.userId);
    const original = f.fake.streamConversation.bind(f.fake);
    f.fake.streamConversation = async function* (request, signal) {
      try {
        yield* original(request, signal);
      } finally {
        await f.uow.run(f.auth, (tx) =>
          tx.memory.update({
            where: { id: m.id },
            data: { status: 'ARCHIVED' },
          }),
        );
      }
    };
    f.fake.scripts = [
      [{ failure: 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE', retryable: true }],
    ];
    const r = await f.run();
    assert.equal(r.events.at(-1)!.code, 'AI_CONTEXT_CHANGED');
    assert.equal(f.fake.calls.length, 1);
    assert.equal(
      await f.db.generationEvidence.count({
        where: { generationAttemptId: r.admission.attempt.id },
      }),
      1,
    );
  } finally {
    await f.close();
  }
});
test('complete output followed by privacy deletion is visibly unsaved and never committed', async () => {
  const f = await fixture();
  try {
    const m = await f.memory(f.auth, 'synthetic lavender preference');
    await f.drain(f.auth.userId);
    const original = f.fake.streamConversation.bind(f.fake);
    f.fake.streamConversation = async function* (request, signal) {
      try {
        yield* original(request, signal);
      } finally {
        await f.mem.remove(f.auth, m.id, String(m.version));
      }
    };
    const r = await f.run();
    assert.equal(r.events.at(-1)!.type, 'generated_but_not_saved');
    assert.equal(r.events.at(-1)!.code, 'AI_CONTEXT_CHANGED');
    assert.equal(
      await f.db.message.count({
        where: { conversationId: r.m.conversationId, role: 'ASSISTANT' },
      }),
      0,
    );
  } finally {
    await f.close();
  }
});
