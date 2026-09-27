import type { Prisma, MessageRole } from '../generated/prisma/client';
import { sourceIndexVersion } from './config';
type Tx = Prisma.TransactionClient;
export type IndexSource = {
  memoryId?: string;
  messageId?: string;
  goalId?: string;
  projectId?: string;
  role?: MessageRole;
} & (
  | {
      memoryId: string;
      messageId?: never;
      goalId?: never;
      projectId?: never;
      role?: never;
    }
  | {
      messageId: string;
      role: MessageRole;
      memoryId?: never;
      goalId?: never;
      projectId?: never;
    }
  | {
      goalId: string;
      memoryId?: never;
      messageId?: never;
      projectId?: never;
      role?: never;
    }
  | {
      projectId: string;
      memoryId?: never;
      messageId?: never;
      goalId?: never;
      role?: never;
    }
);
// Caller holds the user's write lock. A processing row never absorbs a newer write.
export async function enqueueReindex(
  tx: Tx,
  userId: string,
  source: IndexSource,
) {
  const where = {
    userId,
    type: 'REINDEX_SEARCH_DOCUMENT' as const,
    status: 'PENDING' as const,
    sourceMemoryId: source.memoryId ?? null,
    sourceMessageId: source.messageId ?? null,
    sourceGoalId: source.goalId ?? null,
    sourceProjectId: source.projectId ?? null,
  };
  const pending = await tx.job.findFirst({ where });
  if (pending) return pending;
  const [clock] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp() AS now`;
  return tx.job.create({
    data: {
      ...where,
      availableAt: clock!.now,
      sourceMessageRole: source.role ?? null,
      indexVersion: sourceIndexVersion(source),
    },
  });
}
export async function removeGoalProjectIndex(
  tx: Tx,
  userId: string,
  source: { goalId: string } | { projectId: string },
) {
  await tx.job.deleteMany({
    where: {
      userId,
      ...('goalId' in source
        ? { sourceGoalId: source.goalId }
        : { sourceProjectId: source.projectId }),
    },
  });
  await tx.searchDocument.deleteMany({ where: { userId, ...source } });
}
export async function removeMemoryIndex(
  tx: Tx,
  userId: string,
  memoryId: string,
) {
  await tx.job.deleteMany({ where: { userId, sourceMemoryId: memoryId } });
  await tx.searchDocument.deleteMany({ where: { userId, memoryId } });
}
