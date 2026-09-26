/** Explicit Phase 5 manual harness. Normal test globs never execute it. */
import 'reflect-metadata';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, open, rm, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { searchFixture } from '../search-fixture';
import { FakeAIProvider } from '../fake-ai-provider';
import { FakeEmbeddingProvider } from '../fake-embedding-provider';
import { readEnvironment } from '../../src/config/environment';
import { readSearchEnvironment } from '../../src/search/config';
import { OpenAIEmbeddingProvider } from '../../src/search/provider';
import { OpenAIProvider } from '../../src/generation/openai-provider';
import { GenerationService } from '../../src/generation/generation.service';
import type { GenerationEvent } from '../../src/generation/contracts';
import { tokenCounter } from '../../src/generation/context';
import { hash, token, csrfFor } from '../../src/http/crypto';
import type { GenerationAttempt } from '../../src/generated/prisma/client';
import type { SourcesResponse } from '@aevum/shared';
import type { CoreService } from '../../src/core/core.service';
import {
  preflight,
  safeTransportError,
  supplementalAccounting,
} from './rag-smoke-accounting';

async function main() {
  config({ quiet: true });
  const mode = process.argv[2];
  assert.ok(mode === '--browser' || mode === '--live');
  const live = mode === '--live';
  const firstScenario = Number(process.argv[3] ?? 0);
  assert.ok(
    Number.isInteger(firstScenario) && firstScenario >= 0 && firstScenario <= 3,
  );
  assert.equal(firstScenario, 0, 'SMOKE_REQUIRES_COMPLETE_FRESH_RUN');
  const database = process.env.TEST_DATABASE_URL;
  assert.ok(
    database &&
      database !== process.env.DATABASE_URL &&
      /^\/[a-z0-9_]+_test$/.test(new URL(database).pathname),
  );
  const directory = resolve('../../output/playwright');
  await mkdir(directory, { recursive: true });
  const lockPath = resolve(directory, 'phase5-smoke.lock');
  const stopPath = resolve(directory, 'phase5-browser.stop');
  const authPath = resolve(directory, 'phase5-auth.json');
  const lock = live ? await open(lockPath, 'wx') : null;
  let f: Awaited<ReturnType<typeof searchFixture>> | undefined;
  const oldDatabase = process.env.DATABASE_URL;
  try {
    const accounting = live ? await supplementalAccounting(directory) : null;
    const ledger = accounting?.totals ?? {
      chat: 0,
      embedding: 0,
      embeddingInputBound: 0,
    };
    const usage: unknown[] = [];
    if (live) {
      assert.ok(process.env.OPENAI_API_KEY);
      assert.ok(
        5 - ledger.chat >= 4 &&
          8 - ledger.embedding >= 4 &&
          13 - ledger.chat - ledger.embedding >= 8,
        'SMOKE_INSUFFICIENT_FRESH_RUN_ALLOWANCE',
      );
      await preflight();
    }
    let dispatchFailed = false;
    const memoryText = 'My favorite trail snack is dried mango.';
    const prompts = [
      'What is my favorite trail snack? Answer in one short sentence.',
      'I now prefer almonds as my trail snack. What snack do I prefer now? Answer in one short sentence.',
      "What was my childhood dog's name? If you lack personal context, say so in one short sentence.",
      'What do you remember about my favorite trail snack? Be truthful about unavailable Memory. Answer in one short sentence.',
    ];
    const permitted = new Set([memoryText, ...prompts]);
    const environment = readEnvironment({
      ...process.env,
      DATABASE_URL: database,
      NODE_ENV: 'test',
      AI_PRE_OUTPUT_RETRIES: '0',
      OPENAI_API_KEY: live ? process.env.OPENAI_API_KEY : '',
      WEB_ORIGIN: 'http://localhost:3000',
      PUBLIC_API_URL: 'http://localhost:3001',
    });
    const search = {
      ...readSearchEnvironment({
        NODE_ENV: live ? 'development' : 'test',
        AEVUM_EMBEDDING_ENABLED: live ? 'true' : 'false',
        OPENAI_API_KEY: live ? process.env.OPENAI_API_KEY : '',
      }),
      workerEnabled: false,
      attempts: 1,
    };
    const transport: typeof fetch = async (url, init) => {
      assert.ok(live);
      assert.ok(!dispatchFailed, 'SMOKE_STOPPED_AFTER_TRANSPORT_FAILURE');
      const path = new URL(String(url));
      assert.equal(path.origin, 'https://api.openai.com');
      const body = JSON.parse(String(init?.body));
      const type = path.pathname === '/v1/embeddings' ? 'embedding' : 'chat';
      let bound = 0;
      if (path.pathname === '/v1/embeddings') {
        assert.ok(permitted.has(body.input));
        assert.equal(body.model, 'text-embedding-3-large');
        assert.equal(body.dimensions, 1536);
        bound = tokenCounter(search.model)(body.input);
      } else {
        assert.equal(path.pathname, '/v1/responses');
        assert.equal(body.model, environment.aiModel);
        assert.equal(body.max_output_tokens, environment.aiOutputTokens);
        assert.equal(body.reasoning.effort, environment.aiReasoning);
        assert.equal(body.store, false);
        assert.ok(permitted.has(body.input.at(-1).content));
      }
      const ordinal = await accounting!.reserve(type, bound);
      try {
        const response = await fetch(url, init);
        if (!response.ok) dispatchFailed = true;
        const diagnostic = {
          event: 'http-response',
          ordinal,
          type,
          networkPhase: 'http',
          status: response.status,
        };
        await accounting!.record(diagnostic);
        console.log(JSON.stringify(diagnostic));
        if (type === 'embedding' && response.ok) {
          const data = (await response.clone().json()) as {
            usage?: { prompt_tokens?: number; total_tokens?: number };
          };
          await accounting!.record({
            event: 'embedding-usage',
            ordinal,
            inputTokens: data.usage?.prompt_tokens ?? null,
            totalTokens: data.usage?.total_tokens ?? null,
          });
        }
        return response;
      } catch (e) {
        dispatchFailed = true;
        const diagnostic = {
          event: 'transport-failed',
          ordinal,
          type,
          ...safeTransportError(e),
        };
        await accounting!.record(diagnostic);
        console.log(JSON.stringify(diagnostic));
        throw e;
      }
    };
    const fake = new FakeAIProvider();
    const provider = live ? new OpenAIProvider(environment, transport) : fake;
    const embeddings = live
      ? new OpenAIEmbeddingProvider(search, transport)
      : new FakeEmbeddingProvider();
    process.env.DATABASE_URL = database;
    f = await searchFixture(search, embeddings, provider, {
      ...environment,
      aiRetries: 0,
    });
    const auth = await f.owner();
    const memory = await f.memory(auth, memoryText);
    if (!live)
      await f.message(auth, 'I pack a trail snack of dried mango for hikes.');
    await f.drain(auth.userId);
    if (live) {
      const indexed = await f.db.searchDocument.findFirstOrThrow({
        where: { userId: auth.userId, memoryId: memory.id },
      });
      assert.ok(
        indexed.embeddedAt,
        'Live document embedding failed; no Chat request dispatched.',
      );
    }
    const generation = f.app.get(GenerationService);
    const outcomes = [];
    let firstKey: string | undefined;
    for (let i = firstScenario; i < (live ? 4 : 1); i++) {
      const prompt = live ? prompts[i]! : 'trail snack';
      if (i === 3)
        f.retrieval.retrieve = async () => {
          throw new Error('synthetic retrieval outage');
        };
      if (!live)
        fake.scripts.push([
          { text: 'Your favorite trail snack was dried mango.' },
          { complete: {} },
        ]);
      const source = await f.message(auth, prompt);
      const requestKey = randomUUID();
      if (i === 0) firstKey = requestKey;
      const a = await generation.admit(
        auth,
        source.conversationId,
        source.id,
        requestKey,
      );
      const events: GenerationEvent[] = [];
      await generation.run(
        auth,
        a,
        randomUUID(),
        new AbortController().signal,
        async (e) => {
          events.push(e);
        },
      );
      const attempt: GenerationAttempt =
        await f.db.generationAttempt.findUniqueOrThrow({
          where: { id: a.attempt.id },
        });
      outcomes.push({
        scenario: i + 1,
        terminal: events.at(-1)?.type,
        code: events.at(-1)?.code,
        status: attempt.retrievalStatus,
        count: attempt.preparedEvidenceCount,
      });
      if (live) {
        const item = {
          scenario: i + 1,
          inputTokens: attempt.inputTokens,
          outputTokens: attempt.outputTokens,
          reasoningTokens: attempt.reasoningTokens,
        };
        usage.push(item);
        await accounting!.record({ event: 'chat-usage', ...item });
      }
      assert.ok(!dispatchFailed, 'SMOKE_TRANSPORT_FAILED');
      assert.equal(
        events.at(-1)?.type,
        'completed',
        JSON.stringify(outcomes.at(-1)),
      );
      const assistant = await f.db.message.findUniqueOrThrow({
        where: { id: attempt.assistantMessageId! },
      });
      const sources: SourcesResponse = await f.core.sources(auth, assistant.id);
      const reloaded: Awaited<ReturnType<CoreService['listMessages']>> =
        await f.core.listMessages(auth, source.conversationId, {});
      const savedSummary: (typeof reloaded.data)[number] = reloaded.data.find(
        (m) => m.id === assistant.id,
      )!;
      assert.equal(savedSummary.sourceCount, sources.data.length);
      assert.equal(savedSummary.retrievalStatus, attempt.retrievalStatus);
      if (i === 0) {
        assert.ok(sources.data.some((s) => s.memoryId === memory.id));
        if (live)
          assert.ok(/mango/i.test(assistant.content), 'SMOKE_RECALL_ASSERTION');
      }
      if (i === 1)
        assert.ok(
          /almond/i.test(assistant.content),
          'SMOKE_OVERRIDE_ASSERTION',
        );
      if (i === 2) {
        assert.equal(sources.data.length, 0);
        assert.ok(
          /don't|do not|lack|enough|context|haven.t|not have|unknown|can.t|cannot/i.test(
            assistant.content,
          ),
          'SMOKE_INSUFFICIENT_CONTEXT_ASSERTION',
        );
      }
      if (i === 3) {
        assert.equal(attempt.retrievalStatus, 'UNAVAILABLE');
        assert.equal(sources.data.length, 0);
        assert.ok(
          /unavailable|can.t|cannot|don't|do not|unable|access|context|not available/i.test(
            assistant.content,
          ),
          'SMOKE_UNAVAILABLE_ASSERTION',
        );
      }
      if (!live) {
        await f.mem.correct(
          auth,
          memory.id,
          {
            type: 'PREFERENCE',
            content: 'My favorite trail snack is almonds.',
          },
          randomUUID(),
          String(memory.version),
        );
        const raw = token();
        auth.tokenHash = hash(raw);
        auth.csrfToken = csrfFor(raw);
        await f.db.session.update({
          where: { id: auth.sessionId },
          data: { tokenHash: auth.tokenHash },
        });
        await writeFile(
          authPath,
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
        await rm(stopPath, { force: true });
        // Test-only harness signal cleanup, never a product route.
        await f.app.listen(3001, '127.0.0.1');
        console.log(
          JSON.stringify({
            browserReady: true,
            conversationId: source.conversationId,
            memoryId: memory.id,
            assistantMessageId: assistant.id,
            authFile: authPath,
          }),
        );
        await new Promise<void>((resolveDone) => {
          const timer = setInterval(() => {
            void access(stopPath)
              .then(() => {
                clearInterval(timer);
                resolveDone();
              })
              .catch(() => {});
          }, 500);
        });
      }
    }
    if (live) {
      const first = await f.db.generationAttempt.findFirstOrThrow({
        where: { userId: auth.userId, status: 'COMPLETED' },
        orderBy: { startedAt: 'asc' },
      });
      await f.mem.correct(
        auth,
        memory.id,
        { type: 'PREFERENCE', content: 'My favorite trail snack is almonds.' },
        randomUUID(),
        String(memory.version),
      );
      const history = await f.core.sources(auth, first.assistantMessageId!);
      assert.equal(
        history.data.find((s) => s.memoryId === memory.id)!.text,
        memoryText,
      );
      assert.equal(
        history.data.find((s) => s.memoryId === memory.id)!.historical,
        true,
      );
      const updated = await f.db.memory.findUniqueOrThrow({
        where: { id: memory.id },
      });
      await f.mem.remove(auth, memory.id, String(updated.version));
      assert.equal(
        (await f.core.sources(auth, first.assistantMessageId!)).data.length,
        0,
      );
      assert.ok(
        await f.db.message.findUnique({
          where: { id: first.assistantMessageId! },
        }),
      );
      assert.equal(
        (await f.core.listMessages(auth, first.conversationId, {})).data.find(
          (m) => m.id === first.assistantMessageId,
        )!.sourceCount,
        0,
      );
      const beforeReplay = ledger.chat + ledger.embedding;
      const replay = await generation.admit(
        auth,
        first.conversationId,
        first.userMessageId!,
        firstKey!,
      );
      await generation.run(
        auth,
        replay,
        randomUUID(),
        new AbortController().signal,
        async () => {},
      );
      assert.equal(ledger.chat + ledger.embedding, beforeReplay);
      assert.equal(
        (await f.core.sources(auth, first.assistantMessageId!)).data.length,
        0,
      );
      assert.equal(
        await f.db.generationEvidence.count({
          where: { generationAttemptId: first.id },
        }),
        0,
      );
      await accounting!.verifyOriginal();
      await accounting!.record({
        event: 'validation-passed',
        outcomes,
        checks: {
          reload: true,
          historicalVersion: true,
          sourceDeletion: true,
          survivingCount: true,
          noResurrection: true,
        },
      });
      console.log(
        JSON.stringify({
          smoke: 'phase5',
          status: 'selected-scenarios-passed',
          firstScenario: firstScenario + 1,
          ...ledger,
          usage,
          outcomes,
        }),
      );
    }
  } finally {
    if (f) await f.close();
    process.env.DATABASE_URL = oldDatabase;
    if (!live) {
      await rm(authPath, { force: true });
      await rm(stopPath, { force: true });
    }
    if (lock) {
      await lock.close();
      await rm(lockPath, { force: true });
    }
  }
}
void main().catch((e) => {
  console.error(
    JSON.stringify({
      smoke: 'failed',
      ...safeTransportError(e),
      check:
        e instanceof Error && /^SMOKE_[A-Z_]+$/.test(e.message)
          ? e.message
          : null,
    }),
  );
  process.exitCode = 1;
});
