import {
  Prisma,
  type MemoryAuthorKind,
  type ProvenanceOrigin,
} from '../generated/prisma/client';
import { contentHash, dateBounds, normalized, type Candidate } from './domain';
import { enqueueReindex, removeMemoryIndex } from '../search/scheduling';
import { IdempotencyService } from '../core/idempotency.service';
import { removeEvidence } from '../generation/evidence';

export type Tx = Prisma.TransactionClient;
export type MemoryOrigin = {
  kind: ProvenanceOrigin;
  messageId?: string;
  journalEntryId?: string;
  journalEntryVersionId?: string;
  candidate?: Candidate;
};
export async function databaseNow(tx: Tx): Promise<Date> {
  const [row] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp() AS now`;
  return row!.now;
}
export async function revise(tx: Tx, userId: string) {
  // Do not alter profile metadata/version when internal Memory state changes.
  await tx.$executeRaw`UPDATE users SET memory_revision = memory_revision + 1 WHERE id = ${userId}::uuid`;
}
export async function appendVersion(
  tx: Tx,
  userId: string,
  memoryId: string,
  c: Pick<
    Candidate,
    | 'type'
    | 'content'
    | 'aiImportance'
    | 'confidence'
    | 'validFrom'
    | 'validUntil'
  >,
  authorKind: MemoryAuthorKind,
  origin: MemoryOrigin,
) {
  // Active always holds the greatest allocated ordinal. Privacy cleanup deletes
  // the whole Memory if active loses support, so max+1 never reuses an ordinal.
  const latest = await tx.memoryVersion.aggregate({
    where: { memoryId, userId },
    _max: { version: true },
  });
  const v = await tx.memoryVersion.create({
    data: {
      userId,
      memoryId,
      version: (latest._max.version ?? 0) + 1,
      type: c.type,
      content: c.content,
      normalizedContent: normalized(c.content),
      contentHash: contentHash(c.content),
      aiImportance: c.aiImportance,
      confidence: c.confidence,
      ...dateBounds(c.validFrom, c.validUntil),
      authorKind,
    },
  });
  await addProvenance(tx, userId, v.id, origin);
  await tx.memory.update({
    where: { id: memoryId },
    data: { activeVersionId: v.id },
  });
  await enqueueReindex(tx, userId, { memoryId });
  return v;
}
export async function addProvenance(
  tx: Tx,
  userId: string,
  memoryVersionId: string,
  origin: MemoryOrigin,
) {
  const c = origin.candidate;
  if (
    (origin.messageId || origin.journalEntryVersionId) &&
    (await tx.memoryProvenance.findFirst({
      where: {
        userId,
        memoryVersionId,
        ...(origin.messageId
          ? { messageId: origin.messageId }
          : { journalEntryVersionId: origin.journalEntryVersionId }),
      },
    }))
  )
    return false;
  await tx.memoryProvenance.create({
    data: {
      userId,
      memoryVersionId,
      originKind: origin.kind,
      messageId: origin.messageId,
      journalEntryId: origin.journalEntryId,
      journalEntryVersionId: origin.journalEntryVersionId,
      sourceMessageRole: origin.messageId ? 'USER' : null,
      sourceExcerpt: c?.sourceExcerpt,
      sourceStart: c?.sourceStart,
      sourceEnd: c?.sourceEnd,
      originalTemporalExpression: c?.originalTemporalExpression,
      resolvedTemporalValue: c?.resolvedTemporalValue,
    },
  });
  return true;
}
export async function removeMemory(
  tx: Tx,
  userId: string,
  id: string,
  receipts: IdempotencyService,
) {
  await tx.memoryGoalRelation.deleteMany({ where: { userId, memoryId: id } });
  await tx.memoryProjectRelation.deleteMany({
    where: { userId, memoryId: id },
  });
  await removeMemoryIndex(tx, userId, id);
  await removeEvidence(tx, userId, { memoryId: id });
  await receipts.retire(tx, userId, { memoryId: id });
  await tx.memory.updateMany({
    where: { userId, supersededByMemoryId: id },
    data: { supersededByMemoryId: null, version: { increment: 1 } },
  });
  await tx.memory.update({ where: { id }, data: { activeVersionId: null } });
  await tx.memoryProvenance.deleteMany({
    where: { userId, memoryVersion: { memoryId: id } },
  });
  await tx.memoryVersion.deleteMany({ where: { userId, memoryId: id } });
  await tx.memory.delete({ where: { id } });
}
export async function deleteSourceMemories(
  tx: Tx,
  userId: string,
  messageIds: string[],
  receipts: IdempotencyService,
) {
  if (!messageIds.length) return;
  await removeEvidence(tx, userId, {
    OR: [
      { messageId: { in: messageIds } },
      { attempt: { assistantMessageId: { in: messageIds } } },
    ],
  });
  const affected = await tx.memoryVersion.findMany({
    where: { userId, provenance: { some: { messageId: { in: messageIds } } } },
    select: { memoryId: true },
  });
  await tx.job.deleteMany({
    where: { userId, sourceMessageId: { in: messageIds } },
  });
  await tx.searchDocument.deleteMany({
    where: { userId, messageId: { in: messageIds } },
  });
  await tx.memoryProvenance.deleteMany({
    where: { userId, messageId: { in: messageIds } },
  });
  await cleanupUnsupportedMemories(
    tx,
    userId,
    affected.map((v) => v.memoryId),
    receipts,
  );
  // Also invalidate interpretation snapshots that included a deleted prior Message.
  await revise(tx, userId);
}
export async function deleteJournalSupport(
  tx: Tx,
  userId: string,
  journalEntryId: string,
  receipts: IdempotencyService,
) {
  const affected = await tx.memoryVersion.findMany({
    where: { userId, provenance: { some: { journalEntryId } } },
    select: { memoryId: true },
  });
  await tx.memoryProvenance.deleteMany({ where: { userId, journalEntryId } });
  await cleanupUnsupportedMemories(
    tx,
    userId,
    affected.map((v) => v.memoryId),
    receipts,
  );
  await revise(tx, userId);
}
async function cleanupUnsupportedMemories(
  tx: Tx,
  userId: string,
  affected: string[],
  receipts: IdempotencyService,
) {
  for (const id of new Set(affected)) {
    const m = await tx.memory.findUniqueOrThrow({
      where: { id },
      include: {
        versions: { include: { _count: { select: { provenance: true } } } },
      },
    });
    const unsupported = m.versions.filter((v) => v._count.provenance === 0);
    if (unsupported.some((v) => v.id === m.activeVersionId))
      await removeMemory(tx, userId, id, receipts);
    else {
      for (const v of unsupported) {
        if (
          await tx.searchDocument.findFirst({
            where: { userId, memoryVersionId: v.id },
          })
        ) {
          await removeMemoryIndex(tx, userId, id);
          await enqueueReindex(tx, userId, { memoryId: id });
        }
        await receipts.retire(tx, userId, { memoryVersionId: v.id });
        await removeEvidence(tx, userId, { memoryVersionId: v.id });
        await tx.memoryVersion.delete({ where: { id: v.id } });
      }
      await tx.memory.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
    }
  }
}
