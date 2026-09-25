import { config } from 'dotenv';
import { spawnSync } from 'node:child_process';
config({ quiet: true });
const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  url === process.env.DATABASE_URL ||
  !/^\/[a-z0-9_]+_test$/.test(new URL(url).pathname)
)
  throw new Error('A dedicated TEST_DATABASE_URL ending in _test is required.');
for (const args of [
  ['../../node_modules/typescript/bin/tsc', '-p', 'tsconfig.test.json'],
  ['--test', '.test-dist/test/integration/search-evaluation.test.js'],
]) {
  const child = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: url,
      NODE_ENV: 'test',
      OPENAI_API_KEY: '',
      AEVUM_EMBEDDING_ENABLED: 'false',
    },
  });
  if (child.status !== 0) {
    process.exitCode = child.status ?? 1;
    break;
  }
}
