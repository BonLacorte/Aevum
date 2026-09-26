import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertDispatchBudget,
  safeTransportError,
} from '../manual/rag-smoke-accounting';

test('supplemental smoke accounting enforces lifetime counts and token bounds', () => {
  assert.doesNotThrow(() =>
    assertDispatchBudget(
      { chat: 1, embedding: 3, embeddingInputBound: 36 },
      'chat',
      0,
    ),
  );
  assert.doesNotThrow(() =>
    assertDispatchBudget(
      { chat: 4, embedding: 7, embeddingInputBound: 1535 },
      'embedding',
      1,
    ),
  );
  assert.throws(() =>
    assertDispatchBudget(
      { chat: 5, embedding: 3, embeddingInputBound: 36 },
      'chat',
      0,
    ),
  );
  assert.throws(() =>
    assertDispatchBudget(
      { chat: 1, embedding: 8, embeddingInputBound: 36 },
      'embedding',
      1,
    ),
  );
  assert.throws(() =>
    assertDispatchBudget(
      { chat: 5, embedding: 8, embeddingInputBound: 36 },
      'chat',
      0,
    ),
  );
  assert.throws(() =>
    assertDispatchBudget(
      { chat: 1, embedding: 3, embeddingInputBound: 1536 },
      'embedding',
      1,
    ),
  );
});
test('smoke diagnostics expose DNS metadata without messages, headers or payloads', () => {
  const result = safeTransportError({
    name: 'TypeError',
    message: 'secret-content',
    headers: { Authorization: 'secret' },
    cause: {
      code: 'ENOTFOUND',
      syscall: 'getaddrinfo',
      hostname: 'api.openai.com',
      message: 'private-payload',
    },
  });
  assert.deepEqual(result, {
    errorClass: 'TypeError',
    code: 'ENOTFOUND',
    syscall: 'getaddrinfo',
    hostname: 'api.openai.com',
    networkPhase: 'dns',
  });
  assert.ok(!JSON.stringify(result).includes('secret'));
});
