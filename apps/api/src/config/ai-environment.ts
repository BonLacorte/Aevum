export interface AIEnvironment {
  openaiApiKey?: string;
  aiModel: string;
  aiReasoning: 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  aiInputTokens: number;
  aiOutputTokens: number;
  aiFirstTextMs: number;
  aiOverallMs: number;
  aiRetries: number;
  aiBackoffMs: number;
  aiPersistenceMs: number;
  aiPersistenceAttempts: number;
  aiDeadlineMs: number;
  aiConcurrency: number;
  aiPerMinute: number;
  aiPerHour: number;
  aiReconcileMs: number;
}

export function readAIEnvironment(source: NodeJS.ProcessEnv): AIEnvironment {
  const integer = (key: string, fallback: number, min = 1, max = 3600000) => {
    const value = Number(source[key] ?? fallback);
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new Error(`${key} must be an integer between ${min} and ${max}.`);
    return value;
  };
  const aiModel = source.AI_CHAT_MODEL ?? 'gpt-5.6-terra';
  if (!/^[a-zA-Z0-9._:-]{1,200}$/.test(aiModel))
    throw new Error('AI_CHAT_MODEL must be a valid model identifier.');
  const effort = source.AI_REASONING_EFFORT ?? 'medium';
  if (!['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(effort))
    throw new Error('AI_REASONING_EFFORT is invalid.');
  const settings: AIEnvironment = {
    ...(source.OPENAI_API_KEY?.trim()
      ? { openaiApiKey: source.OPENAI_API_KEY.trim() }
      : {}),
    aiModel,
    aiReasoning: effort as AIEnvironment['aiReasoning'],
    aiInputTokens: integer('AI_INPUT_TOKEN_BUDGET', 32768, 256, 1000000),
    aiOutputTokens: integer('AI_MAX_OUTPUT_TOKENS', 32768, 1, 128000),
    aiFirstTextMs: integer('AI_FIRST_TEXT_TIMEOUT_MS', 30000),
    aiOverallMs: integer('AI_OVERALL_TIMEOUT_MS', 120000),
    aiRetries: integer('AI_PRE_OUTPUT_RETRIES', 2, 0, 5),
    aiBackoffMs: integer('AI_RETRY_BACKOFF_MS', 500, 1, 10000),
    aiPersistenceMs: integer('AI_PERSISTENCE_TIMEOUT_MS', 10000),
    aiPersistenceAttempts: integer('AI_PERSISTENCE_ATTEMPTS', 3, 1, 5),
    aiDeadlineMs: integer('AI_ATTEMPT_DEADLINE_MS', 130000),
    aiConcurrency: integer('AI_USER_CONCURRENCY', 1, 1, 10),
    aiPerMinute: integer('AI_USER_ATTEMPTS_PER_MINUTE', 10, 1, 1000),
    aiPerHour: integer('AI_USER_ATTEMPTS_PER_HOUR', 60, 1, 10000),
    aiReconcileMs: integer('AI_RECONCILE_INTERVAL_MS', 2000, 100, 30000),
  };
  if (
    settings.aiFirstTextMs > settings.aiOverallMs ||
    settings.aiDeadlineMs < settings.aiOverallMs + settings.aiPersistenceMs
  )
    throw new Error(
      'AI deadlines must cover first text, overall generation and final persistence.',
    );
  return settings;
}
