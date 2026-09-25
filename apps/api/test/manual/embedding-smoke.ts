/** Explicit, separately approved live smoke. Never included by test globs. */
import 'reflect-metadata';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, open, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tokenCounter } from '../../src/generation/context';
import { readSearchEnvironment } from '../../src/search/config';
import { OpenAIEmbeddingProvider } from '../../src/search/provider';
import { searchFixture } from '../search-fixture';

async function main() {
  assert.equal(
    process.argv[2],
    '--live',
    'Use explicit --live only after approval and automated validation.',
  );
  config({ quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(
    url &&
      url !== process.env.DATABASE_URL &&
      /^\/[a-z0-9_]+_test$/.test(new URL(url).pathname),
  );
  assert.ok(
    process.env.OPENAI_API_KEY?.trim(),
    'Saved server key is required.',
  );
  const directory = resolve('../../output/playwright');
  await mkdir(directory, { recursive: true });
  const lockPath = resolve(directory, 'phase4-embedding-smoke.lock');
  const budgetPath = resolve(directory, 'phase4-embedding-smoke-budget.json');
  const lock = await open(lockPath, 'wx');
  let fixture: Awaited<ReturnType<typeof searchFixture>> | undefined;
  const oldDatabase = process.env.DATABASE_URL;
  try {
    let budget = { requests: 0, inputTokens: 0 };
    try {
      budget = JSON.parse(await readFile(budgetPath, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const content = [
      'I prefer jasmine tea in the afternoon.',
      'I practice piano on Saturday mornings.',
      'I enjoy cycling in the countryside.',
    ];
    const correction = 'I prefer green tea in the afternoon.';
    const queries = [
      'What drink do I prefer in the afternoon?',
      'How do I replace a rocket turbopump?',
    ];
    const permitted = new Set([...content, correction, ...queries]);
    const env = {
      ...readSearchEnvironment({
        NODE_ENV: 'development',
        AEVUM_EMBEDDING_ENABLED: 'true',
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      }),
      workerEnabled: false,
      attempts: 1,
    };
    const count = tokenCounter(env.model);
    const provider = new OpenAIEmbeddingProvider(env, async (url, init) => {
      assert.equal(String(url), 'https://api.openai.com/v1/embeddings');
      const request = JSON.parse(String(init?.body)) as {
        input: string;
        model: string;
        dimensions: number;
      };
      assert.ok(permitted.has(request.input));
      assert.equal(request.model, 'text-embedding-3-large');
      assert.equal(request.dimensions, 1536);
      const tokens = count(request.input);
      assert.ok(
        tokens <= 256 &&
          budget.requests < 6 &&
          budget.inputTokens + tokens <= 1536,
        'Cumulative approved smoke budget exhausted.',
      );
      budget = {
        requests: budget.requests + 1,
        inputTokens: budget.inputTokens + tokens,
      };
      // Reserve before sending. Failures and uncertain requests consume the budget too.
      await writeFile(budgetPath, JSON.stringify(budget), { mode: 0o600 });
      return fetch(url, init);
    });
    process.env.DATABASE_URL = url;
    fixture = await searchFixture(env, provider);
    const auth = await fixture.owner();
    const memories = [];
    for (const text of content) memories.push(await fixture.memory(auth, text));
    await fixture.drain(auth.userId);
    assert.equal(
      await fixture.db.searchDocument.count({
        where: { userId: auth.userId, embeddedAt: { not: null } },
      }),
      3,
    );
    await fixture.mem.correct(
      auth,
      memories[0]!.id,
      { type: 'PREFERENCE', content: correction },
      randomUUID(),
      String(memories[0]!.version),
    );
    await fixture.drain(auth.userId);
    const result = await fixture.retrieval.retrieve(auth, {
      query: queries[0]!,
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.equal(result.mode, 'HYBRID');
    assert.equal(result.hits[0]?.sourceId, memories[0]!.id);
    const irrelevant = await fixture.retrieval.retrieve(auth, {
      query: queries[1]!,
      purpose: 'PERSONAL_CONTEXT',
    });
    assert.equal(irrelevant.mode, 'HYBRID');
    assert.equal(irrelevant.hits.length, 0);
    const { SearchMaintenance } =
      await import('../../src/search/maintenance.js');
    const maintenance = new SearchMaintenance(
      fixture.db,
      fixture.uow,
      fixture.indexer,
      fixture.env,
    );
    const before = budget.requests;
    await maintenance.run({
      mode: 'rebuild',
      userId: auth.userId,
      source: 'memory',
      batchSize: 10,
      apply: true,
      retryFailed: false,
      regenerateEmbeddings: false,
    });
    await fixture.drain(auth.userId);
    assert.equal(budget.requests, before);
    console.log(
      JSON.stringify({
        smoke: 'phase4-embeddings',
        status: 'passed',
        ...budget,
        inputTokensAreConservativeBound: true,
      }),
    );
  } finally {
    await fixture?.close();
    process.env.DATABASE_URL = oldDatabase;
    await lock.close();
    await rm(lockPath);
  }
}
void main().catch(() => {
  console.error(
    'Phase 4 embedding smoke failed; inspect sanitized Job codes and cumulative budget before any retry.',
  );
  process.exitCode = 1;
});
