import type { Prisma } from '../generated/prisma/client';

// Ordered for restrictive FKs. Pointer cycles are broken before history removal.
// This inventory is checked against the schema by tests; no inferred cascades.
export const RESET_TABLES = [
  'idempotency_records',
  'jobs',
  'generation_evidence',
  'generation_attempts',
  'search_documents',
  'memory_goal_relations',
  'memory_project_relations',
  'memory_provenance',
  'memory_versions',
  'memories',
  'journal_entry_versions',
  'journal_entries',
  'projects',
  'goals',
  'messages',
  'conversations',
  'sessions',
] as const;
export const ACCOUNT_TABLES = [
  ...RESET_TABLES,
  'auth_identities',
  'users',
] as const;

export async function assertEmpty(
  tx: Prisma.TransactionClient,
  userId: string,
  account: boolean,
) {
  for (const table of account ? ACCOUNT_TABLES : RESET_TABLES) {
    const rows = await tx.$queryRawUnsafe<{ present: boolean }[]>(
      `SELECT EXISTS(SELECT 1 FROM "${table}" WHERE ${table === 'users' ? 'id' : 'user_id'} = $1::uuid) AS present`,
      userId,
    );
    if (!rows[0] || rows[0].present)
      throw new Error('Privacy inventory verification failed.');
  }
}

export async function eraseWorkspace(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  for (const table of RESET_TABLES) {
    if (table === 'memory_versions') {
      await tx.$executeRaw`UPDATE memories SET active_version_id = NULL, superseded_by_memory_id = NULL WHERE user_id = ${userId}::uuid`;
      await tx.$executeRaw`UPDATE journal_entries SET current_version_id = NULL WHERE user_id = ${userId}::uuid`;
    }
    await tx.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE user_id = $1::uuid`,
      userId,
    );
  }
}
