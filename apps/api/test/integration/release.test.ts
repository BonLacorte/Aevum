import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { searchFixture } from '../search-fixture';
import { LifecycleCoordinator } from '../../src/lifecycle/coordinator';
import { ExportService } from '../../src/privacy/export.service';
import { FakeAIProvider } from '../fake-ai-provider';
import { token, hash, csrfFor } from '../../src/http/crypto';
import { appendVersion, type MemoryOrigin } from '../../src/memory/persistence';

test('readiness is database-backed, public and sanitized; shutdown closes admission but preserves liveness', async () => {
  const f = await searchFixture();
  try {
    const http = f.app.getHttpServer();
    const ready = await request(http)
      .get('/api/v1/health/ready')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    assert.deepEqual(ready.body, { status: 'ready', service: 'aevum-api' });
    assert.match(String(ready.headers['x-request-id']), /^[a-f0-9-]{36}$/);
    assert.equal(ready.headers['x-frame-options'], 'DENY');
    const lifecycle = f.app.get(LifecycleCoordinator);
    await lifecycle.beginShutdown();
    await request(http).get('/api/v1/health/ready').expect(503);
    await request(http).get('/api/v1/health').expect(200);
    const closed = await request(http).get('/api/v1/users/me').expect(503);
    assert.equal(closed.body.code, 'SERVICE_UNAVAILABLE');
  } finally {
    await f.close();
  }
});

test('shutdown interrupts a stalled export without a completion marker', async () => {
  const f = await searchFixture();
  try {
    const auth = await f.owner();
    const events: string[] = [];
    let reached!: () => void;
    const started = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const exporting = f.app
      .get(ExportService)
      .stream(auth, new AbortController().signal, async (type) => {
        events.push(type);
        reached();
        await new Promise(() => {});
      });
    const rejected = assert.rejects(exporting);
    await started;
    await f.app.get(LifecycleCoordinator).beginShutdown();
    await rejected;
    assert.deepEqual(events, ['manifest']);
  } finally {
    await f.close();
  }
});

test('coordinated shutdown aborts an active HTTP Chat without persisting partial Assistant output', async () => {
  const fake = new FakeAIProvider();
  fake.scripts.push([
    { text: 'Synthetic partial' },
    { wait: new Promise(() => {}) },
    { complete: {} },
  ]);
  const f = await searchFixture({}, undefined, fake);
  try {
    const auth = await f.owner(),
      raw = token();
    await f.db.session.update({
      where: { id: auth.sessionId },
      data: { tokenHash: hash(raw) },
    });
    auth.tokenHash = hash(raw);
    const message = await f.message(auth, 'Synthetic shutdown request');
    const pending = request(f.app.getHttpServer())
      .post(`/api/v1/conversations/${message.conversationId}/generations`)
      .set('Cookie', 'aevum_session=' + raw)
      .set('Origin', 'http://localhost:3000')
      .set('X-CSRF-Token', csrfFor(raw))
      .set('Idempotency-Key', randomUUID())
      .send({ userMessageId: message.id })
      .then(
        (response) => response.text,
        () => 'STREAM_INTERRUPTED',
      );
    for (let i = 0; i < 200 && !fake.calls.length; i++)
      await new Promise((r) => setTimeout(r, 10));
    assert.equal(fake.calls.length, 1);
    await f.app.get(LifecycleCoordinator).beginShutdown();
    const response = await pending;
    assert.ok(!response.includes('"type":"completed"'));
    assert.equal(
      await f.db.message.count({
        where: { userId: auth.userId, role: 'ASSISTANT' },
      }),
      0,
    );
    assert.ok(fake.aborted > 0);
  } finally {
    await f.close();
  }
});

test('source deletion processes histories across batches without extra Memory version increments', async () => {
  const f = await searchFixture();
  try {
    const auth = await f.owner();
    const c = await f.core.createConversation(auth, {}, randomUUID());
    const source = await f.core.createMessage(
      auth,
      c.id,
      { content: 'Synthetic old support' },
      randomUUID(),
    );
    const m = await f.memory(auth, 'Synthetic authoritative correction');
    await f.uow.run(
      auth,
      async (tx) => {
        // The active user-created version survives; unsupported historical versions
        // are removed over multiple bounded pages in one transaction.
        const original = await tx.memoryVersion.findFirstOrThrow({
          where: { memoryId: m.id },
        });
        for (let i = 0; i < 105; i++) {
          await appendVersion(
            tx,
            auth.userId,
            m.id,
            {
              type: 'FACT',
              content: `Synthetic historical ${i}`,
              aiImportance: 3,
              confidence: 1,
              validFrom: null,
              validUntil: null,
            },
            'AI_EXTRACTION',
            { kind: 'USER_MESSAGE', messageId: source.id } as MemoryOrigin,
          );
        }
        await appendVersion(
          tx,
          auth.userId,
          m.id,
          {
            type: original.type,
            content: original.content,
            aiImportance: original.aiImportance,
            confidence: Number(original.confidence),
            validFrom: null,
            validUntil: null,
          },
          'USER_CORRECTION',
          { kind: 'USER_CORRECTION' } as MemoryOrigin,
        );
      },
      { transactionTimeoutMs: 60000 },
    );
    const before = await f.db.memory.findUniqueOrThrow({ where: { id: m.id } });
    await f.core.deleteConversation(auth, c.id, String(c.version));
    const after = await f.db.memory.findUniqueOrThrow({ where: { id: m.id } });
    assert.equal(after.version, before.version + 1);
    assert.equal(after.activeVersionId, before.activeVersionId);
    assert.equal(
      await f.db.memoryVersion.count({ where: { memoryId: m.id } }),
      2,
    );
    assert.equal(
      await f.db.memoryProvenance.count({
        where: { userId: auth.userId, messageId: source.id },
      }),
      0,
    );
  } finally {
    await f.close();
  }
});
