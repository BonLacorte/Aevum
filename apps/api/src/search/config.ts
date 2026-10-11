import { booleanSetting } from '../config/boolean';
export const SEARCH_ENV = Symbol('SEARCH_ENV');
export const INDEX_VERSION = 'search-document-v1';
export const GOAL_PROJECT_INDEX_VERSION = 'goal-project-search-document-v1';
export const JOURNAL_INDEX_VERSION = 'journal-search-document-v1';
export const sourceIndexVersion = (source: {
  journalEntryId?: string | null;
  sourceJournalEntryId?: string | null;
  goalId?: string | null;
  projectId?: string | null;
  sourceGoalId?: string | null;
  sourceProjectId?: string | null;
}) =>
  source.journalEntryId || source.sourceJournalEntryId
    ? JOURNAL_INDEX_VERSION
    : source.goalId ||
        source.projectId ||
        source.sourceGoalId ||
        source.sourceProjectId
      ? GOAL_PROJECT_INDEX_VERSION
      : INDEX_VERSION;
export function readSearchEnvironment(source: NodeJS.ProcessEnv) {
  const n = (key: string, fallback: number, min = 1, max = 1_000_000) => {
    const value = Number(source[`AEVUM_SEARCH_${key}`] ?? fallback);
    const fractional = [
      'LEXICAL_THRESHOLD',
      'MIN_COSINE_SIMILARITY',
      'LEXICAL_WEIGHT',
      'SEMANTIC_WEIGHT',
      'HISTORICAL_LEXICAL_THRESHOLD',
      'HISTORICAL_MIN_COSINE_SIMILARITY',
    ].includes(key);
    if (
      !Number.isFinite(value) ||
      (!fractional && !Number.isSafeInteger(value)) ||
      value < min ||
      value > max
    )
      throw new Error(`Invalid AEVUM_SEARCH_${key}.`);
    return value;
  };
  const enabled = booleanSetting(source, 'AEVUM_EMBEDDING_ENABLED', false);
  const key =
    source.NODE_ENV === 'test'
      ? undefined
      : source.OPENAI_API_KEY?.trim() || undefined;
  const model = source.AEVUM_EMBEDDING_MODEL ?? 'text-embedding-3-large';
  const dimensions = Number(source.AEVUM_EMBEDDING_DIMENSIONS ?? 1536);
  const embeddingVersion =
    source.AEVUM_EMBEDDING_VERSION ?? 'memory-embedding-v1';
  const unavailable = !enabled
    ? 'EMBEDDINGS_DISABLED'
    : dimensions !== 1536 ||
        !/^[\w.:-]{1,200}$/.test(model) ||
        embeddingVersion !== 'memory-embedding-v1'
      ? 'EMBEDDING_CONFIGURATION_INVALID'
      : !key
        ? 'EMBEDDING_KEY_MISSING'
        : undefined;
  const env = {
    key,
    model,
    dimensions,
    embeddingVersion,
    unavailable,
    workerEnabled:
      booleanSetting(source, 'AEVUM_SEARCH_WORKER_ENABLED', true) &&
      source.NODE_ENV !== 'test',
    documentTokens: n('DOCUMENT_TOKENS', 8000, 1, 8000),
    documentMs: n('DOCUMENT_TIMEOUT_MS', 30000),
    queryMs: n('QUERY_TIMEOUT_MS', 5000),
    pollMs: n('POLL_MS', 2000),
    leaseMs: n('LEASE_MS', 60000),
    heartbeatMs: n('HEARTBEAT_MS', 15000),
    shutdownMs: n('SHUTDOWN_MS', 10000),
    attempts: n('MAX_ATTEMPTS', 3, 1, 100),
    retryFirstMs: n('RETRY_FIRST_MS', 5000),
    retryLaterMs: n('RETRY_LATER_MS', 30000),
    lexicalCandidates: n('LEXICAL_CANDIDATES', 50, 1, 200),
    semanticCandidates: n('SEMANTIC_CANDIDATES', 50, 1, 200),
    topK: n('TOP_K', 10, 1, 50),
    lexicalThreshold: n('LEXICAL_THRESHOLD', 0.05, 0, 1),
    minCosineSimilarity: n('MIN_COSINE_SIMILARITY', 0.5, -1, 1),
    historicalLexicalThreshold: n('HISTORICAL_LEXICAL_THRESHOLD', 0.1, 0, 1),
    historicalMinCosineSimilarity: n(
      'HISTORICAL_MIN_COSINE_SIMILARITY',
      0.65,
      -1,
      1,
    ),
    cursorMs: n('CURSOR_TTL_MS', 900000, 1000, 86400000),
    lexicalWeight: n('LEXICAL_WEIGHT', 1, 0, 10),
    semanticWeight: n('SEMANTIC_WEIGHT', 1, 0, 10),
    queryCharacters: n('QUERY_CHARACTERS', 2000, 1, 2000),
    queryTokens: n('QUERY_TOKENS', 2048, 1, 2048),
    snippet: n('SNIPPET_CHARACTERS', 500, 1, 2000),
    sqlMs: n('SQL_TIMEOUT_MS', 2000),
    efSearch: n('EF_SEARCH', 100, 1, 1000),
    maxScanTuples: n('MAX_SCAN_TUPLES', 20000),
  };
  if (
    env.heartbeatMs * 2 >= env.leaseMs ||
    env.lexicalWeight + env.semanticWeight <= 0
  )
    throw new Error('Invalid search timing or fusion configuration.');
  return env;
}
export type SearchEnvironment = ReturnType<typeof readSearchEnvironment>;
