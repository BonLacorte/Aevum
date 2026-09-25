import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMemoryEnvironment } from '../../src/memory/config';
import {
  dateBounds,
  relativeDate,
  validateCandidates,
  extractionSchema,
  hasSecret,
  normalized,
} from '../../src/memory/domain';
import { candidate } from '../fake-memory-provider';
const env = readMemoryEnvironment({ NODE_ENV: 'test' });
test('Memory configuration separates provider headroom and bounded candidate payloads', () => {
  assert.equal(env.outputTokens, 32768);
  assert.equal(env.candidates, 10);
  assert.equal(env.enabled, false);
  assert.equal(env.key, undefined);
  const schema = extractionSchema(env);
  assert.equal(schema.properties.candidates.maxItems, 10);
  assert.throws(() => readMemoryEnvironment({ AEVUM_MEMORY_LEASE_MS: '1000' }));
});
test('date-only inclusive bounds and timezone-aware relative dates', () => {
  assert.equal(
    dateBounds('2024-02-29', '2024-02-29').validFrom?.toISOString(),
    '2024-02-29T00:00:00.000Z',
  );
  assert.throws(() => dateBounds('2025-02-29', null));
  assert.throws(() => dateBounds('2025-03-01', '2025-02-28'));
  const time = new Date('2026-01-01T01:00:00Z');
  assert.equal(
    relativeDate('yesterday', time, 'America/Los_Angeles'),
    '2025-12-30',
  );
  assert.equal(relativeDate('today', time, 'Asia/Manila'), '2026-01-01');
  assert.equal(relativeDate('last spring', time, 'UTC'), null);
});
test('structured validation rejects unknown fields, invalid numbers, invented evidence and dates', () => {
  const validate = (c: unknown) =>
    validateCandidates(
      { candidates: [c] },
      'I like tea',
      new Date(),
      'UTC',
      env,
    );
  assert.equal(validate(candidate('I like tea')).length, 1);
  for (const c of [
    { ...candidate('I like tea'), extra: 1 },
    { ...candidate('I like tea'), confidence: NaN },
    { ...candidate('I like tea'), aiImportance: 6 },
    { ...candidate('I like tea'), sourceExcerpt: 'coffee' },
    { ...candidate('I like tea'), validFrom: '2025-01-01' },
  ])
    assert.throws(() => validate(c));
  assert.deepEqual(
    validateCandidates({ candidates: [] }, '', new Date(), 'UTC', env),
    [],
  );
});
test('source offsets use Unicode code points and cannot split or invent excerpts', () => {
  const c = { ...candidate('likes tea', 'tea'), sourceStart: 2, sourceEnd: 5 };
  assert.equal(
    validateCandidates({ candidates: [c] }, '😀 tea', new Date(), 'UTC', env)
      .length,
    1,
  );
  assert.throws(() =>
    validateCandidates(
      { candidates: [{ ...c, sourceStart: 3 }] },
      '😀 tea',
      new Date(),
      'UTC',
      env,
    ),
  );
});
test('relative dates are recomputed and meaningful clock precision is not coerced', () => {
  const c = {
    ...candidate('Started yesterday', 'yesterday'),
    validFrom: '2025-12-31',
    originalTemporalExpression: 'yesterday',
    resolvedTemporalValue: '2025-12-31',
  };
  assert.equal(
    validateCandidates(
      { candidates: [c] },
      'Started yesterday',
      new Date('2026-01-01T10:00:00Z'),
      'UTC',
      env,
    ).length,
    1,
  );
  assert.throws(() =>
    validateCandidates(
      { candidates: [{ ...c, resolvedTemporalValue: '2025-12-30' }] },
      'Started yesterday',
      new Date('2026-01-01T10:00:00Z'),
      'UTC',
      env,
    ),
  );
  assert.throws(() =>
    validateCandidates(
      {
        candidates: [
          {
            ...c,
            originalTemporalExpression: '2025-12-31 at 4pm',
            sourceExcerpt: null,
          },
        ],
      },
      'Started 2025-12-31 at 4pm',
      new Date(),
      'UTC',
      env,
    ),
  );
});
test('credential-bearing candidates are discarded; normalization retains negation', () => {
  const text = 'My password is not-a-real-test-secret';
  assert.ok(hasSecret(text));
  assert.deepEqual(
    validateCandidates(
      { candidates: [candidate(text)] },
      text,
      new Date(),
      'UTC',
      env,
    ),
    [],
  );
  assert.notEqual(normalized('I like tea'), normalized('I do not like tea'));
});
