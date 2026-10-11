import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

const url = new URL(process.env.TEST_DATABASE_URL);
assert.match(url.pathname, /^\/aevum_set24_(populated|restore)_\d+_test$/);
const db = new pg.Client({
  connectionString: url.href,
  statement_timeout: 15000,
});
await db.connect();
const reports = [];
try {
  await db.query('BEGIN'); // Synthetic scale fixture is rolled back after measurement.
  const user = randomUUID(),
    conversation = randomUUID();
  await db.query('INSERT INTO users(id,email,updated_at) VALUES($1,$2,now())', [
    user,
    'performance-' + user + '@example.test',
  ]);
  await db.query(
    'INSERT INTO conversations(id,user_id,next_message_sequence,updated_at) VALUES($1,$2,10001,now())',
    [conversation, user],
  );
  for (const size of [100, 10000]) {
    await db.query(
      `INSERT INTO messages(id,user_id,conversation_id,role,content,sequence)
      SELECT gen_random_uuid(),$1,$2,'USER','Synthetic lavender message',n FROM generate_series($3::int,$4::int) n`,
      [user, conversation, size === 100 ? 1 : 101, size],
    );
    await db.query(
      `INSERT INTO search_documents(id,user_id,message_id,searchable_text,content_hash,index_version,source_created_at,updated_at)
       SELECT gen_random_uuid(),user_id,id,content,$2,'search-document-v1',created_at,now()
       FROM messages WHERE user_id=$1 AND sequence >= $3
       ON CONFLICT (user_id,message_id) DO NOTHING`,
      [
        user,
        createHash('sha256').update('Synthetic lavender message').digest('hex'),
        size === 100 ? 1 : 101,
      ],
    );
    const queries = {
      messagePage: [
        'SELECT id,sequence,content FROM messages WHERE user_id=$1 AND conversation_id=$2 AND sequence>50 ORDER BY sequence LIMIT 21',
        [user, conversation],
      ],
      conversationPage: [
        'SELECT id,title,last_activity_at FROM conversations WHERE user_id=$1 ORDER BY last_activity_at DESC,id DESC LIMIT 21',
        [user],
      ],
      messageExport: [
        'SELECT id,content FROM messages WHERE user_id=$1 ORDER BY id LIMIT 25',
        [user],
      ],
      lexicalCandidates: [
        "SELECT id FROM search_documents WHERE user_id=$1 AND to_tsvector('simple',searchable_text) @@ websearch_to_tsquery('simple','lavender') LIMIT 50",
        [user],
      ],
    };
    for (const [name, [sql, values]] of Object.entries(queries)) {
      const start = performance.now();
      const plan = await db.query(
        'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql,
        values,
      );
      const safePlan = JSON.parse(
        JSON.stringify(plan.rows).replace(
          /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
          '<synthetic-id>',
        ),
      );
      const rows = await db.query(sql, values);
      if (name === 'lexicalCandidates') assert.equal(rows.rowCount, 50);
      assert.ok(
        rows.rowCount <=
          (name === 'lexicalCandidates'
            ? 50
            : name === 'messageExport'
              ? 25
              : 21),
      );
      reports.push({
        size,
        name,
        returned: rows.rowCount,
        elapsedMs: Math.round(performance.now() - start),
        plan: safePlan,
      });
    }
  }
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
const output = resolve('../../output/playwright/set24');
mkdirSync(output, { recursive: true });
writeFileSync(
  resolve(output, 'query-plans.json'),
  JSON.stringify({ noSlaClaim: true, reports }, null, 2),
);
console.log(
  'Synthetic 100/10000-row pagination/export/candidate plan checks passed; fixture rolled back.',
);
import { performance } from 'node:perf_hooks';
