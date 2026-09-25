import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchableMarkdown, textHash } from '../../src/search/text';
import { readSearchEnvironment } from '../../src/search/config';
import {
  OpenAIEmbeddingProvider,
  vectorLiteral,
} from '../../src/search/provider';
import { fakeVector } from '../fake-embedding-provider';
import { metadataMultiplier } from '../../src/search/retrieval';
test('AST projection preserves visible Markdown without URLs, raw HTML, or fetching', async () => {
  const text = await searchableMarkdown(
    '# Heading\n\n**Bold** [label](https://secret.example) ![alt](https://image.example)\n\n| A | B |\n| - | - |\n| tea | code |\n\n```js\nconst x = 1\n```\n\n<script>privateHtml()</script>\n\n[ref]: https://definition.example',
  );
  assert.match(text, /Heading Bold label alt/);
  assert.match(text, /A B tea code/);
  assert.match(text, /const x = 1/);
  assert.doesNotMatch(text, /https|privateHtml|script/);
  assert.equal(await searchableMarkdown('<div>HTML only</div>'), '');
  assert.notEqual(textHash('Tea'), textHash('tea'));
  assert.notEqual(textHash(' tea'), textHash('tea'));
});
test('embedding configuration is disabled by default and never silently changes dimensions', () => {
  assert.equal(readSearchEnvironment({}).unavailable, 'EMBEDDINGS_DISABLED');
  assert.equal(
    readSearchEnvironment({ AEVUM_EMBEDDING_ENABLED: 'true' }).unavailable,
    'EMBEDDING_KEY_MISSING',
  );
  assert.equal(
    readSearchEnvironment({
      AEVUM_EMBEDDING_ENABLED: 'true',
      AEVUM_EMBEDDING_DIMENSIONS: '3072',
      OPENAI_API_KEY: 'fake',
    }).unavailable,
    'EMBEDDING_CONFIGURATION_INVALID',
  );
  assert.throws(() => vectorLiteral([1]));
  assert.throws(() => vectorLiteral(Array(1536).fill(0)));
  assert.throws(() => vectorLiteral(Array(1536).fill(NaN)));
});
test('embedding adapter uses only the approved request and disables automatic retries', async () => {
  const env = {
    ...readSearchEnvironment({}),
    unavailable: undefined,
    key: 'offline-placeholder',
  };
  let calls = 0;
  const provider = new OpenAIEmbeddingProvider(env, async (_url, init) => {
    calls++;
    assert.deepEqual(JSON.parse(String(init?.body)), {
      input: 'tea',
      model: env.model,
      dimensions: 1536,
      encoding_format: 'float',
    });
    return new Response(
      JSON.stringify({
        model: env.model,
        data: [{ index: 0, embedding: fakeVector('tea') }],
        usage: { prompt_tokens: 1, total_tokens: 1 },
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  });
  assert.equal(
    (
      await provider.embed(
        { input: 'tea', model: env.model, dimensions: 1536 },
        new AbortController().signal,
      )
    ).vector.length,
    1536,
  );
  assert.equal(calls, 1);
  const failed = new OpenAIEmbeddingProvider(env, async () => {
    calls++;
    return new Response('private payload', { status: 500 });
  });
  await assert.rejects(
    () =>
      failed.embed(
        { input: 'private text', model: env.model, dimensions: 1536 },
        new AbortController().signal,
      ),
    /EMBEDDING_PROVIDER_FAILED/,
  );
  assert.equal(calls, 2);
});
test('metadata boosts are bounded and use the supplied canonical timestamp', () => {
  const now = Date.now();
  assert.ok(metadataMultiplier(true, true, 5, new Date(now), now) <= 1.25);
  assert.ok(
    metadataMultiplier(false, false, 1, new Date(now), now) >
      metadataMultiplier(false, false, 1, new Date(0), now),
  );
});
