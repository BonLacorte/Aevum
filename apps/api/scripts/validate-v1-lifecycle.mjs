import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { request } from 'node:http';
import { connect } from 'node:net';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const database = process.env.TEST_DATABASE_URL;
assert.match(new URL(database).pathname, /^\/aevum_set24_\w+_\d+_test$/);
const base = {
  ...process.env,
  DATABASE_URL: database,
  NODE_ENV: 'production',
  API_PORT: '3015',
  API_HOST: 'localhost',
  WEB_ORIGIN: 'https://localhost:3443',
  WEB_ORIGINS: 'https://localhost:3443',
  PUBLIC_API_URL: 'https://localhost:3443',
  GOOGLE_CLIENT_ID: 'synthetic',
  GOOGLE_CLIENT_SECRET: 'synthetic',
  AUTH_SECRET: '0123456789abcdef'.repeat(4),
  OPENAI_API_KEY: '',
  AEVUM_MEMORY_WORKER_ENABLED: 'false',
  AEVUM_SEARCH_WORKER_ENABLED: 'false',
  AEVUM_EMBEDDING_ENABLED: 'false',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function start(env) {
  const child = fork('test/manual/v1-lifecycle.ts', [], {
    execArgv: ['--import', 'tsx'],
    env,
    silent: true,
    windowsHide: true,
  });
  const lines = [];
  child.stdout.on('data', (b) => lines.push(b.toString()));
  child.stderr.on('data', () => {});
  const exited = new Promise((resolve) =>
    child.once('exit', (code, signal) => resolve({ code, signal })),
  );
  return { child, lines, exited };
}
const get = (path, headers = {}) =>
  new Promise((resolve, reject) => {
    const r = request(
      { hostname: 'localhost', port: 3015, path, headers },
      (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      },
    );
    r.on('error', reject);
    r.end();
  });
const report = [];
for (const signal of ['SIGTERM', 'SIGINT']) {
  const { child, exited, lines } = start(base);
  try {
    let ready = false;
    for (let i = 0; i < 600; i++) {
      try {
        ready = (await get('/api/v1/health/ready')) === 200;
      } catch {
        /* Startup may not have bound its listener yet. */
      }
      if (ready) break;
      await sleep(100);
    }
    assert.ok(ready, 'Production keyless startup failed.');
    assert.equal(
      await get('/api/v1/search?q=' + encodeURIComponent('🪷'.repeat(2000))),
      401,
    );
    assert.equal(
      await get('/api/v1/health', { 'x-size': 'x'.repeat(17000) }),
      413,
    );
    if (signal === 'SIGTERM') {
      const began = Date.now();
      await new Promise((resolve, reject) => {
        const socket = connect(3015, 'localhost', () => {
          socket.write(
            'GET /api/v1/health HTTP/1.1\r\nHost: localhost\r\nX-Slow: ',
          );
        });
        socket.on('data', () => {});
        socket.on('error', reject);
        socket.on('close', resolve);
        socket.setTimeout(14000, () => {
          socket.destroy();
          reject(new Error('Slow header receipt was not bounded'));
        });
      });
      assert.ok(Date.now() - began < 14000);
    }
    const startTime = Date.now();
    child.send(signal);
    const result = await Promise.race([
      exited,
      sleep(12000).then(() => {
        throw new Error('Coordinated shutdown exceeded test bound');
      }),
    ]);
    assert.equal(result.code, 0);
    assert.ok(lines.join('').includes('SHUTDOWN_COMPLETED'));
    report.push({
      signal,
      elapsedMs: Date.now() - startTime,
      portableSignalDispatch: true,
    });
  } finally {
    child.kill();
  }
}
const invalid = start({ ...base, GOOGLE_CLIENT_SECRET: '' });
const failure = await Promise.race([
  invalid.exited,
  sleep(60000).then(() => {
    invalid.child.kill();
    throw new Error('Invalid startup did not fail closed');
  }),
]);
assert.equal(failure.code, 1);
assert.ok(invalid.lines.join('').includes('API_STARTUP_FAILED'));
const output = resolve('../../output/playwright/set24');
mkdirSync(output, { recursive: true });
writeFileSync(
  resolve(output, 'lifecycle.json'),
  JSON.stringify(
    { report, invalidProductionConfigRejected: true, realProviders: false },
    null,
    2,
  ),
);
console.log(
  'Keyless startup, combined transport bounds, portable SIGINT/SIGTERM draining and invalid production config checks passed.',
);
import { setTimeout } from 'node:timers';
