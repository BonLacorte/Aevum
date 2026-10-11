import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import pg from 'pg';

const original = process.env.TEST_DATABASE_URL;
assert.ok(
  original &&
    original !== process.env.DATABASE_URL &&
    new URL(original).pathname.endsWith('_test'),
  'A distinct test database configuration is required.',
);
const migrations = readdirSync('prisma/migrations')
  .filter((n) => /^\d+_/.test(n))
  .sort();
assert.equal(migrations.length, 12, 'Set 24 must not introduce a migration.');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
for (const migration of migrations) {
  const path = `apps/api/prisma/migrations/${migration}/migration.sql`;
  const historical = spawnSync('git', ['show', `65c867d:${path}`]);
  assert.equal(historical.status, 0);
  assert.equal(
    digest(
      readFileSync(
        `prisma/migrations/${migration}/migration.sql`,
        'utf8',
      ).replaceAll('\r\n', '\n'),
    ),
    digest(historical.stdout.toString('utf8').replaceAll('\r\n', '\n')),
    'Historical migration changed.',
  );
}
const stamp = Date.now();
const adminUrl = new URL(original);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.href });
const report = {
  baseline: '65c867d',
  migrations: 12,
  databases: [],
  backup: null,
};
const output = resolve('../../output/playwright/set24');
mkdirSync(output, { recursive: true });
function run(binary, args, env = {}) {
  const child = spawnSync(binary, args, {
    env: {
      ...process.env,
      ...env,
      OPENAI_API_KEY: '',
      NODE_ENV: 'test',
      AEVUM_MEMORY_WORKER_ENABLED: 'false',
      AEVUM_SEARCH_WORKER_ENABLED: 'false',
    },
    encoding: 'utf8',
    timeout: 180000,
  });
  assert.equal(
    child.status,
    0,
    `${binary.split(/[\\/]/).at(-1)} validation failed; captured diagnostic omitted to protect connection data.`,
  );
  return child.stdout;
}
const prisma = (args, url) =>
  run(process.execPath, ['node_modules/prisma/build/index.js', ...args], {
    DATABASE_URL: url,
  });
async function snapshot(db) {
  const tables = (
    await db.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
    )
  ).rows;
  const result = {};
  for (const { tablename } of tables) {
    assert.match(tablename, /^[a-z_]+$/);
    const { rows } = await db.query(
      `SELECT row_to_json(t)::text AS row FROM "${tablename}" t ORDER BY row_to_json(t)::text`,
    );
    result[tablename] = {
      count: rows.length,
      hash: digest(JSON.stringify(rows)),
    };
  }
  return result; // Only hashes/counts leave this synthetic fixture process.
}
await admin.connect();
try {
  let sourceName, sourceSnapshot;
  for (const mode of ['fresh', 'populated']) {
    const name = `aevum_set24_${mode}_${stamp}_test`;
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
    report.databases.push(name);
    const url = new URL(original);
    url.pathname = '/' + name;
    prisma(['migrate', 'deploy'], url.href);
    if (mode === 'populated')
      run(process.execPath, ['--import', 'tsx', 'test/manual/v1-seed.ts'], {
        DATABASE_URL: url.href,
      });
    const db = new pg.Client({ connectionString: url.href });
    await db.connect();
    try {
      const before = await snapshot(db);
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
      assert.deepEqual(await snapshot(db), before);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM pg_extension WHERE extname='vector'",
          )
        ).rows[0].n,
        1,
      );
      const indexes = (
        await db.query(
          "SELECT indexdef FROM pg_indexes WHERE schemaname='public'",
        )
      ).rows
        .map((r) => r.indexdef)
        .join('\n');
      assert.match(indexes, /hnsw.*vector_cosine_ops/i);
      assert.match(indexes, /USING gin/i);
      if (mode === 'populated') {
        sourceName = name;
        sourceSnapshot = before;
      }
    } finally {
      await db.end();
    }
  }
  if (process.argv.includes('--backup')) {
    const container =
      process.env.AEVUM_VALIDATION_PG_CONTAINER ?? 'aevum-postgres-1';
    assert.match(container, /^[a-zA-Z0-9_.-]+$/);
    const role = decodeURIComponent(new URL(original).username);
    assert.match(role, /^[a-zA-Z0-9_]+$/);
    const archive = `/tmp/aevum_set24_${stamp}.dump`;
    run('docker', ['exec', container, 'pg_dump', '--version']);
    run('docker', [
      'exec',
      container,
      'pg_dump',
      '-U',
      role,
      '--no-password',
      '--format=custom',
      '--file=' + archive,
      '--dbname=' + sourceName,
    ]);
    run('docker', ['exec', container, 'pg_restore', '--list', archive]);
    const target = `aevum_set24_restore_${stamp}_test`;
    await admin.query(`CREATE DATABASE "${target}" TEMPLATE template0`);
    report.databases.push(target);
    run('docker', [
      'exec',
      container,
      'pg_restore',
      '-U',
      role,
      '--no-password',
      '--exit-on-error',
      '--single-transaction',
      '--no-owner',
      '--no-privileges',
      '--dbname=' + target,
      archive,
    ]);
    const url = new URL(original);
    url.pathname = '/' + target;
    const restored = new pg.Client({ connectionString: url.href });
    await restored.connect();
    try {
      assert.deepEqual(await snapshot(restored), sourceSnapshot);
    } finally {
      await restored.end();
    }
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
    const archivePath = resolve(output, `synthetic-${stamp}.dump`);
    run('docker', ['cp', `${container}:${archive}`, archivePath]);
    report.backup = {
      archive: archivePath,
      sha256: digest(readFileSync(archivePath)),
      tables: sourceSnapshot,
    };
  }
  writeFileSync(
    resolve(output, 'operations.json'),
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify({
      result: 'passed',
      migrations: 12,
      retainedSyntheticDatabases: report.databases,
      backupVerified: !!report.backup,
    }),
  );
} finally {
  await admin.end();
}
