import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import { notFound, Problem } from '../http/problem';
import { assertVersion } from '../http/validation';
import { Prisma } from '../generated/prisma/client';
import { MEMORY_ENV, type MemoryEnvironment } from './config';
import { dateBounds } from './domain';
import {
  appendVersion,
  removeMemory,
  revise,
  databaseNow,
  type Tx,
} from './persistence';
import {
  memoryView,
  versionView,
  processingView,
  type MemoryCreate,
  type MemoryCorrection,
  type MemoryPatch,
  type MemoryQuery,
} from './contracts';
import type { PageQuery } from '../core/contracts';

@Injectable()
export class MemoryService {
  constructor(
    @Inject(PrismaService) private db: PrismaService,
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(CursorService) private cursors: CursorService,
    @Inject(IdempotencyService) private receipts: IdempotencyService,
    @Inject(MEMORY_ENV) private env: MemoryEnvironment,
  ) {}
  async owned(tx: Tx, userId: string, id: string) {
    const m = await tx.memory.findFirst({
      where: { id, userId },
      include: { activeVersion: true },
    });
    if (!m) throw notFound();
    return m;
  }
  async get(auth: AuthContext, id: string) {
    return memoryView(await this.owned(this.db, auth.userId, id));
  }
  private validate(body: MemoryCorrection) {
    if ([...body.content].length > this.env.content)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        `Memory content must be at most ${this.env.content} characters.`,
      );
    try {
      dateBounds(body.validFrom, body.validUntil);
    } catch {
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Use valid ISO dates with an inclusive end on or after the start.',
      );
    }
  }
  create(auth: AuthContext, body: MemoryCreate, key?: string) {
    this.validate(body);
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        'memories:create',
        key,
        body,
        async () => {
          const m = await tx.memory.create({
            data: { userId: auth.userId, userImportance: body.userImportance },
          });
          const v = await appendVersion(
            tx,
            auth.userId,
            m.id,
            {
              ...body,
              content: body.content.trim(),
              validFrom: body.validFrom ?? null,
              validUntil: body.validUntil ?? null,
              aiImportance: 3,
              confidence: 1,
            },
            'USER_CREATED',
            { kind: 'USER_CREATED' },
          );
          await revise(tx, auth.userId);
          return {
            memoryId: m.id,
            memoryVersionId: v.id,
            response: memoryView(await this.owned(tx, auth.userId, m.id)),
          };
        },
      ),
    );
  }
  correct(
    auth: AuthContext,
    id: string,
    body: MemoryCorrection,
    key?: string,
    version?: string,
  ) {
    this.validate(body);
    return this.uow.run(auth, async (tx) => {
      await this.owned(tx, auth.userId, id);
      return this.receipts.create(
        tx,
        auth.userId,
        `memories:correct:${id}`,
        key,
        { body, version },
        async () => {
          const m = await this.owned(tx, auth.userId, id);
          assertVersion(m.version, version);
          const v = await appendVersion(
            tx,
            auth.userId,
            id,
            {
              ...body,
              content: body.content.trim(),
              validFrom: body.validFrom ?? null,
              validUntil: body.validUntil ?? null,
              aiImportance: m.activeVersion!.aiImportance,
              confidence: 1,
            },
            'USER_CORRECTION',
            { kind: 'USER_CORRECTION' },
          );
          await tx.memory.update({
            where: { id },
            data: { version: { increment: 1 } },
          });
          await revise(tx, auth.userId);
          return {
            memoryId: id,
            memoryVersionId: v.id,
            response: memoryView(await this.owned(tx, auth.userId, id)),
          };
        },
      );
    });
  }
  patch(auth: AuthContext, id: string, body: MemoryPatch, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const m = await this.owned(tx, auth.userId, id);
      assertVersion(m.version, version);
      if (body.userImportance === undefined && body.archived === undefined)
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Supply an editable field.',
        );
      if (body.archived !== undefined && m.status === 'SUPERSEDED')
        throw new Problem(
          409,
          'MEMORY_SUPERSEDED',
          'Historical Memory cannot be archived or restored.',
        );
      await tx.memory.update({
        where: { id },
        data: {
          userImportance: body.userImportance,
          ...(body.archived === undefined
            ? {}
            : { status: body.archived ? 'ARCHIVED' : 'ACTIVE' }),
          version: { increment: 1 },
        },
      });
      await revise(tx, auth.userId);
      return memoryView(await this.owned(tx, auth.userId, id));
    });
  }
  remove(auth: AuthContext, id: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const m = await this.owned(tx, auth.userId, id);
      assertVersion(m.version, version);
      await removeMemory(tx, auth.userId, id, this.receipts);
      await revise(tx, auth.userId);
    });
  }
  async list(auth: AuthContext, q: MemoryQuery) {
    const limit = this.cursors.limit(q),
      status = q.status ?? 'active',
      scope = `${auth.userId}:memories:${status}:${q.type ?? 'all'}`;
    const position = this.cursors.decode(q.cursor, scope);
    if (
      position &&
      (position.length !== 2 ||
        !Number.isFinite(Date.parse(position[0]!)) ||
        !/^[0-9a-f-]{36}$/.test(position[1]!))
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid Memory cursor.');
    const where: Prisma.MemoryWhereInput = {
      userId: auth.userId,
      ...(status === 'all'
        ? {}
        : {
            status: status.toUpperCase() as
              'ACTIVE' | 'ARCHIVED' | 'SUPERSEDED',
          }),
      ...(q.type ? { activeVersion: { type: q.type } } : {}),
      ...(position
        ? {
            OR: [
              { updatedAt: { lt: new Date(position[0]!) } },
              { updatedAt: new Date(position[0]!), id: { lt: position[1]! } },
            ],
          }
        : {}),
    };
    const rows = await this.db.memory.findMany({
      where,
      include: { activeVersion: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map(memoryView),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [
                last.updatedAt.toISOString(),
                last.id,
              ])
            : null,
      },
    };
  }
  async versions(auth: AuthContext, id: string, q: PageQuery) {
    await this.owned(this.db, auth.userId, id);
    const scope = `${auth.userId}:versions:${id}`,
      limit = this.cursors.limit(q),
      p = this.cursors.decode(q.cursor, scope);
    if (
      p &&
      (p.length !== 1 || !/^\d+$/.test(p[0]!) || Number(p[0]) > 2147483647)
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid version cursor.');
    const rows = await this.db.memoryVersion.findMany({
      where: {
        userId: auth.userId,
        memoryId: id,
        ...(p ? { version: { lt: Number(p[0]) } } : {}),
      },
      orderBy: { version: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map(versionView),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [String(last.version)])
            : null,
      },
    };
  }
  async provenance(
    auth: AuthContext,
    id: string,
    versionId: string,
    q: PageQuery,
  ) {
    if (
      !(await this.db.memoryVersion.findFirst({
        where: { id: versionId, memoryId: id, userId: auth.userId },
      }))
    )
      throw notFound();
    const scope = `${auth.userId}:provenance:${versionId}`,
      limit = this.cursors.limit(q),
      p = this.cursors.decode(q.cursor, scope);
    if (p && (p.length !== 1 || !/^[0-9a-f-]{36}$/.test(p[0]!)))
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid provenance cursor.');
    const rows = await this.db.memoryProvenance.findMany({
      where: {
        userId: auth.userId,
        memoryVersionId: versionId,
        ...(p ? { id: { gt: p[0]! } } : {}),
      },
      include: { message: { select: { conversationId: true } } },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map((p) => ({
        id: p.id,
        originKind: p.originKind,
        messageId: p.messageId,
        journalEntryId: p.journalEntryId,
        journalEntryVersionId: p.journalEntryVersionId,
        conversationId: p.message?.conversationId ?? null,
        sourceExcerpt: p.sourceExcerpt,
        sourceStart: p.sourceStart,
        sourceEnd: p.sourceEnd,
        originalTemporalExpression: p.originalTemporalExpression,
        resolvedTemporalValue: p.resolvedTemporalValue,
        createdAt: p.createdAt.toISOString(),
      })),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [last.id])
            : null,
      },
    };
  }
  async processing(auth: AuthContext, messageId: string) {
    if (
      !(await this.db.message.findFirst({
        where: { id: messageId, userId: auth.userId, role: 'USER' },
      }))
    )
      throw notFound();
    const j = await this.db.job.findFirst({
      where: {
        userId: auth.userId,
        type: 'EXTRACT_MEMORIES',
        sourceMessageId: messageId,
      },
      orderBy: { createdAt: 'desc' },
    });
    return { processing: processingView(j, this.env.retryCooldownMs) };
  }
  retry(auth: AuthContext, messageId: string, key?: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const m = await tx.message.findFirst({
        where: { id: messageId, userId: auth.userId, role: 'USER' },
      });
      if (!m) throw notFound();
      return this.receipts.create(
        tx,
        auth.userId,
        `memory:retry:${messageId}`,
        key,
        { version },
        async () => {
          const j = await tx.job.findFirst({
            where: {
              userId: auth.userId,
              type: 'EXTRACT_MEMORIES',
              sourceMessageId: messageId,
            },
            orderBy: { createdAt: 'desc' },
          });
          if (!j) throw notFound();
          assertVersion(j.version, version);
          const now = await databaseNow(tx);
          if (j.status !== 'FAILED')
            throw new Problem(
              409,
              'PROCESSING_NOT_FAILED',
              'Only failed processing can be retried.',
            );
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
            messageId,
            conversationId: m.conversationId,
            response: {
              processing: processingView(updated, this.env.retryCooldownMs),
            },
          };
        },
      );
    });
  }
}
