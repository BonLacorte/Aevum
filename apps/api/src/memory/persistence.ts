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
  sources: string[] | { conversationId: string },
  receipts: IdempotencyService,
) {
  if (Array.isArray(sources) && !sources.length) return;
  const message: Prisma.MessageWhereInput = Array.isArray(sources)
    ? { id: { in: sources }, userId }
    : { conversationId: sources.conversationId, userId };
  if (
    !Array.isArray(sources) &&
    !(await tx.message.findFirst({ where: message, select: { id: true } }))
  )
    return;
  await removeEvidence(tx, userId, {
    OR: [{ message }, { attempt: { assistant: message } }],
  });
  await tx.job.deleteMany({ where: { userId, source: message } });
  await tx.searchDocument.deleteMany({ where: { userId, message } });
  await deleteSupport(tx, userId, { message }, receipts);
  await revise(tx, userId);
}
export async function deleteJournalSupport(
  tx: Tx,
  userId: string,
  journalEntryId: string,
  receipts: IdempotencyService,
) {
  await deleteSupport(tx, userId, { journalEntryId }, receipts);
  await revise(tx, userId);
}

/** Keyset batches stay inside the caller's owner-locked transaction. Each
 * affected Memory is processed exactly once, even with many source Messages. */
async function deleteSupport(
  tx: Tx,
  userId: string,
  source: Prisma.MemoryProvenanceWhereInput,
  receipts: IdempotencyService,
) {
  let after: string | undefined;
  for (;;) {
    const memories = await tx.memory.findMany({
      where: {
        userId,
        ...(after ? { id: { gt: after } } : {}),
        versions: { some: { provenance: { some: source } } },
      },
      select: { id: true, activeVersionId: true },
      orderBy: { id: 'asc' },
      take: 100,
    });
    if (!memories.length) break;
    after = memories.at(-1)!.id;
    const ids = memories.map((m) => m.id);
    await tx.memoryProvenance.deleteMany({
      where: {
        AND: [{ userId, memoryVersion: { memoryId: { in: ids } } }, source],
      },
    });
    const unsupportedActive = await tx.memoryVersion.findMany({
      where: {
        userId,
        id: {
          in: memories.flatMap((m) =>
            m.activeVersionId ? [m.activeVersionId] : [],
          ),
        },
        provenance: { none: {} },
      },
      select: { memoryId: true },
      take: 100,
    });
    const remove = new Set(unsupportedActive.map((v) => v.memoryId));
    for (const memory of memories) {
      if (remove.has(memory.id)) {
        await removeMemory(tx, userId, memory.id, receipts);
        continue;
      }
      for (;;) {
        const versions = await tx.memoryVersion.findMany({
          where: { userId, memoryId: memory.id, provenance: { none: {} } },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: 100,
        });
        if (!versions.length) break;
        const versionIds = versions.map((v) => v.id);
        if (
          await tx.searchDocument.findFirst({
            where: { userId, memoryVersionId: { in: versionIds } },
            select: { id: true },
          })
        ) {
          await removeMemoryIndex(tx, userId, memory.id);
          await enqueueReindex(tx, userId, { memoryId: memory.id });
        }
        await receipts.retire(tx, userId, {
          memoryVersionId: { in: versionIds },
        });
        await removeEvidence(tx, userId, {
          memoryVersionId: { in: versionIds },
        });
        await tx.memoryVersion.deleteMany({
          where: { userId, id: { in: versionIds } },
        });
      }
      await tx.memory.update({
        where: { id: memory.id },
        data: { version: { increment: 1 } },
      });
    }
  }
}
