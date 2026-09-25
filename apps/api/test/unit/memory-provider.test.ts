import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OpenAIMemoryProvider } from '../../src/memory/provider';
import { readMemoryEnvironment } from '../../src/memory/config';
const env = {
  ...readMemoryEnvironment({ NODE_ENV: 'test' }),
  key: 'offline-test-placeholder',
};
const completed = (text: string) =>
  new Response(
    JSON.stringify({
      id: 'resp_fixture',
      object: 'response',
      status: 'completed',
      output: [
        {
          id: 'msg_fixture',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text, annotations: [] }],
        },
      ],
    }),
    { headers: { 'content-type': 'application/json' } },
  );
test('Memory Responses adapter is strict, stateless and bounded without tools or provider retries', async () => {
  let calls = 0;
  const provider = new OpenAIMemoryProvider(env, async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 32768);
    assert.equal(body.reasoning.effort, 'medium');
    assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.type, 'json_schema');
    assert.deepEqual(body.tools, []);
    assert.equal(body.tool_choice, 'none');
    assert.equal(body.previous_response_id, undefined);
    assert.equal(body.conversation, undefined);
    return completed('{"candidates":[]}');
  });
  assert.deepEqual(
    await provider.extract(
      { model: env.model, input: { target: { content: 'hello' } } },
      new AbortController().signal,
    ),
    { candidates: [] },
  );
  assert.equal(calls, 1);
});
test('adapter failure and malformed output are sanitized; missing key never calls transport', async () => {
  let calls = 0;
  const provider = new OpenAIMemoryProvider(env, async () => {
    calls++;
    return new Response(
      JSON.stringify({
        error: { message: 'private provider payload', type: 'server_error' },
      }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  });
  await assert.rejects(
    () =>
      provider.extract(
        { model: env.model, input: {} },
        new AbortController().signal,
      ),
    { code: 'MEMORY_PROVIDER_FAILED', retryable: true },
  );
  assert.equal(calls, 1);
  const malformed = new OpenAIMemoryProvider(env, async () =>
    completed('not json'),
  );
  await assert.rejects(
    () =>
      malformed.extract(
        { model: env.model, input: {} },
        new AbortController().signal,
      ),
    { code: 'INVALID_MEMORY_JSON' },
  );
  const keyless = new OpenAIMemoryProvider(
    { ...env, key: undefined },
    async () => {
      throw Error('must not run');
    },
  );
  await assert.rejects(
    () =>
      keyless.extract(
        { model: env.model, input: {} },
        new AbortController().signal,
      ),
    { code: 'MEMORY_PROVIDER_UNAVAILABLE' },
  );
});
