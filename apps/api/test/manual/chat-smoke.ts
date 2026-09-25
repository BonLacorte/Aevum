/** Explicit manual tooling, never discovered by the unit/integration test globs. */
import 'reflect-metadata';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { configureApp } from '../../src/configure-app';
import { PrismaService } from '../../src/database/prisma.service';
import { hash, token } from '../../src/http/crypto';
import { AI_PROVIDER } from '../../src/generation/ai-provider';
import { FakeAIProvider } from '../fake-ai-provider';
import type { GenerationEvent } from '../../src/generation/contracts';
import { MEMORY_ENV, readMemoryEnvironment } from '../../src/memory/config';

config({ quiet: true });
const mode = process.argv[2];
assert.ok(
  mode === '--live' || mode === '--browser',
  'Choose --live (paid OpenAI smoke) or --browser (local fake only).',
);
const databaseUrl = process.env.TEST_DATABASE_URL;
assert.ok(
  databaseUrl &&
    databaseUrl !== process.env.DATABASE_URL &&
    /^\/[a-z0-9_]+_test$/.test(new URL(databaseUrl).pathname),
  'A separate *_test database is required.',
);
if (mode === '--live')
  assert.ok(
    process.env.OPENAI_API_KEY?.trim(),
    'Configure the authorized server key before the explicit live smoke.',
  );
