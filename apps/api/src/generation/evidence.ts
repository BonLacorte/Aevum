import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { UnitOfWork } from '../database/unit-of-work';
import type {
  GenerationAttempt,
  GenerationEvidence,
  Prisma,
} from '../generated/prisma/client';
import { RetrievalService, type RetrievalHit } from '../search/retrieval';
import { ProviderFailure, type ConversationRequest } from './ai-provider';
import {
  CONTEXT_VERSION,
  evidenceHash,
  packEvidence,
  readRagEnvironment,
  type ContextState,
} from './personal-context';

const active = new Map<string, () => void>();
export function watchEvidence(attemptId: string, cancel: () => void) {
  active.set(attemptId, cancel);
  return () => {
    active.delete(attemptId);
  };
}
// Called under the same owner lock as canonical deletion and finalization.
export async function removeEvidence(
  tx: Prisma.TransactionClient,
  userId: string,
  filter: Prisma.GenerationEvidenceWhereInput,
) {
  const where = { AND: [{ userId }, filter] };
  const dependent = await tx.generationAttempt.findMany({
    where: { userId, status: 'GENERATING', evidence: { some: where } },
    select: { id: true },
  });
  for (const attempt of dependent) active.get(attempt.id)?.();
  // Remote-process watchers observe this marker; do not overwrite completed history.
  await tx.generationAttempt.updateMany({
    where: {
      userId,
      id: { in: dependent.map((a) => a.id) },
      status: 'GENERATING',
    },
    data: { failureCode: 'AI_CONTEXT_CHANGED' },
  });
  await tx.generationEvidence.deleteMany({ where });
}
export type PreparedContext = {
  manifest: GenerationEvidence[];
  state: ContextState;
  request: ConversationRequest;
};
@Injectable()
export class EvidenceService {
  constructor(
    @Inject(UnitOfWork) private readonly uow: UnitOfWork,
    @Inject(RetrievalService) private readonly retrieval: RetrievalService,
  ) {}
  async prepare(
    auth: AuthContext,
    attempt: GenerationAttempt,
    base: ConversationRequest,
    inputBudget: number,
    signal: AbortSignal,
    deadline: number,
  ): Promise<PreparedContext> {
    const query = base.messages.at(-1)!.content;
    let hits: RetrievalHit[] = [];
    let state: ContextState = {
      retrievalStatus: 'UNAVAILABLE',
      retrievalMode: 'NONE',
      retrievalReason: 'RETRIEVAL_UNAVAILABLE',
    };
    if (this.retrieval.queryTooLarge(query))
      state.retrievalReason = 'RETRIEVAL_QUERY_TOO_LARGE';
    else {
      try {
        const retrievalAbort = new AbortController();
        const combined = AbortSignal.any([signal, retrievalAbort.signal]);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => {
              retrievalAbort.abort();
              reject(new Error('timeout'));
            },
            Math.max(1, deadline - Date.now() - 1000),
          );
        });
        let result;
        try {
          result = await Promise.race([
            this.retrieval.retrieve(
              auth,
              { query, purpose: 'PERSONAL_CONTEXT', topK: 50 },
              combined,
            ),
            timeout,
          ]);
        } finally {
          clearTimeout(timer);
          retrievalAbort.abort();
        }
        hits = result.hits;
        const reason = result.degradedReason;
        const successful =
          !reason ||
          ['EMBEDDINGS_DISABLED', 'NO_ELIGIBLE_MEMORIES'].includes(reason);
        state = {
          retrievalStatus: successful ? 'COMPLETED' : 'DEGRADED',
          retrievalMode: result.mode,
          retrievalReason:
            reason &&
            [
              'EMBEDDINGS_DISABLED',
              'NO_ELIGIBLE_MEMORIES',
              'NO_COMPATIBLE_EMBEDDINGS',
              'EMBEDDING_CONFIGURATION_INVALID',
              'EMBEDDING_KEY_MISSING',
              'SEMANTIC_UNAVAILABLE',
            ].includes(reason)
              ? reason
              : null,
        };
      } catch {
        /* Never persist query/provider/error text. */
      }
    }
    const assertTime = () => {
      if (signal.aborted || Date.now() >= deadline)
        throw new ProviderFailure('AI_PREPARATION_TIMEOUT');
    };
    assertTime();
    return this.uow.run(
      auth,
      async (tx) => {
        assertTime();
        const current = await tx.generationAttempt.findFirst({
          where: {
            id: attempt.id,
            userId: auth.userId,
            status: 'GENERATING',
            deadlineAt: { gt: new Date() },
          },
        });
        if (!current) throw new ProviderFailure('AI_CANCELLED');
        const memories = new Map(
          (
            await tx.memory.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: hits
                    .filter((h) => h.sourceType === 'MEMORY')
                    .map((h) => h.sourceId),
                },
                status: 'ACTIVE',
              },
              include: { activeVersion: true },
            })
          ).map((m) => [m.id, m]),
        );
        const messages = new Map(
          (
            await tx.message.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: hits
                    .filter((h) => h.sourceType === 'MESSAGE')
                    .map((h) => h.sourceId),
                },
                role: 'USER',
                conversationId: { not: attempt.conversationId },
              },
            })
          ).map((m) => [m.id, m]),
        );
        const hydrated = hits.filter((h) => {
          if (h.sourceType === 'MESSAGE') return messages.has(h.sourceId);
          const m = memories.get(h.sourceId);
          return (
            m?.activeVersionId === h.sourceVersionId &&
            m?.activeVersion?.content === h.contentOrSnippet
          );
        });
        const packed = packEvidence(
          hydrated,
          attempt.conversationId,
          base,
          state,
          inputBudget,
          readRagEnvironment(process.env),
        );
        await tx.generationEvidence.deleteMany({
          where: { generationAttemptId: attempt.id, userId: auth.userId },
        });
        const manifest: GenerationEvidence[] = [];
        for (const [index, h] of packed.selected.entries()) {
          manifest.push(
            await tx.generationEvidence.create({
              data: {
                userId: auth.userId,
                generationAttemptId: attempt.id,
                ordinal: index + 1,
                evidenceLabel: `E${index + 1}`,
                memoryId: h.sourceType === 'MEMORY' ? h.sourceId : null,
                memoryVersionId:
                  h.sourceType === 'MEMORY' ? h.sourceVersionId : null,
                messageId: h.sourceType === 'MESSAGE' ? h.sourceId : null,
                sourceMessageRole: h.sourceType === 'MESSAGE' ? 'USER' : null,
                evidenceText: h.contentOrSnippet,
                evidenceHash: evidenceHash(h.contentOrSnippet),
                retrievalChannels: h.retrievalChannels,
                lexicalScore: h.lexicalScore,
                semanticScore: h.semanticScore,
                fusedScore: h.fusedScore,
                fusedRank: h.rank,
                sourceCreatedAt: new Date(h.canonicalMetadata.createdAt),
              },
            }),
          );
        }
        await tx.generationAttempt.update({
          where: { id: attempt.id },
          data: {
            ...state,
            contextAssemblyVersion: CONTEXT_VERSION,
            contextPreparedAt: new Date(),
            preparedEvidenceCount: manifest.length,
            failureCode: null,
          },
        });
        assertTime();
        return { manifest, state, request: packed.request };
      },
      { timeoutMs: Math.max(1, deadline - Date.now()), maxAttempts: 1 },
    );
  }
  async fence(
    tx: Prisma.TransactionClient,
    userId: string,
    attemptId: string,
    manifest: GenerationEvidence[],
  ) {
    const attempt = await tx.generationAttempt.findFirst({
      where: { id: attemptId, userId },
    });
    if (
      !attempt ||
      attempt.preparedEvidenceCount !== manifest.length ||
      !attempt.contextPreparedAt
    )
      return false;
    const rows = await tx.generationEvidence.findMany({
      where: { generationAttemptId: attemptId, userId },
      orderBy: { ordinal: 'asc' },
      include: { memory: true, memoryVersion: true, message: true },
    });
    if (rows.length !== manifest.length) return false;
    return rows.every((r, i) => {
      const original = manifest[i]!;
      if (
        r.id !== original.id ||
        r.ordinal !== original.ordinal ||
        r.evidenceLabel !== original.evidenceLabel ||
        r.evidenceHash !== original.evidenceHash ||
        evidenceHash(r.evidenceText) !== original.evidenceHash ||
        r.userId !== original.userId ||
        r.memoryId !== original.memoryId ||
        r.memoryVersionId !== original.memoryVersionId ||
        r.messageId !== original.messageId
      )
        return false;
      if (r.memoryId)
        return (
          r.memory?.userId === userId &&
          r.memory.status === 'ACTIVE' &&
          r.memory.activeVersionId === r.memoryVersionId &&
          r.memoryVersion?.content === original.evidenceText
        );
      return (
        r.message?.userId === userId &&
        r.message.role === 'USER' &&
        r.message.conversationId !== attempt.conversationId
      );
    });
  }
  validate(
    auth: AuthContext,
    attemptId: string,
    manifest: GenerationEvidence[],
  ) {
    return this.uow.run(auth, (tx) =>
      this.fence(tx, auth.userId, attemptId, manifest),
    );
  }
}
