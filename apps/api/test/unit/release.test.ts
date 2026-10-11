import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import { OperationalLogger } from '../../src/http/operational-logger';
import { readEnvironment } from '../../src/config/environment';
import { readMemoryEnvironment } from '../../src/memory/config';
import { readSearchEnvironment } from '../../src/search/config';
import { requestBounds } from '../../src/http/request-bounds';
import type { Request, Response } from 'express';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://fixture:fixture@localhost/fixture_test',
  AUTH_SECRET: '0123456789abcdef'.repeat(4),
  WEB_ORIGIN: 'https://aevum.example',
  WEB_ORIGINS: 'https://aevum.example',
  PUBLIC_API_URL: 'https://aevum.example',
  GOOGLE_CLIENT_ID: 'synthetic-client',
  GOOGLE_CLIENT_SECRET: 'synthetic-secret',
};
test('operational logging drops personal payloads and free-form framework errors', () => {
  const lines: string[] = [];
  const write = mock.method(process.stdout, 'write', (chunk: string) => {
    lines.push(String(chunk));
    return true;
  });
  try {
    const logger = new OperationalLogger();
    logger.log({
      event: 'HTTP_COMPLETED',
      requestId: 'synthetic-request',
      status: 200,
      url: '/search?q=private',
      userId: 'private-owner',
      content: 'private-body',
      cookie: 'private-token',
    });
    logger.error(new Error('private SQL connection details'));
    assert.equal(lines.length, 2);
    assert.ok(!lines.join('').includes('private'));
    const record = JSON.parse(lines[0]!);
    assert.equal(record.event, 'HTTP_COMPLETED');
    assert.equal(record.requestId, 'synthetic-request');
    assert.equal(record.status, 200);
    assert.equal(JSON.parse(lines[1]!).event, 'FRAMEWORK_DIAGNOSTIC_REDACTED');
  } finally {
    write.mock.restore();
  }
});
test('production requires explicit security configuration but remains OpenAI-keyless', () => {
  assert.equal(readEnvironment(production).openaiApiKey, undefined);
  for (const name of [
    'WEB_ORIGIN',
    'WEB_ORIGINS',
    'PUBLIC_API_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'AUTH_SECRET',
  ]) {
    assert.throws(() => readEnvironment({ ...production, [name]: '' }));
  }
});
test('worker flag typos cannot enable or silently disable subsystems, including test mode', () => {
  for (const value of ['', 'TRUE', '0', 'yes']) {
    assert.throws(() =>
      readMemoryEnvironment({
        NODE_ENV: 'test',
        AEVUM_MEMORY_WORKER_ENABLED: value,
      }),
    );
    assert.throws(() =>
      readSearchEnvironment({
        NODE_ENV: 'test',
        AEVUM_SEARCH_WORKER_ENABLED: value,
      }),
    );
    assert.throws(() =>
      readSearchEnvironment({ AEVUM_EMBEDDING_ENABLED: value }),
    );
  }
  assert.equal(
    readSearchEnvironment({
      AEVUM_EMBEDDING_ENABLED: 'true',
      AEVUM_EMBEDDING_DIMENSIONS: '3',
    }).unavailable,
    'EMBEDDING_CONFIGURATION_INVALID',
  );
});
test('startup rejects late-invalid RAG and incompatible shutdown without shortening work', () => {
  assert.equal(readEnvironment(production).shutdownMs, 75000);
  for (const patch of [
    { AEVUM_RAG_MAX_ITEMS: '0' },
    { MAX_PAGE_SIZE: '101' },
    { AEVUM_PRIVACY_TRANSACTION_MS: '120000' },
    { AEVUM_MEMORY_SHUTDOWN_MS: '80000' },
    { AI_PERSISTENCE_TIMEOUT_MS: '80000', AI_ATTEMPT_DEADLINE_MS: '200000' },
  ]) {
    assert.throws(() => readEnvironment({ ...production, ...patch }));
  }
  assert.equal(
    readEnvironment({
      ...production,
      AEVUM_PRIVACY_TRANSACTION_MS: '120000',
      AEVUM_SHUTDOWN_MS: '135000',
    }).shutdownMs,
    135000,
  );
});
test('transport field bounds accept maximum encoded Unicode query and reject compression/oversize', () => {
  const request = {
    rawHeaders: ['Cookie', 'fixture'],
    headers: {},
    method: 'GET',
    originalUrl:
      '/api/v1/search?q=' +
      encodeURIComponent('🪷'.repeat(2000)) +
      '&cursor=' +
      'x'.repeat(2048),
  };
  let failure: unknown;
  requestBounds(request as Request, {} as Response, (e) => {
    failure = e;
  });
  assert.equal(failure, undefined);
  requestBounds(
    { ...request, headers: { 'content-encoding': 'gzip' } } as Request,
    {} as Response,
    (e) => {
      failure = e;
    },
  );
  assert.ok(failure);
  requestBounds(
    { ...request, rawHeaders: ['X-Test', 'x'.repeat(16384)] } as Request,
    {} as Response,
    (e) => {
      failure = e;
    },
  );
  assert.ok(failure);
});
