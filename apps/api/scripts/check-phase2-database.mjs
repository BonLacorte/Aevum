import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

config({ quiet: true });
assert.ok(
  process.env.TEST_DATABASE_URL,
  'A dedicated TEST_DATABASE_URL is required.',
);
const testUrl = new URL(process.env.TEST_DATABASE_URL);
assert.match(testUrl.pathname, /^\/[a-z0-9_]+_test$/);
assert.notEqual(testUrl.href, new URL(process.env.DATABASE_URL).href);
async function inspect(url) {
  const db = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
  });
  try {
    await db.connect();
    const indexes = await db.query(
      "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('generation_one_active_per_conversation', 'generation_one_completed_per_source')",
    );
    assert.equal(indexes.rowCount, 2);
    assert.ok(
      indexes.rows.every(
        (row) =>
          row.indexdef.includes('UNIQUE') && row.indexdef.includes('WHERE'),
      ),
    );
    const checks = await db.query(
      "SELECT conname FROM pg_constraint WHERE conrelid = 'generation_attempts'::regclass AND contype = 'c'",
    );
    assert.deepEqual(checks.rows.map((row) => row.conname).sort(), [
      'generation_lifecycle',
      'generation_nonnegative_usage',
    ]);
    const foreignKeys = await db.query(
      "SELECT conname FROM pg_constraint WHERE conrelid = 'generation_attempts'::regclass AND contype = 'f'",
    );
    assert.equal(foreignKeys.rowCount, 4);
    const migrations = await db.query(
      'SELECT count(*)::int AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
    );
    assert.equal(migrations.rows[0].count, 3);
    const vector = await db.query(
      "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
    );
    assert.equal(vector.rows[0].extversion, '0.8.6');
    console.log(
      JSON.stringify({
        check: 'database_integrity',
        database: new URL(url).pathname.slice(1),
        migrations: 3,
        partialIndexes: 2,
        generationChecks: 2,
        ownershipForeignKeys: 4,
        vector: vector.rows[0].extversion,
      }),
    );
  } finally {
    await db.end();
  }
}
await inspect(process.env.DATABASE_URL);
await inspect(testUrl.href);
const maintenanceUrl = new URL(testUrl);
maintenanceUrl.pathname = '/postgres';
const maintenance = new pg.Client({
  connectionString: maintenanceUrl.href,
  connectionTimeoutMillis: 5000,
});
const freshName = `aevum_phase2_${randomUUID().replaceAll('-', '')}_test`;
assert.match(freshName, /^aevum_phase2_[a-f0-9]{32}_test$/);
const freshUrl = new URL(testUrl);
freshUrl.pathname = `/${freshName}`;
let created = false;
try {
  await maintenance.connect();
  await maintenance.query(`CREATE DATABASE "${freshName}"`);
  created = true;
  const deploy = spawnSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { stdio: 'inherit', env: { ...process.env, DATABASE_URL: freshUrl.href } },
  );
  assert.equal(deploy.status, 0);
  await inspect(freshUrl.href);
  console.log(
    'Fresh-database migration passed; removing only the temporary database created by this check.',
  );
} finally {
  if (created) await maintenance.query(`DROP DATABASE "${freshName}"`);
  await maintenance.end();
}
