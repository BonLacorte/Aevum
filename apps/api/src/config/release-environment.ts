import { readMemoryEnvironment } from '../memory/config';
import { readSearchEnvironment } from '../search/config';
import { readPrivacyEnvironment } from '../privacy/config';
import { readAIEnvironment } from './ai-environment';

export function readReleaseEnvironment(source: NodeJS.ProcessEnv) {
  const integer = (name: string, fallback: number, max = 3_600_000) => {
    const value = Number(source[name] ?? fallback);
    if (!Number.isSafeInteger(value) || value < 1 || value > max)
      throw new Error(`Invalid ${name}.`);
    return value;
  };
  const memory = readMemoryEnvironment(source);
  const search = readSearchEnvironment(source);
  const privacy = readPrivacyEnvironment(source);
  const ai = readAIEnvironment(source);
  // Validate request-time RAG settings before admitting traffic.
  integer('AEVUM_RAG_MAX_ITEMS', 8, 50);
  integer('AEVUM_RAG_EVIDENCE_TOKENS', 6000, 32768);
  const result = {
    readinessMs: integer('AEVUM_READINESS_TIMEOUT_MS', 2000, 60000),
    shutdownMs: integer('AEVUM_SHUTDOWN_MS', 75000),
    streamStallMs: integer('AI_STREAM_STALL_TIMEOUT_MS', 30000),
  };
  // Providers/streams are cancelled, not awaited for their entire lifetime.
  // Preserve in-flight transaction/finalization allowances plus pool cleanup.
  const minimum =
    Math.max(
      privacy.transactionMs + 10000,
      memory.shutdownMs,
      search.shutdownMs,
      ai.aiPersistenceMs,
      privacy.acquireMs + privacy.statementMs,
      30000, // HTTP body receipt bound
    ) + 5000;
  if (source.NODE_ENV === 'production' && result.shutdownMs < minimum)
    throw new Error(
      'AEVUM_SHUTDOWN_MS cannot cover configured drain and transaction bounds.',
    );
  return result;
}
