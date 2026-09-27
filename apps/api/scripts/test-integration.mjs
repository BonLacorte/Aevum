import { config } from 'dotenv';
import { spawnSync } from 'node:child_process';
config({ quiet: true });
const value = process.env.TEST_DATABASE_URL;
if (
  !value ||
  value === process.env.DATABASE_URL ||
  !/^\/[a-z0-9_]+_test$/.test(new URL(value).pathname)
) {
  console.error(
    'Set TEST_DATABASE_URL to a dedicated database ending in _test, distinct from DATABASE_URL.',
  );
  process.exit(1);
}
const environment = { ...process.env, DATABASE_URL: value, NODE_ENV: 'test' };
for (const args of [
  ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.test.json'],
  // Bound file-level database pressure; each suite still exercises real concurrent races.
  ['--test', '--test-concurrency=2', '.test-dist/test/integration/*.test.js'],
]) {
  // TypeScript belongs to the monorepo root; Node runs the test glob itself.
  if (args[0].startsWith('node_modules/')) args[0] = '../../' + args[0];
  const child = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: environment,
  });
  if (child.status !== 0) process.exit(child.status ?? 1);
}
