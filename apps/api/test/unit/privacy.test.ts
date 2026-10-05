import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import type { Request } from 'express';
import { EXPORT_FIELDS, EXPORT_ORDER } from '@aevum/shared';
import { ACCOUNT_TABLES, RESET_TABLES } from '../../src/privacy/inventory';
import { exportPage } from '../../src/privacy/export-records';
import { exportCsrf } from '../../src/privacy/form-csrf';
import { readPrivacyEnvironment } from '../../src/privacy/config';
test('privacy inventory exhausts every Prisma model, with no migration metadata', () => {
  const schema = readFileSync('prisma/schema.prisma', 'utf8');
  const tables = [...schema.matchAll(/model\s+\w+\s*\{([\s\S]*?)\n\}/g)].map(
    (m) => /@@map\("([^"]+)"\)/.exec(m[1]!)![1],
  );
  assert.deepEqual([...ACCOUNT_TABLES].sort(), tables.sort());
  assert.equal(RESET_TABLES.length, 17);
});
test('export queries select only allowlists, use bounded keysets and preserve private Journal processing exclusions', () => {
  for (const type of EXPORT_ORDER) {
    const q = exportPage(type, 'owner', null, 25);
    assert.ok(!q.text.includes('SELECT *'));
    assert.deepEqual(q.values, ['owner', 25]);
    assert.ok(q.text.includes('LIMIT $2'));
    assert.ok(!q.text.includes('OFFSET'));
  }
  assert.ok(!EXPORT_FIELDS.journal_entry.includes('materialRevision'));
  assert.ok(!EXPORT_FIELDS.journal_entry_version.includes('tagKeys'));
  assert.ok(!EXPORT_FIELDS.journal_entry_version.includes('materialRevision'));
  const q = exportPage(
    'message',
    'owner',
    ['convo', '9007199254740993', 'id'],
    25,
  );
  assert.deepEqual(q.values, ['owner', 'convo', '9007199254740993', 'id', 25]);
  assert.match(q.text, /e\.conversation_id,e\.sequence,e\.id/);
  assert.match(
    exportPage('generation_evidence', 'owner', null, 25).text,
    /journal_material_revision/,
  );
});
test('form CSRF accepts one string only, never URL tokens, duplicate fields or unknown fields', () => {
  const req = (body: unknown, query = {}, form = true) =>
    ({
      body,
      query,
      headers: { 'x-csrf-token': 'header' },
      is: (t: string) =>
        form
          ? t === 'application/x-www-form-urlencoded'
          : t === 'application/json',
    }) as unknown as Request;
  assert.equal(exportCsrf(req({ csrfToken: 'body' })), 'body');
  assert.equal(exportCsrf(req({}, {}, false)), 'header');
  for (const b of [
    {},
    { csrfToken: ['a', 'b'] },
    { csrfToken: 'x', extra: true },
  ])
    assert.throws(() => exportCsrf(req(b)));
  assert.throws(() => exportCsrf(req({ csrfToken: 'x' }, { csrfToken: 'x' })));
  assert.throws(() => exportCsrf(req({ csrfToken: 'x' }, {}, false)));
});
test('privacy defaults are server-bounded and reject malformed limits', () => {
  const e = readPrivacyEnvironment({});
  assert.equal(e.pageSize, 25);
  assert.equal(e.lifetimeMs, 300000);
  assert.equal(e.transactionMs, 60000);
  assert.equal(e.lockMs, 10000);
  assert.throws(() =>
    readPrivacyEnvironment({ AEVUM_EXPORT_PAGE_SIZE: '101' }),
  );
});
