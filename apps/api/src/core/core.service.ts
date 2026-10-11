import { enqueueReindex } from '../search/scheduling';
import { removeEvidence } from '../generation/evidence';
import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { validLocale, validTimezone } from '../auth/session.service';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { Prisma } from '../generated/prisma/client';
import { notFound, Problem } from '../http/problem';
import { assertVersion } from '../http/validation';
import {
  conversationResponse,
  messageResponse,
  userResponse,
  type ConversationCreate,
  type ConversationPatch,
  type ConversationQuery,
  type MessageCreate,
  type PageQuery,
  type ProfilePatch,
} from './contracts';
import { CursorService } from './cursor.service';
import { IdempotencyService } from './idempotency.service';
import { MemoryWorker } from '../memory/worker';
import { deleteSourceMemories } from '../memory/persistence';
import { processingView } from '../memory/contracts';
import { MEMORY_ENV, type MemoryEnvironment } from '../memory/config';
import {
  assertNoActiveGeneration,
  cancelConversationAttempts,
} from '../generation/generation-state';

@Injectable()
export class CoreService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UnitOfWork) private readonly uow: UnitOfWork,
    @Inject(CursorService) private readonly cursors: CursorService,
    @Inject(IdempotencyService) private readonly receipts: IdempotencyService,
    @Inject(MemoryWorker) private readonly memories: MemoryWorker,
    @Inject(MEMORY_ENV) private readonly memoryEnv: MemoryEnvironment,
  ) {}
  async me(auth: AuthContext) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
    });
    if (!user) throw notFound();
    return userResponse(user);
  }
  async patchMe(auth: AuthContext, body: ProfilePatch, version?: string) {
    if (Object.values(body).every((value) => value === undefined))
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'At least one editable field is required.',
      );
    if (
      (body.timezone !== undefined && !validTimezone(body.timezone)) ||
      (body.locale !== undefined && !validLocale(body.locale))
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Use an IANA timezone and valid locale.',
      );
    return this.uow.run(auth, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
      });
      assertVersion(user.version, version);
      return userResponse(
        await tx.user.update({
          where: { id: auth.userId },
          data: {
            ...body,
            ...(body.locale
              ? { locale: Intl.getCanonicalLocales(body.locale)[0] }
              : {}),
            version: { increment: 1 },
          },
        }),
      );
    });
  }
  createConversation(
    auth: AuthContext,
    body: ConversationCreate,
    key?: string,
  ) {
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        'conversations:create',
        key,
        { title: body.title ?? null },
        async () => {
          const c = await tx.conversation.create({
            data: {
              userId: auth.userId,
              title: body.title ?? null,
              titleSource: body.title ? 'USER' : null,
            },
          });
          return { conversationId: c.id, response: conversationResponse(c) };
        },
      ),
    );
  }
  private async ownedConversation(
    client: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const c = await client.conversation.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    return c;
  }
  async getConversation(auth: AuthContext, id: string) {
    return conversationResponse(
      await this.ownedConversation(this.prisma, auth.userId, id),
    );
  }
  async listConversations(auth: AuthContext, query: ConversationQuery) {
    const limit = this.cursors.limit(query);
    const status = query.status ?? 'active';
    const scope = `${auth.userId}:conversations:${status}`;
    const position = this.cursors.decode(query.cursor, scope);
    const where: Prisma.ConversationWhereInput = {
      userId: auth.userId,
      ...(status === 'all'
        ? {}
        : { archivedAt: status === 'active' ? null : { not: null } }),
    };
    if (position) {
      if (
        position.length !== 2 ||
        !Number.isFinite(Date.parse(position[0]!)) ||
        !/^[0-9a-f-]{36}$/.test(position[1]!)
      )
        throw new Problem(
          422,
          'INVALID_CURSOR',
          'Invalid conversation cursor.',
        );
      const date = new Date(position[0]!);
      where.OR = [
        { lastActivityAt: { lt: date } },
        { lastActivityAt: date, id: { lt: position[1] } },
      ];
    }
    const rows = await this.prisma.conversation.findMany({
      where,
      orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      data: page.map(conversationResponse),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [
                last.lastActivityAt.toISOString(),
                last.id,
              ])
            : null,
      },
    };
  }
  patchConversation(
    auth: AuthContext,
    id: string,
    body: ConversationPatch,
    version?: string,
  ) {
    return this.uow.run(auth, async (tx) => {
      const c = await this.ownedConversation(tx, auth.userId, id);
      assertVersion(c.version, version);
      if (Object.values(body).every((value) => value === undefined))
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'At least one editable field is required.',
        );
      if (body.archived === true)
        await cancelConversationAttempts(tx, auth.userId, id);
      return conversationResponse(
        await tx.conversation.update({
          where: { id },
          data: {
            ...(body.title !== undefined
              ? { title: body.title, titleSource: body.title ? 'USER' : null }
              : {}),
            ...(body.archived !== undefined
              ? {
                  archivedAt: body.archived
                    ? (c.archivedAt ?? new Date())
                    : null,
                }
              : {}),
            version: { increment: 1 },
          },
        }),
      );
    });
  }
  deleteConversation(auth: AuthContext, id: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const c = await this.ownedConversation(tx, auth.userId, id);
      assertVersion(c.version, version);
      await this.receipts.retire(tx, auth.userId, { conversationId: id });
      await deleteSourceMemories(
        tx,
        auth.userId,
        { conversationId: id },
        this.receipts,
      );
      await removeEvidence(tx, auth.userId, {
        attempt: { conversationId: id },
      });
      await tx.generationAttempt.deleteMany({
        where: { userId: auth.userId, conversationId: id },
      });
      await tx.message.deleteMany({
        where: { userId: auth.userId, conversationId: id },
      });
      await tx.conversation.delete({ where: { id } });
    });
  }
  async listMessages(auth: AuthContext, id: string, query: PageQuery) {
    await this.ownedConversation(this.prisma, auth.userId, id);
    const limit = this.cursors.limit(query);
    const scope = `${auth.userId}:messages:${id}`;
    const position = this.cursors.decode(query.cursor, scope);
    if (
      position &&
      (position.length !== 1 ||
        !/^[1-9]\d*$/.test(position[0]!) ||
        BigInt(position[0]!) > 9223372036854775807n)
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid message cursor.');
    const rows = await this.prisma.message.findMany({
      where: {
        userId: auth.userId,
        conversationId: id,
        ...(position ? { sequence: { gt: BigInt(position[0]!) } } : {}),
      },
      orderBy: { sequence: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      data: await this.withProcessing(auth.userId, page),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [last.sequence.toString()])
            : null,
      },
    };
  }
  private async withProcessing(
    userId: string,
    messages: Parameters<typeof messageResponse>[0][],
  ) {
    const attempts = await this.prisma.generationAttempt.findMany({
      where: {
        userId,
        assistantMessageId: { in: messages.map((m) => m.id) },
        status: 'COMPLETED',
      },
      select: {
        assistantMessageId: true,
        retrievalStatus: true,
        retrievalMode: true,
        _count: { select: { evidence: true } },
      },
    });
    const jobs = await this.prisma.job.findMany({
      where: {
        userId,
        type: 'EXTRACT_MEMORIES',
        sourceMessageId: { in: messages.map((m) => m.id) },
      },
      orderBy: { createdAt: 'desc' },
    });
    return messages.map((m) => ({
      ...messageResponse(m),
      ...(() => {
        const a = attempts.find((a) => a.assistantMessageId === m.id);
        return {
          sourceCount: a?._count.evidence ?? 0,
          retrievalStatus: a?.retrievalStatus ?? null,
          retrievalMode: a?.retrievalMode ?? null,
        };
      })(),
      memoryProcessing: processingView(
        jobs.find((j) => j.sourceMessageId === m.id) ?? null,
        this.memoryEnv.retryCooldownMs,
      ),
    }));
  }
  createMessage(
    auth: AuthContext,
    id: string,
    body: MessageCreate,
    key?: string,
  ) {
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        `messages:create:${id}`,
        key,
        { content: body.content },
        async () => {
          const c = await this.ownedConversation(tx, auth.userId, id);
          if (c.archivedAt)
            throw new Problem(
              409,
              'CONVERSATION_ARCHIVED',
              'Restore this conversation before adding messages.',
            );
          await assertNoActiveGeneration(tx, auth.userId, id);
          const createdAt = new Date(
            Math.max(Date.now(), c.lastActivityAt.getTime()),
          );
          const m = await tx.message.create({
            data: {
              userId: auth.userId,
              conversationId: id,
              content: body.content,
              role: 'USER',
              sequence: c.nextMessageSequence,
              createdAt,
            },
          });
          await enqueueReindex(tx, auth.userId, {
            messageId: m.id,
            role: 'USER',
          });
          const processing = await this.memories.enqueue(tx, auth.userId, m.id);
          // Activity and ordering do not invalidate metadata edits in another tab.
          await tx.conversation.update({
            where: { id },
            data: {
              nextMessageSequence: { increment: 1 },
              lastActivityAt: m.createdAt,
              updatedAt: c.updatedAt,
            },
          });
          return {
            conversationId: id,
            messageId: m.id,
            response: {
              ...messageResponse(m),
              memoryProcessing: processingView(
                processing,
                this.memoryEnv.retryCooldownMs,
              ),
            },
          };
        },
      ),
    );
  }
  deleteMessage(auth: AuthContext, id: string) {
    return this.uow.run(auth, async (tx) => {
      const m = await tx.message.findFirst({
        where: { id, userId: auth.userId },
      });
      if (!m) throw notFound();
      await cancelConversationAttempts(tx, auth.userId, m.conversationId);
      await this.receipts.retire(tx, auth.userId, { messageId: id });
      await deleteSourceMemories(tx, auth.userId, [id], this.receipts);
      await tx.generationAttempt.updateMany({
        where: { userId: auth.userId, userMessageId: id },
        data: { userMessageId: null },
      });
      await tx.generationAttempt.updateMany({
        where: { userId: auth.userId, assistantMessageId: id },
        data: {
          assistantMessageId: null,
          contextAssemblyVersion: null,
          contextPreparedAt: null,
          preparedEvidenceCount: null,
          retrievalStatus: null,
          retrievalMode: null,
          retrievalReason: null,
        },
      });
      await tx.message.delete({ where: { id } });
    });
  }
  async sources(auth: AuthContext, id: string) {
    try {
      return await this.uow.run(auth, async (tx) => {
        const message = await tx.message.findFirst({
          where: {
            id,
            userId: auth.userId,
            role: 'ASSISTANT',
            conversation: { userId: auth.userId },
          },
        });
        if (!message) throw notFound();
        const rows = await tx.generationEvidence.findMany({
          where: {
            userId: auth.userId,
            attempt: {
              assistantMessageId: id,
              status: 'COMPLETED',
              userId: auth.userId,
            },
          },
          orderBy: { ordinal: 'asc' },
          include: {
            memory: { select: { activeVersionId: true } },
            memoryVersion: {
              select: {
                version: true,
                type: true,
                validFrom: true,
                validUntil: true,
              },
            },
            goal: { select: { version: true } },
            project: { select: { version: true } },
            journalEntry: { select: { materialRevision: true } },
            message: {
              select: {
                conversationId: true,
                conversation: { select: { title: true } },
              },
            },
          },
        });
        return {
          data: rows.map((r) => ({
            label: r.evidenceLabel,
            journalEntryId: r.journalEntryId,
            journalEntryVersionId: r.journalEntryVersionId,
            journalMaterialRevision: r.journalMaterialRevision,
            journalPartial: r.journalPartial,
            journalBodyStart: r.journalBodyStart,
            journalBodyEnd: r.journalBodyEnd,
            journalSnapshot: r.journalEntryId
              ? (JSON.parse(r.evidenceText) as {
                  kind: 'JOURNAL';
                  entryDate: string;
                  title: string | null;
                  body: string;
                  partial: boolean;
                })
              : null,
            kind: r.journalEntryId
              ? ('JOURNAL' as const)
              : r.memoryId
                ? ('MEMORY' as const)
                : r.goalId
                  ? ('GOAL' as const)
                  : r.projectId
                    ? ('PROJECT' as const)
                    : ('MESSAGE' as const),
            goalId: r.goalId,
            projectId: r.projectId,
            resourceVersion: r.goalVersion ?? r.projectVersion,
            currentResourceVersion:
              r.goal?.version ?? r.project?.version ?? null,
            changedSinceResponse: !!(
              (r.journalEntry &&
                r.journalEntry.materialRevision !==
                  r.journalMaterialRevision) ||
              (r.goal && r.goal.version !== r.goalVersion) ||
              (r.project && r.project.version !== r.projectVersion)
            ),
            snapshot:
              r.goalId || r.projectId
                ? (JSON.parse(r.evidenceText) as {
                    title: string;
                    description: string;
                    status: string;
                    targetDate?: string | null;
                  })
                : null,
            text: r.evidenceText,
            createdAt: r.sourceCreatedAt.toISOString(),
            memoryId: r.memoryId,
            memoryVersionId: r.memoryVersionId,
            memoryVersion: r.memoryVersion?.version ?? null,
            memoryType: r.memoryVersion?.type ?? null,
            historical:
              !!r.memory && r.memory.activeVersionId !== r.memoryVersionId,
            validFrom:
              r.memoryVersion?.validFrom?.toISOString().slice(0, 10) ?? null,
            validUntil:
              r.memoryVersion?.validUntil?.toISOString().slice(0, 10) ?? null,
            messageId: r.messageId,
            conversationId: r.message?.conversationId ?? null,
            conversationTitle: r.message?.conversation.title ?? null,
          })),
        };
      });
    } catch (e) {
      if (e instanceof Problem) throw e;
      throw new Problem(
        503,
        'SOURCES_UNAVAILABLE',
        'Sources are temporarily unavailable.',
      );
    }
  }
}