const environment = readEnvironment({
  ...process.env,
  DATABASE_URL: databaseUrl,
  NODE_ENV: 'test',
  OPENAI_API_KEY: mode === '--live' ? process.env.OPENAI_API_KEY : '',
  WEB_ORIGIN: 'http://localhost:3000',
  PUBLIC_API_URL: 'http://localhost:3001',
});
let app: INestApplication;
let db: PrismaService;
let userId: string | undefined;
let base = '';
let cookie = '';
let csrf = '';
const authFile = resolve('../../output/playwright/phase2-auth.json');
async function start(keyless = false) {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MEMORY_ENV)
    .useValue({
      ...readMemoryEnvironment({ NODE_ENV: 'test' }),
      enabled: false,
    })
    .overrideProvider(ENVIRONMENT)
    .useValue(
      keyless ? { ...environment, openaiApiKey: undefined } : environment,
    );
  if (mode === '--browser') {
    const fake = new FakeAIProvider();
    fake.scripts.push([
      {
        text: 'A calm place to think.\n\n| Step | Action |\n| --- | --- |\n| 1 | Pick one small task |\n| 2 | Take a short break |\n\n```text\nOne thing at a time.\n```\n',
      },
      { complete: {} },
    ]);
    builder.overrideProvider(AI_PROVIDER).useValue(fake);
  }
  app = (await builder.compile()).createNestApplication();
  // This explicit harness owns signal cleanup of its test fixtures.
  app.enableShutdownHooks = () => app;
  configureApp(app, environment);
  await app.listen(mode === '--browser' ? 3001 : 0, '127.0.0.1');
  db = app.get(PrismaService);
  base = await app.getUrl();
}
async function http(
  path: string,
  method = 'GET',
  body?: object,
  signal?: AbortSignal,
) {
  return fetch(`${base}/api/v1${path}`, {
    method,
    signal,
    headers: {
      Cookie: cookie,
      Origin: environment.webOrigin,
      'X-CSRF-Token': csrf,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
async function createSource(content: string) {
  const created = await http('/conversations', 'POST', {
    title: 'Phase 2 manual smoke',
  });
  assert.equal(created.status, 201);
  const c = (await created.json()) as { id: string };
  const response = await http(`/conversations/${c.id}/messages`, 'POST', {
    content,
  });
  assert.equal(response.status, 201);
  const m = (await response.json()) as { id: string };
  return { conversationId: c.id, userMessageId: m.id };
}
async function generate(
  source: { conversationId: string; userMessageId: string },
  cancel = false,
) {
  const controller = new AbortController();
  const response = await http(
    `/conversations/${source.conversationId}/generations`,
    'POST',
    { userMessageId: source.userMessageId },
    controller.signal,
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /x-ndjson/);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: GenerationEvent[] = [];
  let pending = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += decoder.decode(chunk.value, { stream: true });
    for (
      let end = pending.indexOf('\n');
      end >= 0;
      end = pending.indexOf('\n')
    ) {
      const event = JSON.parse(pending.slice(0, end)) as GenerationEvent;
      pending = pending.slice(end + 1);
      events.push(event);
      if (cancel && event.type === 'text_delta') {
        controller.abort();
        await reader.cancel().catch(() => {});
        return events;
      }
    }
  }
  assert.equal(
    events.at(-1)?.type,
    'completed',
    `Generation ended with ${events.at(-1)?.type}/${events.at(-1)?.code ?? 'none'}.`,
  );
  assert.ok(events.some((event) => event.type === 'text_delta'));
  return events;
}
async function cleanup() {
  if (db && userId) {
    const where = { userId };
    await db.idempotencyRecord.deleteMany({ where });
    await db.job.deleteMany({ where });
    await db.generationAttempt.deleteMany({ where });
    await db.message.deleteMany({ where });
    await db.conversation.deleteMany({ where });
    await db.session.deleteMany({ where });
    await db.user.delete({ where: { id: userId } });
    userId = undefined;
  }
  if (mode === '--browser') await rm(authFile, { force: true });
  await app?.close();
}
async function main() {
  await start();
  const user = await db.user.create({
    data: {
      email: `${randomUUID()}@example.test`,
      displayName: 'Phase 2 tester',
      timezone: 'UTC',
      locale: 'en-US',
    },
  });
  userId = user.id;
  const raw = token();
  cookie = `aevum_session=${raw}`;
  await db.session.create({
    data: {
      userId,
      tokenHash: hash(raw),
      expiresAt: new Date(Date.now() + 3600000),
      absoluteExpiresAt: new Date(Date.now() + 3600000),
    },
  });
  const csrfResponse = await http('/auth/csrf');
  assert.equal(csrfResponse.status, 200);
  csrf = ((await csrfResponse.json()) as { csrfToken: string }).csrfToken;
  if (mode === '--browser') {
    await mkdir(resolve('../../output/playwright'), { recursive: true });
    await writeFile(
      authFile,
      JSON.stringify({
        cookies: [
          {
            name: 'aevum_session',
            value: raw,
            domain: 'localhost',
            path: '/',
            expires: Math.floor(Date.now() / 1000) + 3600,
            httpOnly: true,
            secure: false,
            sameSite: 'Lax',
          },
        ],
        origins: [],
      }),
    );
    console.log(
      'Fake-provider browser fixture ready on localhost:3001; temporary auth state saved in ignored output/playwright. Press Enter to clean up and stop.',
    );
    await new Promise<void>((done) => {
      process.once('SIGINT', done);
      process.once('SIGTERM', done);
      process.stdin.once('data', () => {
        process.stdin.pause();
        done();
      });
      process.stdin.resume();
    });
    return;
  }
  const source = await createSource(
    'This is a non-sensitive connectivity test. Reply with one short sentence about taking a peaceful walk.',
  );
  const events = await generate(source);
  const saved = await db.generationAttempt.findUniqueOrThrow({
    where: { id: events[0]!.generationAttemptId },
  });
  assert.equal(saved.status, 'COMPLETED');
  assert.ok(saved.assistantMessageId);
  assert.ok(saved.inputTokens && saved.outputTokens && saved.totalTokens);
  assert.equal(saved.promptVersion, 'conversation-v1');
  const history = await http(
    `/conversations/${source.conversationId}/messages`,
  );
  assert.equal(history.status, 200);
  const historyBody = (await history.json()) as { data: { role: string }[] };
  assert.deepEqual(
    historyBody.data.map((message) => message.role),
    ['USER', 'ASSISTANT'],
  );
  assert.ok(!JSON.stringify(events).includes(environment.openaiApiKey!));
  console.log(
    JSON.stringify({
      check: 'live_stream_persistence_history_usage',
      status: 'passed',
      model: saved.model,
      inputTokens: saved.inputTokens,
      outputTokens: saved.outputTokens,
      totalTokens: saved.totalTokens,
      reasoningTokens: saved.reasoningTokens,
    }),
  );
  const cancelledSource = await createSource(
    'For a non-sensitive streaming cancellation test, give 80 short numbered suggestions for organizing a desk.',
  );
  const partial = await generate(cancelledSource, true);
  let cancelled = false;
  for (let tries = 0; tries < 80; tries++) {
    const attempt = await db.generationAttempt.findUniqueOrThrow({
      where: { id: partial[0]!.generationAttemptId },
    });
    if (attempt.status !== 'GENERATING') {
      assert.equal(attempt.status, 'CANCELLED');
      cancelled = true;
      break;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.ok(cancelled);
  assert.equal(
    await db.message.count({
      where: {
        conversationId: cancelledSource.conversationId,
        role: 'ASSISTANT',
      },
    }),
    0,
  );
  const retry = await generate(cancelledSource);
  assert.notEqual(
    retry[0]!.generationAttemptId,
    partial[0]!.generationAttemptId,
  );
  assert.equal(
    await db.message.count({
      where: { conversationId: cancelledSource.conversationId, role: 'USER' },
    }),
    1,
  );
  console.log(
    JSON.stringify({
      check: 'live_cancel_and_explicit_retry',
      status: 'passed',
    }),
  );
  await app.close();
  await start(true);
  assert.equal((await http('/health')).status, 200);
  assert.equal((await http('/users/me')).status, 200);
  const keyless = await createSource('Non-sensitive keyless check.');
  const unavailable = await http(
    `/conversations/${keyless.conversationId}/generations`,
    'POST',
    { userMessageId: keyless.userMessageId },
  );
  assert.equal(unavailable.status, 503);
  assert.equal(
    ((await unavailable.json()) as { code: string }).code,
    'AI_PROVIDER_UNAVAILABLE',
  );
  console.log(
    JSON.stringify({
      check: 'keyless_restart_non_ai_available',
      status: 'passed',
    }),
  );
}
void main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'Manual smoke failed.',
    );
    process.exitCode = 1;
  })
  .finally(cleanup);
