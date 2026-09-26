import { config } from 'dotenv';
import pg from 'pg';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
config({ quiet: true });
const original = process.env.TEST_DATABASE_URL;
assert.ok(
  original &&
    original !== process.env.DATABASE_URL &&
    /^\/[a-z0-9_]+_test$/.test(new URL(original).pathname),
);
const migrations = readdirSync('prisma/migrations')
  .filter((n) => /^\d+_/.test(n))
  .sort();
const adminUrl = new URL(original);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.href });
await admin.connect();
const stamp = Date.now();
function prisma(args, url) {
  const result = spawnSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', ...args],
    { env: { ...process.env, DATABASE_URL: url }, stdio: 'inherit' },
  );
  assert.equal(result.status, 0, `Prisma ${args[0]} failed`);
}
try {
  for (const mode of ['fresh', 'upgrade']) {
    const name = `aevum_rag_${mode}_${stamp}_test`;
    assert.match(name, /^aevum_rag_(fresh|upgrade)_\d+_test$/);
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(original);
    url.pathname = `/${name}`;
    const db = new pg.Client({ connectionString: url.href });
    await db.connect();
    try {
      if (mode === 'upgrade') {
        for (const migration of migrations.filter(
          (m) => m < '20260926000000',
        )) {
          await db.query(
            readFileSync(
              `prisma/migrations/${migration}/migration.sql`,
              'utf8',
            ),
          );
          prisma(['migrate', 'resolve', '--applied', migration], url.href);
        }
        const user = '01992000-0000-7000-8000-000000000001';
        const conversation = '01992000-0000-7000-8000-000000000002';
        await db.query(
          "INSERT INTO users(id,email,version,updated_at) VALUES($1,'search-upgrade@example.test',4,now())",
          [user],
        );
        await db.query(
          "INSERT INTO conversations(id,user_id,title,next_message_sequence,updated_at) VALUES($1,$2,'Synthetic upgrade',5,now())",
          [conversation, user],
        );
        for (const [index, status] of [
          'PENDING',
          'PROCESSING',
          'COMPLETED',
          'FAILED',
        ].entries()) {
          const message = `01992000-0000-7000-8000-00000000001${index}`;
          const job = `01992000-0000-7000-8000-00000000002${index}`;
          await db.query(
            "INSERT INTO messages(id,user_id,conversation_id,role,content,sequence) VALUES($1,$2,$3,'USER','Synthetic historical source',$4)",
            [message, user, conversation, index + 1],
          );
          await db.query(
            `INSERT INTO jobs(id,user_id,status,source_message_id,prompt_version,reconciliation_prompt_version,model,source_timezone,source_locale,attempt_count,max_attempts,locked_at,lock_expires_at,lease_token,updated_at) VALUES($1,$2,$3,$4,'memory-extraction-v1','memory-reconciliation-v1','fake-model','UTC','en-US',$5,3,CASE WHEN $3::job_status='PROCESSING' THEN now() END,CASE WHEN $3::job_status='PROCESSING' THEN now()+interval '1 minute' END,CASE WHEN $3::job_status='PROCESSING' THEN $1::uuid END,now())`,
            [
              job,
              user,
              status,
              message,
              status === 'PENDING' ? 0 : status === 'FAILED' ? 3 : 1,
            ],
          );
        }
        // Preserve a supported active Memory and its immutable history across the upgrade.
        await db.query('BEGIN');
        await db.query(
          "INSERT INTO memories(id,user_id,updated_at) VALUES('01992000-0000-7000-8000-000000000030',$1,now())",
          [user],
        );
        await db.query(
          "INSERT INTO memory_versions(id,user_id,memory_id,version,type,content,normalized_content,content_hash,ai_importance,confidence,author_kind) VALUES('01992000-0000-7000-8000-000000000031',$1,'01992000-0000-7000-8000-000000000030',1,'FACT','Synthetic fixture','synthetic fixture',repeat('a',64),3,1,'USER_CREATED')",
          [user],
        );
        await db.query(
          "INSERT INTO memory_provenance(id,user_id,memory_version_id,origin_kind) VALUES('01992000-0000-7000-8000-000000000032',$1,'01992000-0000-7000-8000-000000000031','USER_CREATED')",
          [user],
        );
        await db.query(
          "UPDATE memories SET active_version_id='01992000-0000-7000-8000-000000000031' WHERE id='01992000-0000-7000-8000-000000000030'",
        );
        await db.query('COMMIT');
      }
      if (
        mode === 'upgrade' &&
        !(
          await db.query(
            "SELECT 1 FROM information_schema.tables WHERE table_name='generation_evidence'",
          )
        ).rowCount
      ) {
        await db.query(
          "INSERT INTO search_documents(id,user_id,memory_id,memory_version_id,searchable_text,content_hash,index_version,source_created_at,updated_at) VALUES('01992000-0000-7000-8000-000000000040','01992000-0000-7000-8000-000000000001','01992000-0000-7000-8000-000000000030','01992000-0000-7000-8000-000000000031','Synthetic fixture',repeat('a',64),'search-document-v1',now(),now())",
        );
        await db.query(
          "INSERT INTO generation_attempts(id,user_id,conversation_id,user_message_id,status,provider,model,prompt_version,deadline_at,completed_at,updated_at) VALUES('01992000-0000-7000-8000-000000000050','01992000-0000-7000-8000-000000000001','01992000-0000-7000-8000-000000000002','01992000-0000-7000-8000-000000000010','COMPLETED','fake','fake','conversation-v1',now()+interval '2 minutes',now(),now())",
        );
      }
      prisma(['migrate', 'deploy'], url.href);
      if (
        mode === 'upgrade' &&
        !(
          await db.query(
            "SELECT 1 FROM information_schema.tables WHERE table_name='generation_evidence'",
          )
        ).rowCount
      ) {
        await db.query(
          "INSERT INTO search_documents(id,user_id,memory_id,memory_version_id,searchable_text,content_hash,index_version,source_created_at,updated_at) VALUES('01992000-0000-7000-8000-000000000040','01992000-0000-7000-8000-000000000001','01992000-0000-7000-8000-000000000030','01992000-0000-7000-8000-000000000031','Synthetic fixture',repeat('a',64),'search-document-v1',now(),now())",
        );
        await db.query(
          "INSERT INTO generation_attempts(id,user_id,conversation_id,user_message_id,status,provider,model,prompt_version,deadline_at,completed_at,updated_at) VALUES('01992000-0000-7000-8000-000000000050','01992000-0000-7000-8000-000000000001','01992000-0000-7000-8000-000000000002','01992000-0000-7000-8000-000000000010','COMPLETED','fake','fake','conversation-v1',now()+interval '2 minutes',now(),now())",
        );
      }
      prisma(['migrate', 'deploy'], url.href);
      prisma(['migrate', 'status'], url.href);
      prisma(
        [
          'migrate',
          'diff',
          '--from-config-datasource',
          '--to-schema',
          'prisma/schema.prisma',
          '--exit-code',
        ],
        url.href,
      );
      const indexes = await db.query(
        "SELECT indexname,indexdef FROM pg_indexes WHERE tablename='search_documents'",
      );
      assert.ok(
        indexes.rows.some(
          (r) =>
            r.indexname === 'search_documents_fts_idx' &&
            r.indexdef.includes('USING gin'),
        ),
      );
      assert.ok(
        indexes.rows.some(
          (r) =>
            r.indexname === 'search_documents_embedding_hnsw_idx' &&
            r.indexdef.includes('vector_cosine_ops') &&
            r.indexdef.includes('WHERE'),
        ),
      );
      const constraints = await db.query(
        "SELECT conname FROM pg_constraint WHERE conname IN ('search_document_source','search_document_values','search_document_embedding','jobs_typed_shape','jobs_values','jobs_lease_shape')",
      );
      assert.equal(constraints.rowCount, 6);
      const vector = await db.query(
        "SELECT format_type(a.atttypid,a.atttypmod) AS type FROM pg_attribute a WHERE a.attrelid='search_documents'::regclass AND a.attname='embedding'",
      );
      assert.equal(vector.rows[0].type, 'vector(1536)');
      assert.equal(
        (await db.query('SELECT count(*)::int AS n FROM search_documents'))
          .rows[0].n,
        mode === 'upgrade' ? 1 : 0,
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM pg_constraint WHERE conname IN ('generation_context_shape','generation_evidence_source_shape','generation_evidence_bounds')",
          )
        ).rows[0].n,
        3,
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM pg_trigger WHERE tgname='generation_evidence_guard' AND NOT tgisinternal",
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (await db.query('SELECT count(*)::int n FROM generation_evidence'))
          .rows[0].n,
        0,
      );
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM generation_attempts WHERE context_prepared_at IS NOT NULL OR prepared_evidence_count IS NOT NULL OR retrieval_status IS NOT NULL',
          )
        ).rows[0].n,
        0,
      );
      if (mode === 'upgrade') {
        assert.equal(
          (await db.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n,
          4,
        );
        assert.equal(
          (await db.query('SELECT count(*)::int AS n FROM memory_versions'))
            .rows[0].n,
          1,
        );
        assert.equal(
          (await db.query('SELECT version FROM users')).rows[0].version,
          4,
        );
      }
      console.log(
        JSON.stringify({
          validation: 'phase5-migration',
          mode,
          database: name,
          status: 'passed',
        }),
      );
    } finally {
      await db.end();
    }
    // Retain named, synthetic validation databases for inspection; never reset an existing DB.
  }
} finally {
  await admin.end();
}
