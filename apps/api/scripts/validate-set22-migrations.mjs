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
const id = (n) => `01993000-0000-7000-8000-${String(n).padStart(12, '0')}`;
async function fixture(db) {
  await db.query(
    "INSERT INTO users(id,email,version,updated_at) VALUES($1,'goals-upgrade@example.test',4,now())",
    [id(1)],
  );
  await db.query(
    "INSERT INTO conversations(id,user_id,title,next_message_sequence,updated_at) VALUES($1,$2,'Synthetic Phase 5',3,now())",
    [id(2), id(1)],
  );
  for (const [n, role] of [
    [3, 'USER'],
    [4, 'ASSISTANT'],
  ])
    await db.query(
      "INSERT INTO messages(id,user_id,conversation_id,role,content,sequence) VALUES($1,$2,$3,$4,'Synthetic historical content',$5)",
      [id(n), id(1), id(2), role, n - 2],
    );
  await db.query('BEGIN');
  await db.query(
    'INSERT INTO memories(id,user_id,updated_at) VALUES($1,$2,now())',
    [id(5), id(1)],
  );
  await db.query(
    "INSERT INTO memory_versions(id,user_id,memory_id,version,type,content,normalized_content,content_hash,ai_importance,confidence,author_kind) VALUES($1,$2,$3,1,'FACT','Synthetic fixture','synthetic fixture',repeat('a',64),3,1,'USER_CREATED')",
    [id(6), id(1), id(5)],
  );
  await db.query(
    "INSERT INTO memory_provenance(id,user_id,memory_version_id,origin_kind) VALUES($1,$2,$3,'USER_CREATED')",
    [id(7), id(1), id(6)],
  );
  await db.query('UPDATE memories SET active_version_id=$1 WHERE id=$2', [
    id(6),
    id(5),
  ]);
  await db.query('COMMIT');
  await db.query(
    "INSERT INTO search_documents(id,user_id,memory_id,memory_version_id,searchable_text,content_hash,index_version,source_created_at,updated_at) VALUES($1,$2,$3,$4,'Synthetic fixture',repeat('a',64),'search-document-v1',now(),now())",
    [id(8), id(1), id(5), id(6)],
  );
  await db.query(
    "INSERT INTO jobs(id,user_id,source_message_id,prompt_version,reconciliation_prompt_version,model,source_timezone,source_locale,updated_at) VALUES($1,$2,$3,'memory-extraction-v1','memory-reconciliation-v1','fake','UTC','en-US',now())",
    [id(9), id(1), id(3)],
  );
  await db.query(
    "INSERT INTO generation_attempts(id,user_id,conversation_id,user_message_id,provider,model,prompt_version,deadline_at,updated_at,context_assembly_version,context_prepared_at,prepared_evidence_count,retrieval_status,retrieval_mode) VALUES($1,$2,$3,$4,'fake','fake','conversation-v2',now()+interval '2 minutes',now(),'personal-context-v1',now(),1,'COMPLETED','LEXICAL_ONLY')",
    [id(10), id(1), id(2), id(3)],
  );
  await db.query(
    "INSERT INTO generation_evidence(id,user_id,generation_attempt_id,ordinal,evidence_label,memory_id,memory_version_id,evidence_text,evidence_hash,retrieval_channels,source_created_at) VALUES($1,$2,$3,1,'E1',$4,$5,'Synthetic evidence',encode(sha256(convert_to('Synthetic evidence','UTF8')),'hex'),ARRAY['LEXICAL']::evidence_channel[],now())",
    [id(11), id(1), id(10), id(5), id(6)],
  );
  await db.query(
    "UPDATE generation_attempts SET status='COMPLETED',completed_at=now(),assistant_message_id=$1 WHERE id=$2",
    [id(4), id(10)],
  );
  await db.query(
    "INSERT INTO idempotency_records(id,user_id,operation,key_hash,fingerprint,response,conversation_id,expires_at) VALUES($1,$2,'conversations:create',repeat('b',64),repeat('c',64),'{\"synthetic\":true}',$3,now()+interval '1 day')",
    [id(12), id(1), id(2)],
  );
  await db.query(
    "INSERT INTO idempotency_records(id,user_id,operation,key_hash,state,expires_at) VALUES($1,$2,'messages:create',repeat('d',64),'RETIRED',now()+interval '1 day')",
    [id(13), id(1)],
  );
  await db.query(
    "INSERT INTO goals(id,user_id,title,description,status,target_date,version,updated_at) VALUES($1,$2,'Synthetic original Goal','Exact **Markdown**','ACTIVE','2027-01-01',3,now())",
    [id(14), id(1)],
  );
  await db.query(
    "INSERT INTO projects(id,user_id,goal_id,title,status,version,updated_at) VALUES($1,$2,$3,'Synthetic Project','PAUSED',2,now())",
    [id(15), id(1), id(14)],
  );
  await db.query(
    'INSERT INTO memory_goal_relations(user_id,memory_id,goal_id) VALUES($1,$2,$3)',
    [id(1), id(5), id(14)],
  );
  await db.query(
    'INSERT INTO memory_project_relations(user_id,memory_id,project_id) VALUES($1,$2,$3)',
    [id(1), id(5), id(15)],
  );
  await db.query(
    "INSERT INTO idempotency_records(id,user_id,operation,key_hash,fingerprint,response,goal_id,project_id,expires_at) VALUES($1,$2,'projects:create',repeat('e',64),repeat('f',64),'{\"original\":true}',$3,$4,now()+interval '1 day')",
    [id(16), id(1), id(14), id(15)],
  );
  for (const [n, column, source] of [
    [17, 'goal_id', 14],
    [18, 'project_id', 15],
  ]) {
    await db.query(
      `INSERT INTO search_documents(id,user_id,${column},searchable_text,content_hash,index_version,source_created_at,updated_at) VALUES($1,$2,'${id(source)}','Synthetic Set21 canonical projection',repeat('f',64),'goal-project-search-document-v1',now(),now())`,
      [id(n), id(1)],
    );
  }
  await db.query(
    "INSERT INTO jobs(id,user_id,type,source_goal_id,source_message_role,index_version,updated_at) VALUES($1,$2,'REINDEX_SEARCH_DOCUMENT',$3,NULL,'goal-project-search-document-v1',now())",
    [id(19), id(1), id(14)],
  );
}
async function journalFixture(db) {
  await db.query('BEGIN');
  await db.query(
    'INSERT INTO journal_entries(id,user_id,updated_at) VALUES($1,$2,now())',
    [id(20), id(1)],
  );
  await db.query(
    "INSERT INTO journal_entry_versions(id,user_id,journal_entry_id,ordinal,material_revision,entry_date,title,body,tags,tag_keys) VALUES($1,$2,$3,1,1,'2026-01-01','Synthetic Journal','Exact **lavender** writing 😀',ARRAY['Original'],ARRAY['original'])",
    [id(21), id(1), id(20)],
  );
  await db.query(
    'UPDATE journal_entries SET current_version_id=$1 WHERE id=$2',
    [id(21), id(20)],
  );
  await db.query('COMMIT');
  await db.query(
    "INSERT INTO jobs(id,user_id,type,source_message_role,source_journal_entry_id,source_journal_entry_version_id,source_journal_revision,prompt_version,reconciliation_prompt_version,model,source_timezone,source_locale,updated_at) VALUES($1,$2,'EXTRACT_MEMORIES',NULL,$3,$4,1,'memory-extraction-v2','memory-reconciliation-v2','fake','UTC','en-US',now())",
    [id(22), id(1), id(20), id(21)],
  );
}
// Compare every existing column in every Phase 1–6 Set21 table, not only row counts.
async function snapshot(db, tables) {
  const result = {};
  for (const { table_name, columns } of tables)
    result[table_name] = (
      await db.query(
        `SELECT ${columns.map((c) => '"' + c + '"').join(',')} FROM "${table_name}" ORDER BY 1`,
      )
    ).rows;
  return JSON.stringify(result);
}
try {
  for (const mode of ['fresh', 'upgrade']) {
    const name = `aevum_set22_${mode}_${stamp}_test`;
    assert.match(name, /^aevum_set22_(fresh|upgrade)_\d+_test$/);
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(original);
    url.pathname = '/' + name;
    const db = new pg.Client({ connectionString: url.href });
    await db.connect();
    try {
      let before, tables;
      if (mode === 'upgrade') {
        for (const migration of migrations.filter(
          (m) => m < '20260930000000',
        )) {
          await db.query(
            readFileSync(
              `prisma/migrations/${migration}/migration.sql`,
              'utf8',
            ),
          );
          prisma(['migrate', 'resolve', '--applied', migration], url.href);
        }
        await fixture(db);
        await journalFixture(db);
        tables = (
          await db.query(
            "SELECT table_name,array_agg(column_name::text ORDER BY ordinal_position) AS columns FROM information_schema.columns WHERE table_schema='public' AND table_name <> '_prisma_migrations' GROUP BY table_name ORDER BY table_name",
          )
        ).rows;
        before = await snapshot(db, tables);
      }
      prisma(['migrate', 'deploy'], url.href);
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
      if (mode === 'upgrade')
        assert.equal(
          await snapshot(db, tables),
          before,
          'Phase 1–6 Set21 data changed',
        );
      for (const table of [
        'goals',
        'projects',
        'memory_goal_relations',
        'memory_project_relations',
      ])
        assert.equal(
          (await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n,
          mode === 'upgrade' ? 1 : 0,
        );
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM search_documents WHERE goal_id IS NOT NULL OR project_id IS NOT NULL',
          )
        ).rows[0].n,
        mode === 'upgrade' ? 2 : 0,
        'Migration must not backfill',
      );
      for (const name of [
        'journal_embedding_skip_shape',
        'search_documents_journal_version_fk',
        'evidence_journal_version_fk',
        'search_document_source',
        'search_document_embedding',
        'jobs_typed_shape',
        'generation_evidence_source_shape',
        'generation_context_shape',
      ])
        assert.equal(
          (
            await db.query('SELECT 1 FROM pg_constraint WHERE conname=$1', [
              name,
            ])
          ).rowCount,
          1,
        );
      for (const name of [
        'search_documents_goal_id_user_id_fkey',
        'search_documents_project_id_user_id_fkey',
        'jobs_search_document_id_source_goal_id_user_id_fkey',
        'jobs_search_document_id_source_project_id_user_id_fkey',
        'generation_evidence_goal_id_user_id_fkey',
        'generation_evidence_project_id_user_id_fkey',
      ]) {
        const constraint = (
          await db.query(
            'SELECT confdeltype,confupdtype FROM pg_constraint WHERE conname=$1',
            [name],
          )
        ).rows[0];
        assert.deepEqual(constraint, { confdeltype: 'r', confupdtype: 'r' });
      }
      const hnsw = (
        await db.query(
          "SELECT indexdef FROM pg_indexes WHERE indexname='search_documents_embedding_hnsw_idx'",
        )
      ).rows[0].indexdef;
      assert.match(hnsw, /vector_cosine_ops/);
      assert.match(hnsw, /goal_id/);
      assert.match(hnsw, /project_id/);
      assert.match(hnsw, /journal_entry_id/);
      assert.equal(
        (
          await db.query(
            "SELECT is_nullable FROM information_schema.columns WHERE table_name='projects' AND column_name='goal_id'",
          )
        ).rows[0].is_nullable,
        'NO',
      );
      for (const name of [
        'journal_entry_values',
        'journal_snapshot_values',
        'journal_retired_receipt_scrubbed',
        'goals_values',
        'projects_values',
        'goal_project_retired_receipt_scrubbed',
      ])
        assert.equal(
          (
            await db.query('SELECT 1 FROM pg_constraint WHERE conname=$1', [
              name,
            ])
          ).rowCount,
          1,
        );
      for (const name of [
        'projects_goal_id_user_id_fkey',
        'memory_goal_relations_memory_id_user_id_fkey',
        'memory_project_relations_project_id_user_id_fkey',
        'idempotency_records_goal_id_user_id_fkey',
        'idempotency_records_project_id_user_id_fkey',
      ]) {
        const row = (
          await db.query(
            'SELECT confdeltype,confupdtype,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conname=$1',
            [name],
          )
        ).rows[0];
        assert.equal(row.confdeltype, 'r');
        assert.equal(row.confupdtype, 'r');
        assert.match(row.definition, /user_id/);
      }
      const indexNames = (
        await db.query(
          "SELECT indexname FROM pg_indexes WHERE tablename IN ('goals','projects','memory_goal_relations','memory_project_relations')",
        )
      ).rows.map((r) => r.indexname);
      for (const name of [
        'goals_status_order_idx',
        'goals_order_idx',
        'projects_goal_order_idx',
        'projects_status_order_idx',
        'memory_goal_relations_order_idx',
        'memory_project_relations_order_idx',
      ])
        assert.ok(indexNames.includes(name));
      for (const trigger of [
        'journal_evidence_guard',
        'journal_version_immutable',
        'journal_entry_integrity',
        'journal_version_integrity',
        'memory_provenance_source_integrity',
      ])
        assert.equal(
          (
            await db.query(
              'SELECT 1 FROM pg_trigger WHERE tgname=$1 AND NOT tgisinternal',
              [trigger],
            )
          ).rowCount,
          1,
        );
      for (const index of [
        'jobs_pending_journal_reindex',
        'journal_versions_material_key',
        'search_documents_user_id_journal_entry_id_key',
        'provenance_journal_once',
        'jobs_journal_logical_key',
        'jobs_pending_journal_extract',
        'journal_entry_versions_tag_keys_idx',
      ])
        assert.equal(
          (
            await db.query('SELECT 1 FROM pg_indexes WHERE indexname=$1', [
              index,
            ])
          ).rowCount,
          1,
        );
      for (const table of ['journal_entries', 'journal_entry_versions'])
        assert.equal(
          (await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n,
          mode === 'upgrade' ? 1 : 0,
        );
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM search_documents WHERE journal_entry_id IS NOT NULL',
          )
        ).rows[0].n,
        0,
        'No automatic Journal backfill',
      );
      console.log(
        JSON.stringify({
          validation: 'phase7-set22-migration',
          mode,
          database: name,
          status: 'passed',
          set21DataPreserved: mode === 'upgrade',
        }),
      );
    } finally {
      await db.end();
    }
    // Retain synthetic databases for inspection. Never reset an existing database.
  }
} finally {
  await admin.end();
}
