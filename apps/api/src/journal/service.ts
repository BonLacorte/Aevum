import { enqueueReindex } from '../search/scheduling';
import { invalidateEvidence, removeEvidence } from '../generation/evidence';
import { Inject, Injectable } from '@nestjs/common';
import { journalTags } from '@aevum/shared';
import type { AuthContext } from '../auth/auth-context';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import { notFound, Problem } from '../http/problem';
import { assertVersion } from '../http/validation';
import { Prisma } from '../generated/prisma/client';
import { MemoryWorker } from '../memory/worker';
import { MEMORY_ENV, type MemoryEnvironment } from '../memory/config';
import { processingView } from '../memory/contracts';
import {
  databaseNow,
  deleteJournalSupport,
  type Tx,
} from '../memory/persistence';
import {
  fields,
  snapshot,
  history,
  localDate,
  type JournalCreate,
  type JournalPatch,
  type JournalQuery,
} from './contracts';
import { targetDate } from '../goals-projects/contracts';
import type { PageQuery } from '../core/contracts';
@Injectable()
export class JournalService {
  constructor(
    @Inject(PrismaService) private db: PrismaService,
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(CursorService) private cursors: CursorService,
    @Inject(IdempotencyService) private receipts: IdempotencyService,
    @Inject(MemoryWorker) private worker: MemoryWorker,
    @Inject(MEMORY_ENV) private env: MemoryEnvironment,
  ) {}
  async owned(tx: Tx, userId: string, id: string) {
    const entry = await tx.journalEntry.findFirst({
      where: { id, userId },
      include: { currentVersion: true },
    });
    if (!entry?.currentVersion) throw notFound();
    return entry;
  }
  private job(tx: Tx, userId: string, id: string, revision: number) {
    return tx.job.findFirst({
      where: {
        userId,
        type: 'EXTRACT_MEMORIES',
        sourceJournalEntryId: id,
        sourceJournalRevision: revision,
        OR: [
          { lastErrorCode: null },
          { lastErrorCode: { not: 'MEMORY_SOURCE_STALE' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }
  async view(tx: Tx, userId: string, id: string) {
    const e = await this.owned(tx, userId, id),
      j = await this.job(tx, userId, id, e.materialRevision);
    return {
      id: e.id,
      version: e.version,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
      currentVersion: snapshot(e.currentVersion!),
      processing: processingView(j, this.env.retryCooldownMs),
    };
  }
  get(auth: AuthContext, id: string) {
    return this.view(this.db, auth.userId, id);
  }
  create(auth: AuthContext, body: JournalCreate, key?: string) {
    if (typeof body.body !== 'string')
      throw new Problem(422, 'VALIDATION_FAILED', 'Body is required.');
    const data = fields(body);
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        'journal:create',
        key,
        {
          title: data.title ?? null,
          body: data.body,
          entryDate: body.entryDate ?? null,
          tags: data.tags ?? [],
        },
        async () => {
          const user = await tx.user.findUniqueOrThrow({
            where: { id: auth.userId },
          });
          const entry = await tx.journalEntry.create({
            data: { userId: auth.userId },
          });
          const version = await tx.journalEntryVersion.create({
            data: {
              userId: auth.userId,
              journalEntryId: entry.id,
              ordinal: 1,
              materialRevision: 1,
              title: data.title ?? null,
              body: body.body,
              entryDate:
                data.entryDate ??
                localDate(await databaseNow(tx), user.timezone),
              tags: data.tags ?? [],
              tagKeys: data.tagKeys ?? [],
            },
          });
          await tx.journalEntry.update({
            where: { id: entry.id },
            data: { currentVersionId: version.id },
          });
          await enqueueReindex(tx, auth.userId, { journalEntryId: entry.id });
          await this.worker.enqueueJournal(
            tx,
            auth.userId,
            entry.id,
            version.id,
            1,
          );
          return {
            journalEntryId: entry.id,
            response: await this.view(tx, auth.userId, entry.id),
          };
        },
      ),
    );
  }
  patch(auth: AuthContext, id: string, body: JournalPatch, version?: string) {
    const data = fields(body);
    return this.uow.run(auth, async (tx) => {
      const e = await this.owned(tx, auth.userId, id);
      assertVersion(e.version, version);
      const old = e.currentVersion!;
      const next = {
        entryDate: data.entryDate ?? old.entryDate,
        title: data.title === undefined ? old.title : data.title,
        body: data.body ?? old.body,
        tags: data.tags ?? old.tags,
        tagKeys: data.tagKeys ?? old.tagKeys,
      };
      const material =
        next.body !== old.body ||
        next.title !== old.title ||
        next.entryDate.getTime() !== old.entryDate.getTime();
      if (
        !material &&
        JSON.stringify(next.tags) === JSON.stringify(old.tags) &&
        JSON.stringify(next.tagKeys) === JSON.stringify(old.tagKeys)
      )
        return this.view(tx, auth.userId, id);
      const revision = e.materialRevision + Number(material);
      const v = await tx.journalEntryVersion.create({
        data: {
          ...next,
          userId: auth.userId,
          journalEntryId: id,
          ordinal: old.ordinal + 1,
          materialRevision: revision,
        },
      });
      await tx.journalEntry.update({
        where: { id },
        data: {
          currentVersionId: v.id,
          materialRevision: revision,
          version: { increment: 1 },
        },
      });
      if (material) {
        await invalidateEvidence(tx, auth.userId, { journalEntryId: id });
        await enqueueReindex(tx, auth.userId, { journalEntryId: id });
        await deleteJournalSupport(tx, auth.userId, id, this.receipts);
        await tx.job.updateMany({
          where: {
            userId: auth.userId,
            type: 'EXTRACT_MEMORIES',
            sourceJournalEntryId: id,
            status: { in: ['PENDING', 'PROCESSING'] },
          },
          data: {
            status: 'FAILED',
            lastErrorCode: 'MEMORY_SOURCE_STALE',
            completedAt: await databaseNow(tx),
            lockedAt: null,
            lockExpiresAt: null,
            leaseToken: null,
            version: { increment: 1 },
          },
        });
        await this.worker.enqueueJournal(tx, auth.userId, id, v.id, revision);
      }
      return this.view(tx, auth.userId, id);
    });
  }
  remove(auth: AuthContext, id: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const e = await this.owned(tx, auth.userId, id);
      assertVersion(e.version, version);
      await removeEvidence(tx, auth.userId, { journalEntryId: id });
      await deleteJournalSupport(tx, auth.userId, id, this.receipts);
      await tx.job.deleteMany({
        where: { userId: auth.userId, sourceJournalEntryId: id },
      });
      await tx.searchDocument.deleteMany({
        where: { userId: auth.userId, journalEntryId: id },
      });
      await this.receipts.retire(tx, auth.userId, { journalEntryId: id });
      await tx.journalEntry.update({
        where: { id },
        data: { currentVersionId: null },
      });
      await tx.journalEntryVersion.deleteMany({
        where: { userId: auth.userId, journalEntryId: id },
      });
      await tx.journalEntry.delete({ where: { id } });
    });
  }
  async list(auth: AuthContext, q: JournalQuery) {
    const from = targetDate(q.dateFrom),
      to = targetDate(q.dateTo);
    if (from && to && from > to)
      throw new Problem(422, 'VALIDATION_FAILED', 'Date range is inverted.');
    let keys: string[];
    try {
      keys = journalTags(q.tag ?? []).tagKeys;
    } catch {
      throw new Problem(422, 'VALIDATION_FAILED', 'Invalid tag filters.');
    }
    const scope = JSON.stringify([
      auth.userId,
      'journal',
      q.dateFrom ?? null,
      q.dateTo ?? null,
      keys,
    ]);
    const p = this.cursors.decode(q.cursor, scope),
      limit = this.cursors.limit(q);
    if (
      p &&
      (p.length !== 3 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p[0]!) ||
        !Number.isFinite(Date.parse(p[0]!)) ||
        !Number.isFinite(Date.parse(p[1]!)) ||
        !/^[0-9a-f-]{36}$/.test(p[2]!))
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid Journal cursor.');
    const where: Prisma.JournalEntryWhereInput = {
      userId: auth.userId,
      currentVersion: {
        entryDate: { gte: from ?? undefined, lte: to ?? undefined },
        tagKeys: { hasEvery: keys },
      },
      ...(p
        ? {
            OR: [
              { currentVersion: { entryDate: { lt: new Date(p[0]!) } } },
              {
                currentVersion: { entryDate: new Date(p[0]!) },
                updatedAt: { lt: new Date(p[1]!) },
              },
              {
                currentVersion: { entryDate: new Date(p[0]!) },
                updatedAt: new Date(p[1]!),
                id: { lt: p[2]! },
              },
            ],
          }
        : {}),
    };
    const rows = await this.db.journalEntry.findMany({
      where,
      include: { currentVersion: true },
      orderBy: [
        { currentVersion: { entryDate: 'desc' } },
        { updatedAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit + 1,
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map((e) => ({
        id: e.id,
        version: e.version,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
        currentVersion: history(e.currentVersion!),
      })),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [
                last.currentVersion!.entryDate.toISOString().slice(0, 10),
                last.updatedAt.toISOString(),
                last.id,
              ])
            : null,
      },
    };
  }
  async versions(auth: AuthContext, id: string, q: PageQuery) {
    await this.owned(this.db, auth.userId, id);
    const scope = `${auth.userId}:journal-history:${id}`,
      p = this.cursors.decode(q.cursor, scope),
      limit = this.cursors.limit(q);
    if (
      p &&
      (p.length !== 1 || !/^[1-9]\d*$/.test(p[0]!) || Number(p[0]) > 2147483647)
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid history cursor.');
    const rows = await this.db.journalEntryVersion.findMany({
      where: {
        userId: auth.userId,
        journalEntryId: id,
        ...(p ? { ordinal: { lt: Number(p[0]) } } : {}),
      },
      orderBy: { ordinal: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      data: page.map(history),
      page: {
        nextCursor:
          rows.length > limit
            ? this.cursors.encode(scope, [String(page.at(-1)!.ordinal)])
            : null,
      },
    };
  }
  async historical(auth: AuthContext, id: string, versionId: string) {
    const v = await this.db.journalEntryVersion.findFirst({
      where: { id: versionId, journalEntryId: id, userId: auth.userId },
    });
    if (!v) throw notFound();
    return snapshot(v);
  }
  async processing(auth: AuthContext, id: string) {
    return { processing: (await this.get(auth, id)).processing };
  }
  retry(
    auth: AuthContext,
    id: string,
    versionId: string,
    key?: string,
    version?: string,
  ) {
    return this.uow.run(auth, async (tx) => {
      const e = await this.owned(tx, auth.userId, id);
      if (e.currentVersionId !== versionId)
        throw new Problem(
          409,
          'JOURNAL_SOURCE_CHANGED',
          'Reload the current Journal version before retrying.',
        );
      return this.receipts.create(
        tx,
        auth.userId,
        `journal:retry:${id}:${versionId}`,
        key,
        { version },
        async () => {
          const j = await this.job(tx, auth.userId, id, e.materialRevision);
          if (!j) throw notFound();
          assertVersion(j.version, version);
          if (
            j.status !== 'FAILED' ||
            j.lastErrorCode === 'MEMORY_SOURCE_STALE'
          )
            throw new Problem(
              409,
              'PROCESSING_NOT_FAILED',
              'Only current failed processing can be retried.',
            );
          const now = await databaseNow(tx);
          if (
            j.lastRetriedAt &&
            now.getTime() - j.lastRetriedAt.getTime() < this.env.retryCooldownMs
          )
            throw new Problem(
              429,
              'RETRY_COOLDOWN',
              'Wait before retrying Memory processing.',
            );
          const updated = await tx.job.update({
            where: { id: j.id },
            data: {
              status: 'PENDING',
              maxAttempts: j.attemptCount + 1,
              availableAt: now,
              completedAt: null,
              lastErrorCode: null,
              lastRetriedAt: now,
              version: { increment: 1 },
            },
          });
          return {
            journalEntryId: id,
            response: {
              processing: processingView(updated, this.env.retryCooldownMs),
            },
          };
        },
      );
    });
  }
}
