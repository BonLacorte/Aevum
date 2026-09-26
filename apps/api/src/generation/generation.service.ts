import { enqueueReindex } from '../search/scheduling';
import {
  EvidenceService,
  watchEvidence,
  type PreparedContext,
} from './evidence';
import { RAG_INSTRUCTIONS, RAG_PROMPT_VERSION } from './personal-context';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { IdempotencyService } from '../core/idempotency.service';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import type { GenerationAttempt, Prisma } from '../generated/prisma/client';
import { notFound, Problem } from '../http/problem';
import {
  AI_PROVIDER,
  ProviderFailure,
  type AIProvider,
  type ConversationRequest,
  type ProviderResult,
} from './ai-provider';
import { buildContext, tokenCounter, type PromptMessage } from './context';
import { assertNoActiveGeneration, expireAttempts } from './generation-state';
import type {
  AttemptSummary,
  GenerationEvent,
  GenerationStateResponse,
} from './contracts';

export const AI_RUNTIME = Symbol('AI_RUNTIME');
export interface GenerationRuntime {
  now(): number;
  random(): number;
  timeout(fn: () => void, ms: number): () => void;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}
export const generationRuntime: GenerationRuntime = {
  now: Date.now,
  random: Math.random,
  timeout(fn, ms) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
  sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new ProviderFailure('AI_CANCELLED'));
        return;
      }
      const cleanup = () => signal.removeEventListener('abort', aborted);
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
      const aborted = () => {
        clearTimeout(timer);
        cleanup();
        reject(new ProviderFailure('AI_CANCELLED'));
      };
      signal.addEventListener('abort', aborted, { once: true });
    });
  },
};
const summary = (a: GenerationAttempt): AttemptSummary => ({
  id: a.id,
  userMessageId: a.userMessageId,
  status: a.status,
  assistantMessageId: a.assistantMessageId,
  failureCode: a.failureCode,
  startedAt: a.startedAt.toISOString(),
  deadlineAt: a.deadlineAt.toISOString(),
});
export interface Admission {
  attempt: GenerationAttempt;
  request?: ConversationRequest;
}

