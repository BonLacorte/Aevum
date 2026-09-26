import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DtoPipe } from '../../src/http/validation';
import {
  GoalCreate,
  GoalPatch,
  ProjectCreate,
  targetDate,
  validateText,
} from '../../src/goals-projects/contracts';

test('Goal target dates are calendar dates with explicit clearing and no timezone conversion', () => {
  for (const value of ['2024-02-29', '2000-02-29', '0099-01-01', '9999-12-31'])
    assert.equal(targetDate(value)?.toISOString().slice(0, 10), value);
  for (const value of [
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '0000-01-01',
    '2026-01-01T00:00:00Z',
    '2026-1-1',
    '',
  ])
    assert.throws(() => targetDate(value));
  assert.equal(targetDate(null), null);
  assert.equal(targetDate(undefined), undefined);
});
test('Goal/Project DTOs reject client ownership, null fields, coercion and unsupported lifecycle', () => {
  for (const body of [
    { title: 4 },
    { title: null },
    { description: null },
    { userId: 'forged' },
    { version: 1 },
    { status: 'PAUSED' },
    { completedAt: '2026-01-01' },
  ])
    assert.throws(() => new DtoPipe(GoalCreate).transform(body));
  for (const body of [
    { goalId: null },
    { goalId: 'invalid' },
    { targetDate: '2026-01-01' },
    { status: 'ABANDONED' },
  ])
    assert.throws(() => new DtoPipe(ProjectCreate).transform(body));
  assert.equal(
    new DtoPipe(GoalPatch).transform({ targetDate: null }).targetDate,
    null,
  );
});
test('Unicode character limits and empty PATCH are enforced without truncation', () => {
  assert.doesNotThrow(() =>
    validateText(
      {
        title: '\u2003' + '😀'.repeat(200) + '\u00a0',
        description: '😀'.repeat(20000),
      },
      true,
    ),
  );
  for (const body of [
    { title: '\u2003\u00a0' },
    { title: '😀'.repeat(201) },
    { title: 'ok', description: '😀'.repeat(20001) },
    {},
  ])
    assert.throws(() => validateText(body, true));
  assert.throws(() => validateText(new GoalPatch()));
  assert.doesNotThrow(() => validateText({ description: '' }));
});
