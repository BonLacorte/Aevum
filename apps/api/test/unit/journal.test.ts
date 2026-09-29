import assert from 'node:assert/strict';
import { test } from 'node:test';
import { journalTags, journalTagKey } from '@aevum/shared';
import { fields, localDate } from '../../src/journal/contracts';
import { DtoPipe } from '../../src/http/validation';
import { JournalCreate, JournalPatch } from '../../src/journal/contracts';
test('Journal tags normalize comparison only, preserve first spelling and canonical set ordering', () => {
  assert.equal(journalTagKey('  ＴＥＡ\t time  '), 'tea time');
  assert.deepEqual(journalTags([' Tea ', 'TEA', 'coffee']), {
    tags: ['coffee', 'Tea'],
    tagKeys: ['coffee', 'tea'],
  });
  assert.deepEqual(
    journalTags(['coffee', 'Tea']),
    journalTags(['Tea', 'coffee']),
  );
  assert.notDeepEqual(journalTags(['TEA']), journalTags(['Tea']));
  assert.notEqual(journalTagKey('Straße'), journalTagKey('STRASSE'));
  assert.throws(() => journalTags(['😀'.repeat(51)]));
  assert.equal(journalTags(['😀'.repeat(50)]).tags.length, 1);
  assert.throws(() =>
    journalTags(Array.from({ length: 21 }, (_, i) => String(i))),
  );
  assert.throws(() => journalTags([' ']));
});
test('Journal text bounds count code points and retain accepted Markdown exactly', () => {
  const body = '\n **😀**  \n';
  assert.equal(fields({ body, title: '  ' }).body, body);
  assert.equal(fields({ body, title: '  ' }).title, null);
  assert.equal(fields({ body: '😀'.repeat(20000) }).body?.length, 40000);
  assert.throws(() => fields({ body: '😀'.repeat(20001) }));
  assert.throws(() => fields({ body: '\t \n' }));
  assert.throws(() => fields({ body: 'x', title: '😀'.repeat(201) }));
  assert.throws(() => fields({ entryDate: '2025-02-29' }));
  assert.throws(() => fields({ entryDate: '0000-01-01' }));
  assert.throws(() => fields({}));
  const pipe = new DtoPipe(JournalPatch);
  assert.throws(() => pipe.transform({ userId: 'x', body: 'x' }));
  assert.throws(() => pipe.transform({ tags: null }));
  assert.throws(() => new DtoPipe(JournalCreate).transform({ body: 13 }));
});
test('Journal defaults use profile calendar dates and preserve leap days', () => {
  const now = new Date('2026-01-01T01:00:00Z');
  assert.equal(
    localDate(now, 'America/Los_Angeles').toISOString().slice(0, 10),
    '2025-12-31',
  );
  assert.equal(
    localDate(now, 'Asia/Manila').toISOString().slice(0, 10),
    '2026-01-01',
  );
  assert.equal(
    fields({ entryDate: '2024-02-29' }).entryDate?.toISOString().slice(0, 10),
    '2024-02-29',
  );
});