@Injectable()
export class GenerationService implements OnApplicationBootstrap {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(UnitOfWork) private readonly uow: UnitOfWork,
    @Inject(IdempotencyService) private readonly receipts: IdempotencyService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
    @Inject(AI_PROVIDER) private readonly provider: AIProvider,
    @Inject(AI_RUNTIME) private readonly runtime: GenerationRuntime,
    @Inject(EvidenceService) private readonly evidence: EvidenceService,
  ) {}

  onApplicationBootstrap() {
    // Recovery is best effort; liveness and keyless startup do not depend on it.
    void this.db.generationAttempt
      .updateMany({
        where: { status: 'GENERATING', deadlineAt: { lte: new Date() } },
        data: {
          status: 'FAILED',
          failureCode: 'AI_GENERATION_INTERRUPTED',
          completedAt: new Date(),
        },
      })
      .catch(() => Logger.warn({ code: 'AI_RECOVERY_DEFERRED' }, 'Generation'));
  }

  private async conversation(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    id: string,
  ) {
    const conversation = await tx.conversation.findFirst({
      where: { id, userId: auth.userId },
    });
    if (!conversation) throw notFound();
    return conversation;
  }

  async state(auth: AuthContext, id: string): Promise<GenerationStateResponse> {
    return this.uow.run(auth, async (tx) => {
      const c = await this.conversation(tx, auth, id);
      await expireAttempts(tx, auth.userId);
      const active = await tx.generationAttempt.findFirst({
        where: {
          userId: auth.userId,
          conversationId: id,
          status: 'GENERATING',
        },
      });
      const latest = await tx.message.findFirst({
        where: { userId: auth.userId, conversationId: id },
        orderBy: { sequence: 'desc' },
      });
      const attempt = await tx.generationAttempt.findFirst({
        where: {
          userId: auth.userId,
          conversationId: id,
          ...(latest?.role === 'USER' ? { userMessageId: latest.id } : {}),
          status: { not: 'GENERATING' },
        },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      });
      const answered =
        latest?.role === 'USER' &&
        (await tx.generationAttempt.findFirst({
          where: {
            userId: auth.userId,
            userMessageId: latest.id,
            status: 'COMPLETED',
          },
        }));
      const reason = c.archivedAt
        ? 'CONVERSATION_ARCHIVED'
        : active
          ? 'GENERATION_ACTIVE'
          : !latest || latest.role !== 'USER'
            ? 'NO_ELIGIBLE_MESSAGE'
            : answered
              ? 'MESSAGE_ALREADY_ANSWERED'
              : null;
      return {
        activeAttempt: active ? summary(active) : null,
        latestAttempt: attempt ? summary(attempt) : null,
        userMessageId: latest?.role === 'USER' ? latest.id : null,
        eligible: reason === null,
        reason,
        reconcileAfterMs: this.env.aiReconcileMs,
      };
    });
  }

  async admit(
    auth: AuthContext,
    id: string,
    userMessageId: string,
    key?: string,
  ): Promise<Admission> {
    return this.uow.run(auth, async (tx) => {
      await this.conversation(tx, auth, id);
      const source = await tx.message.findFirst({
        where: { id: userMessageId, userId: auth.userId, conversationId: id },
      });
      if (!source) throw notFound();
      await expireAttempts(tx, auth.userId);
      let request: ConversationRequest | undefined;
      const receipt = await this.receipts.create(
        tx,
        auth.userId,
        `generations:create:${id}`,
        key,
        { userMessageId },
        async () => {
          const c = await this.conversation(tx, auth, id);
          if (c.archivedAt)
            throw new Problem(
              409,
              'CONVERSATION_ARCHIVED',
              'Restore this conversation before generating a response.',
            );
          await assertNoActiveGeneration(tx, auth.userId, id);
          const latest = await tx.message.findFirst({
            where: { userId: auth.userId, conversationId: id },
            orderBy: { sequence: 'desc' },
            select: { id: true },
          });
          if (source.role !== 'USER' || latest?.id !== source.id)
            throw new Problem(
              409,
              'MESSAGE_NOT_ELIGIBLE',
              'Only the latest unanswered user message can receive a response.',
            );
          if (
            await tx.generationAttempt.findFirst({
              where: {
                userId: auth.userId,
                userMessageId,
                status: 'COMPLETED',
              },
            })
          )
            throw new Problem(
              409,
              'MESSAGE_ALREADY_ANSWERED',
              'This user message has already received a completed response.',
            );
          if (!this.provider.available)
            throw new Problem(
              503,
              'AI_PROVIDER_UNAVAILABLE',
              'AI generation is not configured or is unavailable.',
            );
          const now = new Date(this.runtime.now());
          const where = { userId: auth.userId };
          const active = await tx.generationAttempt.count({
            where: { ...where, status: 'GENERATING' },
          });
          const minute = await tx.generationAttempt.count({
            where: {
              ...where,
              startedAt: { gte: new Date(now.getTime() - 60000) },
            },
          });
          const hour = await tx.generationAttempt.count({
            where: {
              ...where,
              startedAt: { gte: new Date(now.getTime() - 3600000) },
            },
          });
          if (
            active >= this.env.aiConcurrency ||
            minute >= this.env.aiPerMinute ||
            hour >= this.env.aiPerHour
          )
            throw new Problem(
              429,
              'AI_RATE_LIMITED',
              'Your generation limit has been reached. Try again later.',
            );
          const profile = await tx.user.findUniqueOrThrow({
            where: { id: auth.userId },
            select: { displayName: true, timezone: true, locale: true },
          });
          const history: PromptMessage[] = [];
          const count = tokenCounter(this.env.aiModel);
          let before = source.sequence;
          let used = 0;
          let full = false;
          while (!full) {
            const page = await tx.message.findMany({
              where: {
                userId: auth.userId,
                conversationId: id,
                sequence: { lt: before },
              },
              orderBy: { sequence: 'desc' },
              take: 50,
              select: { role: true, content: true, sequence: true },
            });
            for (const message of page) {
              used += count(message.content) + 32;
              if (used > this.env.aiInputTokens) {
                full = true;
                break;
              }
              history.push(message);
            }
            if (page.length < 50) break;
            before = page.at(-1)!.sequence;
          }
          const context = buildContext(
            profile,
            source,
            history,
            this.env.aiInputTokens - 512,
            this.env.aiModel,
            RAG_INSTRUCTIONS,
          );
          request = {
            instructions: context.instructions,
            messages: context.messages,
            model: this.env.aiModel,
            reasoning: this.env.aiReasoning,
            maxOutputTokens: this.env.aiOutputTokens,
          };
          const attempt = await tx.generationAttempt.create({
            data: {
              userId: auth.userId,
              conversationId: id,
              userMessageId,
              provider: 'openai',
              model: this.env.aiModel,
              promptVersion: RAG_PROMPT_VERSION,
              startedAt: now,
              deadlineAt: new Date(now.getTime() + this.env.aiDeadlineMs),
            },
          });
          return {
            conversationId: id,
            messageId: userMessageId,
            response: { generationAttemptId: attempt.id },
          };
        },
      );
      const attempt = await tx.generationAttempt.findFirst({
        where: {
          id: receipt.generationAttemptId,
          userId: auth.userId,
          conversationId: id,
        },
      });
      if (!attempt) throw notFound();
      if (!request && attempt.status === 'GENERATING')
        throw new Problem(
          409,
          'GENERATION_ACTIVE',
          'This request already has an active generation. Refresh generation state.',
        );
      return { attempt, request };
    });
  }

  private async terminal(
    auth: AuthContext,
    id: string,
    status: 'FAILED' | 'CANCELLED',
    code: string,
    timeoutMs = this.env.aiPersistenceMs,
  ) {
    return this.uow.retry(
      async (tx) => {
        await this.uow.lockUser(tx, auth.userId);
        await tx.generationAttempt.updateMany({
          where: { id, userId: auth.userId, status: 'GENERATING' },
          data: {
            status,
            failureCode: code,
            completedAt: new Date(this.runtime.now()),
          },
        });
        return tx.generationAttempt.findFirst({
          where: { id, userId: auth.userId },
        });
      },
      { timeoutMs, maxAttempts: 1 },
    );
  }

  private terminalEvent(
    attempt: GenerationAttempt,
    requestId: string,
  ): GenerationEvent {
    const base = { requestId, generationAttemptId: attempt.id };
    if (attempt.status === 'COMPLETED')
      return {
        ...base,
        type: 'completed',
        assistantMessageId: attempt.assistantMessageId,
      };
    if (attempt.status === 'CANCELLED') return { ...base, type: 'cancelled' };
    if (attempt.failureCode === 'ASSISTANT_PERSIST_FAILED')
      return {
        ...base,
        type: 'generated_but_not_saved',
        code: attempt.failureCode,
      };
    return {
      ...base,
      type: 'failed',
      code: attempt.failureCode ?? 'AI_GENERATION_FAILED',
      retryable: true,
    };
  }

  private async finalize(
    auth: AuthContext,
    attempt: GenerationAttempt,
    result: ProviderResult,
    signal: AbortSignal,
    requestId: string,
    prepared: PreparedContext,
  ): Promise<GenerationEvent> {
    const end = Math.min(
      attempt.deadlineAt.getTime(),
      this.runtime.now() + this.env.aiPersistenceMs,
    );
    for (
      let index = 0;
      index < this.env.aiPersistenceAttempts && this.runtime.now() < end;
      index++
    ) {
      try {
        const saved = await this.uow.run(
          auth,
          async (tx) => {
            const current = await tx.generationAttempt.findFirst({
              where: { id: attempt.id, userId: auth.userId },
            });
            if (!current) return null;
            if (
              current.status !== 'COMPLETED' &&
              !(await this.evidence.fence(
                tx,
                auth.userId,
                attempt.id,
                prepared.manifest,
              ))
            ) {
              await tx.generationAttempt.update({
                where: { id: current.id },
                data: {
                  status: 'FAILED',
                  failureCode: 'AI_CONTEXT_CHANGED',
                  completedAt: new Date(),
                },
              });
              return {
                ...current,
                status: 'FAILED' as const,
                failureCode: 'AI_CONTEXT_CHANGED',
              };
            }
            if (current.status !== 'GENERATING') return current;
            if (
              signal.aborted ||
              current.deadlineAt.getTime() <= this.runtime.now()
            ) {
              await tx.generationAttempt.updateMany({
                where: { id: current.id, status: 'GENERATING' },
                data: {
                  status: signal.aborted ? 'CANCELLED' : 'FAILED',
                  failureCode: signal.aborted
                    ? 'AI_CANCELLED'
                    : 'AI_GENERATION_INTERRUPTED',
                  completedAt: new Date(this.runtime.now()),
                },
              });
              return tx.generationAttempt.findUniqueOrThrow({
                where: { id: current.id },
              });
            }
            const c = await this.conversation(tx, auth, current.conversationId);
            if (c.archivedAt || !current.userMessageId)
              throw new ProviderFailure('AI_CANCELLED');
            const createdAt = new Date(
              Math.max(this.runtime.now(), c.lastActivityAt.getTime()),
            );
            const message = await tx.message.create({
              data: {
                userId: auth.userId,
                conversationId: c.id,
                role: 'ASSISTANT',
                content: result.text,
                sequence: c.nextMessageSequence,
                createdAt,
                provider: result.provider,
                model: result.model,
                providerRequestId: result.providerRequestId,
              },
            });
            await enqueueReindex(tx, auth.userId, {
              messageId: message.id,
              role: 'ASSISTANT',
            });
            await tx.conversation.update({
              where: { id: c.id },
              data: {
                nextMessageSequence: { increment: 1 },
                lastActivityAt: createdAt,
                updatedAt: c.updatedAt,
              },
            });
            const completed = await tx.generationAttempt.updateMany({
              where: {
                id: current.id,
                status: 'GENERATING',
                deadlineAt: { gt: new Date(this.runtime.now()) },
              },
              data: {
                status: 'COMPLETED',
                completedAt: new Date(),
                assistantMessageId: message.id,
                providerResponseId: result.providerResponseId,
                provider: result.provider,
                model: result.model,
                inputTokens: result.inputTokens,
                outputTokens: result.outputTokens,
                totalTokens: result.totalTokens,
                reasoningTokens: result.reasoningTokens,
                cachedInputTokens: result.cachedInputTokens,
              },
            });
            // Startup recovery can race this transaction without taking the user lock.
            // If it won, roll back the Assistant and activity update as well.
            if (completed.count !== 1)
              throw new ProviderFailure('AI_GENERATION_INTERRUPTED');
            return tx.generationAttempt.findUniqueOrThrow({
              where: { id: current.id },
            });
          },
          { timeoutMs: Math.max(1, end - this.runtime.now()), maxAttempts: 1 },
        );
        if (!saved)
          return {
            type: 'cancelled',
            requestId,
            generationAttemptId: attempt.id,
          };
        if (saved.failureCode === 'AI_CONTEXT_CHANGED')
          return {
            type: 'generated_but_not_saved',
            requestId,
            generationAttemptId: attempt.id,
            code: 'AI_CONTEXT_CHANGED',
          };
        return this.terminalEvent(saved, requestId);
      } catch (error) {
        if (error instanceof Problem && error.getStatus() === 401) {
          try {
            const state = await this.terminal(
              auth,
              attempt.id,
              'CANCELLED',
              'AI_CANCELLED',
              Math.max(1, end - this.runtime.now()),
            );
            return state
              ? this.terminalEvent(state, requestId)
              : {
                  type: 'cancelled',
                  requestId,
                  generationAttemptId: attempt.id,
                };
          } catch {
            break;
          }
        }
        // A retry checks the same Attempt under the same owner lock before inserting.
        // A lost commit acknowledgement therefore cannot duplicate a response.
      }
    }
    try {
      const state = await this.terminal(
        auth,
        attempt.id,
        signal.aborted ? 'CANCELLED' : 'FAILED',
        signal.aborted ? 'AI_CANCELLED' : 'ASSISTANT_PERSIST_FAILED',
        Math.max(1, end - this.runtime.now()),
      );
      if (!state)
        return {
          type: 'cancelled',
          requestId,
          generationAttemptId: attempt.id,
        };
      return this.terminalEvent(state, requestId);
    } catch {
      return {
        type: 'save_status_unconfirmed',
        requestId,
        generationAttemptId: attempt.id,
        code: 'ASSISTANT_SAVE_STATUS_UNCONFIRMED',
      };
    }
  }

  async run(
    auth: AuthContext,
    admission: Admission,
    requestId: string,
    browserSignal: AbortSignal,
    emit: (event: GenerationEvent) => Promise<void>,
  ): Promise<void> {
    const { attempt, request } = admission;
    const base = { requestId, generationAttemptId: attempt.id };
    if (!request) {
      await emit(this.terminalEvent(attempt, requestId));
      return;
    }
    const controller = new AbortController();
    const stop = new AbortController();
    let reason = 'AI_CANCELLED';
    const abort = (code: string) => {
      if (!controller.signal.aborted) {
        reason = code;
        controller.abort();
      }
    };
    const browserAbort = () => abort('AI_CANCELLED');
    browserSignal.addEventListener('abort', browserAbort, { once: true });
    if (browserSignal.aborted) browserAbort();
    const started = this.runtime.now();
    let visible = false;
    let length = 0;
    let result: ProviderResult | undefined;
    let clearFirst = () => {};
    let clearOverall = () => {};
    const clearDeadline = this.runtime.timeout(
      () => abort('AI_GENERATION_INTERRUPTED'),
      Math.max(1, attempt.deadlineAt.getTime() - this.runtime.now()),
    );
    let dispatched = false;
    const unwatch = watchEvidence(attempt.id, () => {
      if (dispatched) abort('AI_CONTEXT_CHANGED');
    });
    const watcher = (async () => {
      try {
        while (!stop.signal.aborted) {
          await this.runtime.sleep(this.env.aiReconcileMs, stop.signal);
          const alive = await this.uow.run(auth, async (tx) =>
            tx.generationAttempt.findFirst({
              where: {
                id: attempt.id,
                userId: auth.userId,
                status: 'GENERATING',
                deadlineAt: { gt: new Date(this.runtime.now()) },
              },
              select: { id: true, failureCode: true },
            }),
          );
          if (!alive) {
            abort('AI_CANCELLED');
            return;
          }
          if (dispatched && alive.failureCode === 'AI_CONTEXT_CHANGED') {
            abort('AI_CONTEXT_CHANGED');
            return;
          }
        }
      } catch {
        if (!stop.signal.aborted) abort('AI_GENERATION_INTERRUPTED');
      }
    })();
    try {
      await emit({
        ...base,
        type: 'started',
        userMessageId: attempt.userMessageId!,
      });
      const preparationEnd = Math.min(
        Date.now() + 10000,
        attempt.deadlineAt.getTime(),
      );
      const preparation = new AbortController();
      const clearPreparation = this.runtime.timeout(
        () => preparation.abort(),
        Math.max(1, preparationEnd - Date.now()),
      );
      let prepared: PreparedContext;
      let reprepared = false;
      try {
        prepared = await this.evidence.prepare(
          auth,
          attempt,
          request,
          this.env.aiInputTokens,
          AbortSignal.any([controller.signal, preparation.signal]),
          preparationEnd,
        );
        if (
          !(await this.evidence.validate(auth, attempt.id, prepared.manifest))
        ) {
          reprepared = true;
          prepared = await this.evidence.prepare(
            auth,
            attempt,
            request,
            this.env.aiInputTokens,
            AbortSignal.any([controller.signal, preparation.signal]),
            preparationEnd,
          );
          if (
            !(await this.evidence.validate(auth, attempt.id, prepared.manifest))
          )
            throw new ProviderFailure('AI_CONTEXT_CHANGED');
        }
      } finally {
        clearPreparation();
      }
      await emit({
        ...base,
        type: 'context',
        retrievalStatus: prepared.state.retrievalStatus,
        retrievalMode: prepared.state.retrievalMode,
        preparedEvidenceCount: prepared.manifest.length,
      });
      for (let retry = 0; ; retry++) {
        try {
          if (controller.signal.aborted) throw new ProviderFailure(reason);
          if (
            !(await this.evidence.validate(auth, attempt.id, prepared.manifest))
          ) {
            if (dispatched || reprepared)
              throw new ProviderFailure('AI_CONTEXT_CHANGED');
            reprepared = true;
            prepared = await this.evidence.prepare(
              auth,
              attempt,
              request,
              this.env.aiInputTokens,
              controller.signal,
              preparationEnd,
            );
            await emit({
              ...base,
              type: 'context',
              retrievalStatus: prepared.state.retrievalStatus,
              retrievalMode: prepared.state.retrievalMode,
              preparedEvidenceCount: prepared.manifest.length,
            });
            if (
              !(await this.evidence.validate(
                auth,
                attempt.id,
                prepared.manifest,
              ))
            )
              throw new ProviderFailure('AI_CONTEXT_CHANGED');
          }
          if (!dispatched) {
            if (Date.now() >= preparationEnd)
              throw new ProviderFailure('AI_PREPARATION_TIMEOUT');
            dispatched = true;
            clearFirst = this.runtime.timeout(
              () => abort('AI_FIRST_TEXT_TIMEOUT'),
              this.env.aiFirstTextMs,
            );
            clearOverall = this.runtime.timeout(
              () => abort('AI_GENERATION_TIMEOUT'),
              this.env.aiOverallMs,
            );
          }
          for await (const event of this.provider.streamConversation(
            prepared.request,
            controller.signal,
          )) {
            if (event.type === 'text_delta') {
              if (controller.signal.aborted) throw new ProviderFailure(reason);
              if (!event.text) continue;
              visible = true;
              clearFirst();
              length += [...event.text].length;
              if (length > 50000)
                throw new ProviderFailure('AI_OUTPUT_TOO_LARGE');
              await emit({ ...base, type: 'text_delta', text: event.text });
            } else {
              result = event.result;
              break;
            }
          }
          if (!result) throw new ProviderFailure('AI_STREAM_INTERRUPTED', true);
          if (!result.text.trim() || [...result.text].length > 50000)
            throw new ProviderFailure('AI_OUTPUT_INVALID');
          break;
        } catch (error) {
          if (
            controller.signal.aborted ||
            visible ||
            retry >= this.env.aiRetries ||
            !(error instanceof ProviderFailure) ||
            !error.retryable
          )
            throw error;
          const backoff = Math.max(
            error.retryAfterMs ?? 0,
            this.env.aiBackoffMs *
              2 ** retry *
              (1 + this.runtime.random() * 0.2),
          );
          await this.runtime.sleep(backoff, controller.signal);
        }
      }
      clearFirst();
      clearOverall();
      stop.abort();
      await watcher;
      const terminal = await this.finalize(
        auth,
        attempt,
        result,
        controller.signal,
        requestId,
        prepared,
      );
      await emit(terminal);
      Logger.log(
        {
          requestId,
          generationAttemptId: attempt.id,
          provider: result.provider,
          model: result.model,
          latencyMs: this.runtime.now() - started,
          code: terminal.type,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          totalTokens: result.totalTokens,
        },
        'Generation',
      );
    } catch (error) {
      const code = controller.signal.aborted
        ? reason
        : error instanceof Problem && error.getStatus() === 401
          ? 'AI_CANCELLED'
          : error instanceof ProviderFailure
            ? error.code
            : 'AI_GENERATION_FAILED';
      controller.abort();
      const cancelled = code === 'AI_CANCELLED';
      let state: GenerationAttempt | null = null;
      try {
        state = await this.terminal(
          auth,
          attempt.id,
          cancelled ? 'CANCELLED' : 'FAILED',
          code,
        );
      } catch {
        /* deadline recovery releases the slot */
      }
      const event: GenerationEvent = state
        ? this.terminalEvent(state, requestId)
        : {
            ...base,
            type: cancelled ? 'cancelled' : 'failed',
            code,
            retryable: true,
          };
      try {
        await emit(event);
      } catch {
        /* disconnected browser */
      }
      Logger.warn(
        {
          requestId,
          generationAttemptId: attempt.id,
          code,
          latencyMs: this.runtime.now() - started,
        },
        'Generation',
      );
    } finally {
      clearFirst();
      clearOverall();
      clearDeadline();
      unwatch();
      stop.abort();
      controller.abort();
      browserSignal.removeEventListener('abort', browserAbort);
      await watcher;
    }
  }
}
