import type { Prisma, MessageRole } from '../generated/prisma/client';
import { INDEX_VERSION } from './config';
type Tx = Prisma.TransactionClient;
export type IndexSource =
  | { memoryId: string; messageId?: never; role?: never }
  | { messageId: string; role: MessageRole; memoryId?: never };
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
      indexVersion: INDEX_VERSION,
    },
  });
}
export async function removeMemoryIndex(
  tx: Tx,
  userId: string,
  memoryId: string,
) {
  await tx.job.deleteMany({ where: { userId, sourceMemoryId: memoryId } });
  await tx.searchDocument.deleteMany({ where: { userId, memoryId } });
}
