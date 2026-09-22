import { config } from 'dotenv';
import pg from 'pg';
import { spawnSync } from 'node:child_process';
config({ quiet: true });
const value = process.env.TEST_DATABASE_URL;
if (!value || value === process.env.DATABASE_URL)
  throw new Error(
    'Set a dedicated TEST_DATABASE_URL distinct from DATABASE_URL.',
  );
const target = new URL(value);
const name = target.pathname.slice(1);
if (!/^[a-z0-9_]+_test$/.test(name))
  throw new Error(
    'Test database name must end in _test and contain only lowercase letters, numbers and underscores.',
  );
const maintenance = new URL(value);
maintenance.pathname = '/postgres';
const client = new pg.Client({
  connectionString: maintenance.href,
  connectionTimeoutMillis: 5000,
});
try {
  await client.connect();
  const exists = await client.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [name],
  );
  if (!exists.rowCount) await client.query(`CREATE DATABASE "${name}"`);
} catch {
  console.error(
    'Unable to prepare the test database. Check PostgreSQL readiness and local credentials.',
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
if (!process.exitCode) {
  const result = spawnSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { stdio: 'inherit', env: { ...process.env, DATABASE_URL: value } },
  );
  process.exitCode = result.status ?? 1;
}
