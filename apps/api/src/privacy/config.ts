export const PRIVACY_ENV = Symbol('PRIVACY_ENV');
export function readPrivacyEnvironment(source: NodeJS.ProcessEnv) {
  const n = (key: string, fallback: number, max: number) => {
    const value = Number(source[key] ?? fallback);
    if (!Number.isSafeInteger(value) || value < 1 || value > max)
      throw new Error(`Invalid ${key}.`);
    return value;
  };
  return {
    pageSize: n('AEVUM_EXPORT_PAGE_SIZE', 25, 100),
    poolSize: n('AEVUM_EXPORT_POOL_SIZE', 1, 10),
    concurrency: n('AEVUM_EXPORT_CONCURRENCY', 1, 10),
    acquireMs: n('AEVUM_EXPORT_ACQUIRE_MS', 5000, 60000),
    statementMs: n('AEVUM_EXPORT_STATEMENT_MS', 15000, 300000),
    stallMs: n('AEVUM_EXPORT_STALL_MS', 30000, 300000),
    lifetimeMs: n('AEVUM_EXPORT_LIFETIME_MS', 300000, 3600000),
    lockMs: n('AEVUM_PRIVACY_LOCK_MS', 10000, 60000),
    transactionMs: n('AEVUM_PRIVACY_TRANSACTION_MS', 60000, 300000),
  };
}
export type PrivacyEnvironment = ReturnType<typeof readPrivacyEnvironment>;
