import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnvironment } from '../../src/config/environment';

const valid = { DATABASE_URL: 'postgresql://test:test@localhost:5432/aevum' };

test('configuration provides explicit local defaults', () => {
  const configuration = readEnvironment(valid);
  assert.equal(configuration.port, 3001);
  assert.equal(configuration.host, '127.0.0.1');
  assert.equal(configuration.webOrigin, 'http://localhost:3000');
});

test('configuration rejects missing or invalid database URLs without exposing credentials', () => {
  assert.throws(() => readEnvironment({}), /DATABASE_URL is required/);
  for (const url of [
    'secret-password',
    'https://private:password@example.com/db',
    'postgresql://localhost',
  ]) {
    assert.throws(
      () => readEnvironment({ DATABASE_URL: url }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.ok(!error.message.includes(url));
        return true;
      },
    );
  }
});

test('configuration rejects invalid ports and non-origin CORS values', () => {
  for (const port of ['0', '65536', '3.5', 'abc', '']) {
    assert.throws(
      () => readEnvironment({ ...valid, API_PORT: port }),
      /API_PORT/,
    );
  }
  for (const origin of [
    '*',
    'https://example.com/path',
    'javascript:alert(1)',
    'https://user:pass@example.com',
  ]) {
    assert.throws(
      () => readEnvironment({ ...valid, WEB_ORIGIN: origin }),
      /WEB_ORIGIN/,
    );
  }
  assert.throws(
    () => readEnvironment({ ...valid, NODE_ENV: 'invalid' }),
    /NODE_ENV/,
  );
});
