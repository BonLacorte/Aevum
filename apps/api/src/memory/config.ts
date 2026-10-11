import { readAIEnvironment } from '../config/ai-environment';
import { booleanSetting } from '../config/boolean';

export const MEMORY_ENV = Symbol('MEMORY_ENV');
export function readMemoryEnvironment(source: NodeJS.ProcessEnv) {
  const ai = readAIEnvironment(source);
  const n = (key: string, fallback: number, min = 1, max = 1_000_000) => {
    const value = Number(source[`AEVUM_MEMORY_${key}`] ?? fallback);
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new Error(`Invalid AEVUM_MEMORY_${key}.`);
    return value;
  };
  const model = source.AEVUM_MEMORY_MODEL ?? ai.aiModel;
  const reasoning = source.AEVUM_MEMORY_REASONING ?? 'medium';
  if (
    !/^[a-zA-Z0-9._:-]{1,200}$/.test(model) ||
    !['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(reasoning)
  )
    throw new Error('Invalid Memory model configuration.');
  const env = {
    key: source.NODE_ENV === 'test' ? undefined : ai.openaiApiKey,
    model,
    reasoning: reasoning as typeof ai.aiReasoning,
    enabled:
      booleanSetting(source, 'AEVUM_MEMORY_WORKER_ENABLED', true) &&
      source.NODE_ENV !== 'test',
    inputTokens: n('INPUT_TOKENS', 32768),
    outputTokens: n('MAX_OUTPUT_TOKENS', 32768),
    candidates: n('MAX_CANDIDATES', 10, 1, 100),
    content: n('CONTENT_LIMIT', 2000),
    excerpt: n('EXCERPT_LIMIT', 1000),
    contextMessages: n('CONTEXT_MESSAGES', 6, 0, 100),
    contextTokens: n('CONTEXT_TOKENS', 2048, 0),
    matches: n('MATCH_LIMIT', 20, 1, 100),
    pollMs: n('POLL_MS', 2000),
    concurrency: n('CONCURRENCY', 1, 1, 10),
    leaseMs: n('LEASE_MS', 60000),
    heartbeatMs: n('HEARTBEAT_MS', 15000),
    providerMs: n('PROVIDER_TIMEOUT_MS', 120000),
    deadlineMs: n('ATTEMPT_TIMEOUT_MS', 300000),
    attempts: n('MAX_ATTEMPTS', 3, 1, 100),
    retryFirstMs: n('RETRY_FIRST_MS', 5000),
    retryLaterMs: n('RETRY_LATER_MS', 30000),
    shutdownMs: n('SHUTDOWN_MS', 10000),
    retryCooldownMs: n('RETRY_COOLDOWN_MS', 60000),
  };
  if (env.heartbeatMs * 2 >= env.leaseMs || env.providerMs > env.deadlineMs)
    throw new Error('Invalid Memory timing configuration.');
  return env;
}
export type MemoryEnvironment = ReturnType<typeof readMemoryEnvironment>;
