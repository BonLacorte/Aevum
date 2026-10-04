import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  journalAnchor,
  prepareJournalEvidence,
} from '../../src/generation/journal-evidence';
import {
  serializeEvidence,
  packEvidence,
} from '../../src/generation/personal-context';
import { serializeEvidence as previous } from '../../src/generation/personal-context-v2';
import { searchableJournal } from '../../src/search/text';
import {
  journalOversizeMarker,
  journalSkipValid,
} from '../../src/search/journal-embedding';
import { readSearchEnvironment } from '../../src/search/config';
import { journalSnippet } from '../../src/search/public-search';
import type { RetrievalHit } from '../../src/search/retrieval';
const hit: RetrievalHit = {
  sourceType: 'JOURNAL',
  sourceId: 'entry',
  sourceVersionId: 'version',
  journalMaterialRevision: 1,
  contentOrSnippet: '',
  truncated: false,
  retrievalChannels: ['LEXICAL'],
  rank: 1,
  fusedScore: 1,
  canonicalMetadata: {
    createdAt: '2026-01-01T00:00:00Z',
    tags: ['never supplied'],
  },
};
const source = (body: string) => ({
  title: null,
  body,
  entryDate: new Date('2026-01-01'),
});
test('Journal projection excludes metadata and safely derives visible Markdown', async () => {
  assert.equal(
    await searchableJournal({
      title: 'literal **title**',
      body: '**lavender** [walk](https://example.test)\n\n<script>bad</script>',
    }),
    'literal **title**\nlavender walk',
  );
  assert.equal(
    journalSnippet(
      'opening '.repeat(100) + 'lavender remembered',
      'lavender',
      40,
    ).includes('lavender'),
    true,
  );
});
test('Journal anchors compare exact normalized whole Unicode tokens and persist code-point offsets', async () => {
  const body = '😀 prefix **ＣＡＦÉ** and café';
  const a = await journalAnchor(body, 'ｃａｆé');
  assert.deepEqual(a, { start: 11, end: 15 });
  assert.equal(await journalAnchor('cafeteria café', 'cafe'), null);
  assert.equal(
    await journalAnchor('laven**der** &amp; \\*rose', 'lavender amp'),
    null,
  );
  assert.equal(
    await journalAnchor(
      '[link](https://secret.example/lavender)\n\n<script>lavender</script>',
      'lavender',
    ),
    null,
  );
});
test('Journal own caps prefer exact full bodies; excerpts are contiguous, bounded and cannot use title-only anchors', async () => {
  const full = await prepareJournalEvidence(
    hit,
    source('😀 **lavender**\nexact'),
    'lavender',
    'unknown-model',
  );
  assert.equal(full!.journalPartial, false);
  assert.equal(
    JSON.parse(full!.contentOrSnippet).body,
    '😀 **lavender**\nexact',
  );
  assert.ok(!serializeEvidence([full!]).includes('never supplied'));
  assert.ok(!serializeEvidence([full!]).includes('createdAt'));
  assert.ok(previous([full!]).includes('personal-context-v2'));
  const body = '😀 '.repeat(1500) + 'lavender ' + 'body '.repeat(1600);
  const partial = await prepareJournalEvidence(
    hit,
    source(body),
    'lavender',
    'unknown-model',
  );
  assert.equal(partial!.journalPartial, true);
  assert.equal(
    JSON.parse(partial!.contentOrSnippet).body,
    [...body]
      .slice(partial!.journalBodyStart!, partial!.journalBodyEnd!)
      .join(''),
  );
  assert.ok(JSON.parse(partial!.contentOrSnippet).body.includes('lavender'));
  assert.ok(Buffer.byteLength(serializeEvidence([partial!])) + 32 <= 3000);
  assert.equal(
    await prepareJournalEvidence(
      hit,
      { ...source(body), title: 'uniqueanchor' },
      'uniqueanchor',
      'unknown-model',
    ),
    null,
  );
  const base = {
    model: 'unknown-model',
    instructions: 'trusted',
    reasoning: 'none' as const,
    messages: [{ role: 'user' as const, content: 'lavender' }],
    maxOutputTokens: 100,
  };
  const packed = packEvidence(
    [full!],
    'thread',
    base,
    {
      retrievalStatus: 'COMPLETED',
      retrievalMode: 'LEXICAL_ONLY',
      retrievalReason: null,
    },
    10000,
    { items: 8, tokens: 10 },
  );
  assert.equal(packed.selected.length, 0);
});
test('Journal skip identity binds projection and every embedding eligibility input', () => {
  const env = readSearchEnvironment({
    NODE_ENV: 'test',
    AEVUM_SEARCH_DOCUMENT_TOKENS: '1',
  });
  const doc = {
    journalEntryId: 'entry',
    searchableText: 'lavender lavender lavender',
    contentHash: 'a'.repeat(64),
  };
  const marked = { ...doc, ...journalOversizeMarker(doc, env) };
  assert.ok(journalSkipValid(marked, env));
  for (const changed of [
    { documentTokens: 2 },
    { model: 'other' },
    { dimensions: 1 },
    { embeddingVersion: 'other' },
  ])
    assert.equal(journalSkipValid(marked, { ...env, ...changed }), false);
  assert.equal(
    journalSkipValid({ ...marked, contentHash: 'b'.repeat(64) }, env),
    false,
  );
});
