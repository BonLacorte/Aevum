// Read-only toward existing databases. Creates a uniquely named disposable test DB.
import { config } from 'dotenv';
import pg from 'pg';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
config({ quiet: true });
const original = process.env.TEST_DATABASE_URL;
assert.ok(
  original &&
    original !== process.env.DATABASE_URL &&
    /^\/[a-z0-9_]+_test$/.test(new URL(original).pathname),
);
const target = new URL(original),
  maintenance = new URL(original);
const name = `aevum_upgrade_${Date.now()}_test`;
assert.match(name, /^aevum_upgrade_\d+_test$/);
maintenance.pathname = '/postgres';
target.pathname = `/${name}`;
const admin = new pg.Client({ connectionString: maintenance.href });
await admin.connect();
await admin.query(`CREATE DATABASE "${name}"`);
await admin.end();
const db = new pg.Client({ connectionString: target.href });
await db.connect();
try {
  for (const migration of [
    '20260920000000_enable_vector',
    '20260921120000_identity_core',
    '20260923000000_generation_attempts',
  ])
    await db.query(
      readFileSync(`prisma/migrations/${migration}/migration.sql`, 'utf8'),
    );
  const user = '01992000-0000-7000-8000-000000000001',
    conversation = '01992000-0000-7000-8000-000000000002',
    message = '01992000-0000-7000-8000-000000000003';
  await db.query(
    "INSERT INTO users(id,email,timezone,locale,version,updated_at) VALUES($1,'upgrade@example.test','Asia/Manila','en-PH',4,now())",
    [user],
  );
  await db.query(
    "INSERT INTO conversations(id,user_id,title,title_source,version,next_message_sequence,updated_at) VALUES($1,$2,'Upgrade fixture','USER',3,2,now())",
    [conversation, user],
  );
  await db.query(
    "INSERT INTO messages(id,user_id,conversation_id,role,content,sequence) VALUES($1,$2,$3,'USER','A non-sensitive historical message',1)",
    [message, user, conversation],
  );
  await db.query(
    readFileSync(
      'prisma/migrations/20260924000000_memory_foundation/migration.sql',
      'utf8',
    ),
  );
  assert.equal(
    (
      await db.query('SELECT version,memory_revision FROM users WHERE id=$1', [
        user,
      ])
    ).rows[0].version,
    4,
  );
  assert.equal(
    (await db.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n,
    0,
  );
  assert.equal(
    (await db.query('SELECT content FROM messages WHERE id=$1', [message]))
      .rows[0].content,
    'A non-sensitive historical message',
  );
  const triggers = await db.query(
    "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('memory_final_integrity','memory_version_final_integrity','provenance_final_integrity','memory_supersession_integrity','memory_version_immutable','memory_provenance_source_integrity')",
  );
  assert.equal(triggers.rowCount, 6);
  const indexes = await db.query(
    "SELECT indexname FROM pg_indexes WHERE indexname IN ('jobs_one_processing_user','jobs_pending','jobs_leases','memory_versions_lexical','provenance_message_once','provenance_manual_once')",
  );
  assert.equal(indexes.rowCount, 6);
  console.log(
    JSON.stringify({
      check: 'phase2_fixture_upgrade_and_custom_integrity',
      status: 'passed',
      database: name,
    }),
  );
} finally {
  await db.end();
}
const diff = spawnSync(
  process.execPath,
  [
    'node_modules/prisma/build/index.js',
    'migrate',
    'diff',
    '--from-config-datasource',
    '--to-schema',
    'prisma/schema.prisma',
    '--exit-code',
  ],
  { env: { ...process.env, DATABASE_URL: target.href }, stdio: 'inherit' },
);
process.exitCode = diff.status ?? 1;
