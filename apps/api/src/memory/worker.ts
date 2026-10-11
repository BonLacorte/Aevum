import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { tokenCounter } from '../generation/context';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import {
  Prisma,
  type Job as PersistedJob,
  type Memory,
  type MemoryVersion,
} from '../generated/prisma/client';
import { MEMORY_ENV, type MemoryEnvironment } from './config';
import {
  MemoryFailure,
  OUTCOMES,
  contentHash,
  normalized,
  validateCandidates,
  extractionSchema,
  type Candidate,
  type Decision,
} from './domain';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
  type MemoryExtractionProvider,
  type MemoryReconciliationProvider,
  reconciliationSchema,
} from './provider';
import {
  EXTRACTION_PROMPT,
  RECONCILIATION_PROMPT,
  EXTRACTION_VERSION,
  RECONCILIATION_VERSION,
  JOURNAL_EXTRACTION_VERSION,
  JOURNAL_RECONCILIATION_VERSION,
  JOURNAL_EXTRACTION_PROMPT,
  JOURNAL_RECONCILIATION_PROMPT,
} from './prompts';
import {
  addProvenance,
  appendVersion,
  revise,
  databaseNow,
  type Tx,
} from './persistence';
import { versionView } from './contracts';
import { LifecycleCoordinator } from '../lifecycle/coordinator';

type Job = PersistedJob & {
  model: string;
  promptVersion: string;
  reconciliationPromptVersion: string;
  sourceTimezone: string;
  sourceLocale: string;
};
const sourceKind = (j: Job) =>
  j.sourceJournalEntryId
    ? ('USER_JOURNAL' as const)
    : ('USER_MESSAGE' as const);
const sourceOrigin = (j: Job, candidate?: Candidate) => ({
  kind: sourceKind(j),
  ...(j.sourceJournalEntryId
    ? {
        journalEntryId: j.sourceJournalEntryId,
        journalEntryVersionId: j.sourceJournalEntryVersionId!,
      }
    : { messageId: j.sourceMessageId! }),
  candidate,
});
const supports = (
  p: { messageId: string | null; journalEntryVersionId?: string | null },
  j: Job,
) =>
  j.sourceJournalEntryVersionId
    ? p.journalEntryVersionId === j.sourceJournalEntryVersionId
    : p.messageId === j.sourceMessageId;
const extractionPrompt = (j: Job) =>
  j.sourceJournalEntryId ? JOURNAL_EXTRACTION_PROMPT : EXTRACTION_PROMPT;
const reconciliationPrompt = (j: Job) =>
  j.sourceJournalEntryId
    ? JOURNAL_RECONCILIATION_PROMPT
    : RECONCILIATION_PROMPT;
const tokens = (model: string, value: unknown) =>
  tokenCounter(model)(JSON.stringify(value)) + 128;
@Injectable()
export class MemoryWorker
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private ticking = false;
  private tickTask?: Promise<void>;
  private active = new Map<AbortController, Promise<void>>();
  private logger = new Logger('MemoryWorker');
  constructor(
    @Inject(PrismaService) private db: PrismaService,
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(MEMORY_ENV) private env: MemoryEnvironment,
    @Inject(MEMORY_EXTRACTION_PROVIDER)
    private extractor: MemoryExtractionProvider,
    @Inject(MEMORY_RECONCILIATION_PROVIDER)
    private reconciler: MemoryReconciliationProvider,
    @Optional()
    @Inject(LifecycleCoordinator)
    private lifecycle?: LifecycleCoordinator,
  ) {}
  onApplicationBootstrap() {
    this.lifecycle?.registerStop(() => this.beforeApplicationShutdown());
    if (this.env.enabled) this.schedule();
  }
  private schedule() {
    if (!this.stopped) {
      this.timer = setTimeout(() => {
        this.tickTask = this.tick();
      }, this.env.pollMs);
      this.timer.unref();
    }
  }
  private async tick() {
    if (this.stopped || this.ticking) return;
    this.ticking = true;
    try {
      if (this.lifecycle && !this.lifecycle.ready) return;
      await this.recover();
      while (!this.stopped && this.active.size < this.env.concurrency) {
        const job = await this.claim();
        if (!job) break;
        if (this.stopped) {
          await this.fail(job, new MemoryFailure('MEMORY_ABORTED', true));
          break;
        }
        const control = new AbortController();
        const promise = this.process(job, control.signal)
          .catch(() => {
            this.logger.warn({ code: 'MEMORY_WORKER_FAILED' });
          })
          .finally(() => this.active.delete(control));
        this.active.set(control, promise);
      }
    } catch {
      this.logger.warn({ code: 'MEMORY_POLL_FAILED' });
    } finally {
      this.ticking = false;
      this.schedule();
    }
  }
  async beforeApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const c of this.active.keys()) c.abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled([
        ...this.active.values(),
        this.tickTask ?? Promise.resolve(),
      ]),
      new Promise<void>((r) => {
        timer = setTimeout(r, this.env.shutdownMs);
      }),
    ]);
    clearTimeout(timer);
  }
  async enqueue(tx: Tx, userId: string, messageId: string) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return tx.job.create({
      data: {
        userId,
        sourceMessageId: messageId,
        promptVersion: EXTRACTION_VERSION,
        reconciliationPromptVersion: RECONCILIATION_VERSION,
        model: this.env.model,
        sourceTimezone: user.timezone,
        sourceLocale: user.locale,
        maxAttempts: this.env.attempts,
        availableAt: await databaseNow(tx),
      },
    });
  }
  async enqueueJournal(
    tx: Tx,
    userId: string,
    entryId: string,
    versionId: string,
    revision: number,
  ) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return tx.job.create({
      data: {
        userId,
        sourceMessageRole: null,
        sourceJournalEntryId: entryId,
        sourceJournalEntryVersionId: versionId,
        sourceJournalRevision: revision,
        promptVersion: JOURNAL_EXTRACTION_VERSION,
        reconciliationPromptVersion: JOURNAL_RECONCILIATION_VERSION,
        model: this.env.model,
        sourceTimezone: user.timezone,
        sourceLocale: user.locale,
        maxAttempts: this.env.attempts,
        availableAt: await databaseNow(tx),
      },
    });
  }
  async claim(userId?: string): Promise<Job | null> {
    return this.uow.retry(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT j.id FROM jobs j JOIN users u ON u.id=j.user_id WHERE (${userId ?? null}::uuid IS NULL OR j.user_id=${userId ?? null}::uuid) AND j.type='EXTRACT_MEMORIES' AND j.status='PENDING' AND j.available_at<=clock_timestamp() AND j.attempt_count<j.max_attempts AND u.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM jobs running WHERE running.user_id=j.user_id AND running.type=j.type AND running.status='PROCESSING') ORDER BY j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1`;
      if (!rows[0]) return null;
      const now = await databaseNow(tx);
      return tx.job.update({
        where: { id: rows[0].id },
        data: {
          status: 'PROCESSING',
          attemptCount: { increment: 1 },
          lockedAt: now,
          lockExpiresAt: new Date(now.getTime() + this.env.leaseMs),
          leaseToken: randomUUID(),
          startedAt: now,
          lastErrorCode: null,
          version: { increment: 1 },
        },
      });
    }) as Promise<Job | null>;
  }
  async recover() {
    await this.db
      .$executeRaw`WITH expired AS (SELECT id FROM jobs WHERE type='EXTRACT_MEMORIES' AND status='PROCESSING' AND lock_expires_at<=clock_timestamp() ORDER BY lock_expires_at FOR UPDATE SKIP LOCKED LIMIT 100) UPDATE jobs j SET status=CASE WHEN attempt_count<max_attempts THEN 'PENDING'::job_status ELSE 'FAILED'::job_status END,available_at=clock_timestamp()+(${this.env.retryLaterMs} * interval '1 millisecond'),completed_at=CASE WHEN attempt_count>=max_attempts THEN clock_timestamp() ELSE NULL END,locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code='MEMORY_LEASE_EXPIRED',version=version+1,updated_at=clock_timestamp() FROM expired WHERE j.id=expired.id`;
  }
  private async renew(job: Job) {
    const count = await this.db
      .$executeRaw`UPDATE jobs SET lock_expires_at=clock_timestamp()+(${this.env.leaseMs} * interval '1 millisecond') WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`;
    return { count };
  }
  async process(
    job: Job,
    parentSignal: AbortSignal = new AbortController().signal,
  ): Promise<void> {
    const lost = new AbortController();
    const signal = AbortSignal.any([
      parentSignal,
      lost.signal,
      AbortSignal.timeout(this.env.deadlineMs),
    ]);
    let renewing = false;
    const heartbeat = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void this.renew(job)
        .then((r) => {
          if (!r.count) lost.abort();
        })
        .catch(() => lost.abort())
        .finally(() => {
          renewing = false;
        });
    }, this.env.heartbeatMs);
    heartbeat.unref();
    try {
      if (
        job.promptVersion !==
          (job.sourceJournalEntryId
            ? JOURNAL_EXTRACTION_VERSION
            : EXTRACTION_VERSION) ||
        job.reconciliationPromptVersion !==
          (job.sourceJournalEntryId
            ? JOURNAL_RECONCILIATION_VERSION
            : RECONCILIATION_VERSION)
      )
        throw new MemoryFailure('MEMORY_PROMPT_UNSUPPORTED');
      const input = await this.context(job);
      const raw = await this.extractor.extract(
        { model: job.model, input: input.payload, sourceKind: sourceKind(job) },
        signal,
      );
      const candidates = validateCandidates(
        raw,
        input.source.content,
        input.source.createdAt,
        job.sourceJournalEntryId ? 'UTC' : job.sourceTimezone,
        this.env,
      );
      for (let replan = 0; replan < 2; replan++) {
        const freshContext = await this.context(job);
        if (
          JSON.stringify(freshContext.payload) !== JSON.stringify(input.payload)
        )
          throw new MemoryFailure('MEMORY_INTERPRETATION_CHANGED', true);
        const snapshot = await this.match(job, candidates);
        if (snapshot.revision !== freshContext.revision) continue;
        const decisions = this.deterministic(
          candidates,
          snapshot.memories,
          job,
        );
        let selected = snapshot.memories;
        let plan: Decision[];
        if (decisions.every(Boolean)) plan = decisions as Decision[];
        else {
          const payload = {
            ...input.payload,
            candidates,
            existing: selected.map((m) => ({
              id: m.id,
              status: m.status,
              resourceVersion: m.version,
              activeVersion: versionView(m.activeVersion!),
              supportedByTarget: m.activeVersion!.provenance.some((p) =>
                supports(p, job),
              ),
            })),
          };
          // Matching is bounded by both count and tokens; never trim target/candidates.
          while (
            tokens(job.model, [
              reconciliationPrompt(job),
              reconciliationSchema,
              payload,
            ]) > this.env.inputTokens &&
            payload.existing.length
          ) {
            payload.existing.pop();
            selected = selected.slice(0, -1);
          }
          if (
            tokens(job.model, [
              reconciliationPrompt(job),
              reconciliationSchema,
              payload,
            ]) > this.env.inputTokens
          )
            throw new MemoryFailure('MEMORY_INPUT_TOO_LARGE');
          await this.context(job);
          const response = await this.reconciler.reconcile(
            { model: job.model, input: payload, sourceKind: sourceKind(job) },
            signal,
          );
          plan = this.validateDecisions(response, candidates, selected);
          // Provider output cannot override a deterministic identity result.
          for (let i = 0; i < decisions.length; i++)
            if (
              decisions[i] &&
              selected.some((m) => m.id === decisions[i]!.targetMemoryId)
            )
              plan[i] = decisions[i]!;
        }
        if (signal.aborted) throw new MemoryFailure('MEMORY_ABORTED', true);
        const committed = await this.commit(
          job,
          candidates,
          plan,
          selected,
          snapshot.revision,
          signal,
        );
        if (committed) return;
      }
      throw new MemoryFailure('MEMORY_RECONCILIATION_CHANGED', true);
    } catch (error) {
      const failure =
        error instanceof MemoryFailure
          ? error
          : new MemoryFailure('MEMORY_PROCESSING_FAILED', true);
      await this.fail(job, failure);
      this.logger.warn({ code: failure.code });
    } finally {
      clearInterval(heartbeat);
    }
  }
  private async context(job: Job) {
    return this.uow.retry(async (tx) => {
      await this.uow.lockUser(tx, job.userId);
      const user = await tx.user.findUnique({ where: { id: job.userId } });
      const now = await databaseNow(tx);
      if (
        !user ||
        user.status !== 'ACTIVE' ||
        !(await tx.job.findFirst({
          where: {
            id: job.id,
            status: 'PROCESSING',
            leaseToken: job.leaseToken,
            lockExpiresAt: { gt: now },
          },
        }))
      )
        throw new MemoryFailure('MEMORY_LEASE_LOST');
      if (job.sourceJournalEntryId) {
        const v = await this.journalSource(tx, job);
        const payload = {
          target: {
            content: v.body,
            title: v.title,
            entryDate: v.entryDate.toISOString().slice(0, 10),
          },
          timezone: job.sourceTimezone,
          locale: job.sourceLocale,
        };
        if (
          tokens(job.model, [
            extractionPrompt(job),
            extractionSchema(this.env),
            payload,
          ]) > this.env.inputTokens
        )
          throw new MemoryFailure('MEMORY_INPUT_TOO_LARGE');
        return {
          source: { content: v.body, createdAt: v.entryDate },
          payload,
          revision: user.memoryRevision,
        };
      }
      const source = await tx.message.findFirst({
        where: { id: job.sourceMessageId!, userId: job.userId, role: 'USER' },
      });
      if (!source) throw new MemoryFailure('MEMORY_SOURCE_MISSING');
      const preceding = await tx.message.findMany({
        where: {
          userId: job.userId,
          conversationId: source.conversationId,
          sequence: { lt: source.sequence },
        },
        orderBy: { sequence: 'desc' },
        take: this.env.contextMessages,
      });
      const context: { role: string; content: string }[] = [];
      for (const m of preceding) {
        const next = { role: m.role, content: m.content };
        if (tokens(job.model, [next, ...context]) > this.env.contextTokens)
          break;
        context.unshift(next);
      }
      const payload = {
        target: {
          content: source.content,
          createdAt: source.createdAt.toISOString(),
        },
        timezone: job.sourceTimezone,
        locale: job.sourceLocale,
        preceding: context,
      };
      while (
        tokens(job.model, [
          EXTRACTION_PROMPT,
          extractionSchema(this.env),
          payload,
        ]) > this.env.inputTokens &&
        context.length
      )
        context.shift();
      if (
        tokens(job.model, [
          EXTRACTION_PROMPT,
          extractionSchema(this.env),
          payload,
        ]) > this.env.inputTokens
      )
        throw new MemoryFailure('MEMORY_INPUT_TOO_LARGE');
      return { source, payload, revision: user.memoryRevision };
    });
  }
  private async journalSource(tx: Tx, job: Job) {
    const v = await tx.journalEntryVersion.findFirst({
      where: {
        id: job.sourceJournalEntryVersionId!,
        journalEntryId: job.sourceJournalEntryId!,
        userId: job.userId,
        materialRevision: job.sourceJournalRevision!,
        entry: { materialRevision: job.sourceJournalRevision! },
      },
    });
    if (!v) throw new MemoryFailure('MEMORY_SOURCE_STALE');
    return v;
  }
  private async match(job: Job, candidates: Candidate[]) {
    return this.uow.retry(async (tx) => {
      await this.uow.lockUser(tx, job.userId);
      const user = await tx.user.findUnique({ where: { id: job.userId } });
      if (!user || user.status !== 'ACTIVE')
        throw new MemoryFailure('MEMORY_SOURCE_UNAVAILABLE');
      const terms = [
        ...new Set(
          candidates.flatMap(
            (c) => normalized(c.content).match(/[\p{L}\p{N}]+/gu) ?? [],
          ),
        ),
      ]
        .slice(0, 32)
        .map((t) => `'${t}'`)
        .join(' | ');
      const hashes = candidates.map((c) => contentHash(c.content));
      const hits = hashes.length
        ? await tx.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT m.id FROM memories m JOIN memory_versions v ON v.id=m.active_version_id WHERE m.user_id=${job.userId}::uuid AND (v.content_hash IN (${Prisma.join(hashes)}) OR to_tsvector('simple'::regconfig,v.content) @@ to_tsquery('simple'::regconfig,${terms || "''"})) ORDER BY (v.content_hash IN (${Prisma.join(hashes)})) DESC, ts_rank(to_tsvector('simple'::regconfig,v.content),to_tsquery('simple'::regconfig,${terms || "''"})) DESC,m.id LIMIT ${this.env.matches}`,
          )
        : [];
      const memories = await tx.memory.findMany({
        where: { userId: job.userId, id: { in: hits.map((h) => h.id) } },
        include: {
          activeVersion: {
            include: {
              provenance: {
                select: { messageId: true, journalEntryVersionId: true },
              },
            },
          },
        },
      });
      memories.sort(
        (a, b) =>
          hits.findIndex((h) => h.id === a.id) -
          hits.findIndex((h) => h.id === b.id),
      );
      return { revision: user.memoryRevision, memories };
    });
  }
  private deterministic(
    candidates: Candidate[],
    memories: Matched[],
    job: Job,
  ): (Decision | null)[] {
    return candidates.map((c, candidateIndex) => {
      const m = memories.find(
        (m) =>
          m.status !== 'SUPERSEDED' &&
          m.activeVersion &&
          normalized(m.activeVersion.content) === normalized(c.content) &&
          m.activeVersion.type === c.type &&
          (m.activeVersion.validFrom?.toISOString().slice(0, 10) ?? null) ===
            c.validFrom &&
          (m.activeVersion.validUntil?.toISOString().slice(0, 10) ?? null) ===
            c.validUntil,
      );
      if (!m) return null;
      return {
        candidateIndex,
        outcome: m.activeVersion!.provenance.some((p) => supports(p, job))
          ? 'DUPLICATE'
          : 'SUPPORTS_EXISTING',
        targetMemoryId: m.id,
        targetCandidateIndex: null,
        supersedesMemoryId: null,
      };
    });
  }
  private validateDecisions(
    raw: unknown,
    candidates: Candidate[],
    memories: Matched[],
  ): Decision[] {
    const bad = () => {
      throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
    };
    if (
      !raw ||
      typeof raw !== 'object' ||
      Object.keys(raw).length !== 1 ||
      !('decisions' in raw) ||
      !Array.isArray(raw.decisions) ||
      raw.decisions.length !== candidates.length
    )
      return bad();
    const sorted = [...raw.decisions].sort(
      (a: Decision, b: Decision) => a.candidateIndex - b.candidateIndex,
    ) as Decision[];
    sorted.forEach((d, i) => {
      if (
        !d ||
        typeof d !== 'object' ||
        Object.keys(d).sort().join(',') !==
          'candidateIndex,outcome,supersedesMemoryId,targetCandidateIndex,targetMemoryId' ||
        d.candidateIndex !== i ||
        !OUTCOMES.includes(d.outcome)
      )
        return bad();
      if (
        d.targetMemoryId !== null &&
        !memories.some((m) => m.id === d.targetMemoryId)
      )
        return bad();
      if (
        d.supersedesMemoryId !== null &&
        !memories.some(
          (m) => m.id === d.supersedesMemoryId && m.status === 'ACTIVE',
        )
      )
        return bad();
      if (
        d.targetCandidateIndex !== null &&
        (!Number.isInteger(d.targetCandidateIndex) ||
          d.targetCandidateIndex < 0 ||
          d.targetCandidateIndex >= i ||
          d.targetMemoryId !== null)
      )
        return bad();
      if (
        d.outcome === 'NEW' &&
        (d.targetMemoryId !== null || d.targetCandidateIndex !== null)
      )
        return bad();
      if (d.outcome !== 'NEW' && d.supersedesMemoryId !== null) return bad();
      if (
        ['DUPLICATE', 'SUPPORTS_EXISTING', 'UPDATES_EXISTING'].includes(
          d.outcome,
        ) &&
        d.targetMemoryId === null &&
        d.targetCandidateIndex === null
      )
        return bad();
      const target = memories.find((m) => m.id === d.targetMemoryId);
      if (
        d.outcome === 'UPDATES_EXISTING' &&
        (!target ||
          target.status !== 'ACTIVE' ||
          target.activeVersion?.authorKind !== 'AI_EXTRACTION')
      )
        return bad();
      if (
        target?.status === 'SUPERSEDED' &&
        d.outcome !== 'CONTRADICTS_EXISTING'
      )
        return bad();
    });
    return sorted;
  }
  private async commit(
    job: Job,
    candidates: Candidate[],
    plan: Decision[],
    selected: Matched[],
    revision: bigint,
    signal: AbortSignal,
  ) {
    return this.uow.retry(async (tx) => {
      await this.uow.lockUser(tx, job.userId);
      await tx.$queryRaw`SELECT id FROM jobs WHERE id=${job.id}::uuid FOR UPDATE`;
      const current = await tx.job.findUnique({ where: { id: job.id } });
      const now = await databaseNow(tx);
      if (
        signal.aborted ||
        !current ||
        current.status !== 'PROCESSING' ||
        current.leaseToken !== job.leaseToken ||
        !current.lockExpiresAt ||
        current.lockExpiresAt <= now
      )
        throw new MemoryFailure('MEMORY_LEASE_LOST');
      const user = await tx.user.findUnique({ where: { id: job.userId } });
      if (
        !user ||
        user.status !== 'ACTIVE' ||
        (!job.sourceJournalEntryId &&
          !(await tx.message.findFirst({
            where: {
              id: job.sourceMessageId!,
              userId: job.userId,
              role: 'USER',
            },
          })))
      )
        throw new MemoryFailure('MEMORY_SOURCE_MISSING');
      if (job.sourceJournalEntryId) await this.journalSource(tx, job);
      if (user.memoryRevision !== revision) return false;
      for (const m of selected) {
        const live = await tx.memory.findFirst({
          where: { id: m.id, userId: job.userId },
        });
        if (
          !live ||
          live.version !== m.version ||
          live.activeVersionId !== m.activeVersionId ||
          live.status !== m.status
        )
          return false;
      }
      const created = new Map<number, string>();
      const superseded = new Set<string>();
      const counts: Record<string, number> = Object.fromEntries(
        OUTCOMES.map((o) => [o, 0]),
      );
      for (const d of plan) {
        const c = candidates[d.candidateIndex]!;
        counts[d.outcome]!++;
        const targetId =
          d.targetMemoryId ??
          (d.targetCandidateIndex !== null
            ? created.get(d.targetCandidateIndex)
            : undefined);
        if (d.outcome === 'NEW') {
          // Avoid identical candidates within a batch even if the provider misses them.
          const earlier = plan
            .slice(0, d.candidateIndex)
            .find(
              (p) =>
                created.has(p.candidateIndex) &&
                normalized(candidates[p.candidateIndex]!.content) ===
                  normalized(c.content) &&
                candidates[p.candidateIndex]!.type === c.type &&
                candidates[p.candidateIndex]!.validFrom === c.validFrom &&
                candidates[p.candidateIndex]!.validUntil === c.validUntil,
            );
          if (earlier) {
            created.set(d.candidateIndex, created.get(earlier.candidateIndex)!);
            continue;
          }
          const m = await tx.memory.create({ data: { userId: job.userId } });
          await appendVersion(
            tx,
            job.userId,
            m.id,
            c,
            'AI_EXTRACTION',
            sourceOrigin(job, c),
          );
          created.set(d.candidateIndex, m.id);
          if (d.supersedesMemoryId) {
            if (superseded.has(d.supersedesMemoryId))
              throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
            const old = await tx.memory.findFirst({
              where: {
                id: d.supersedesMemoryId,
                userId: job.userId,
                status: 'ACTIVE',
              },
            });
            if (!old)
              throw new MemoryFailure('MEMORY_RECONCILIATION_CHANGED', true);
            await tx.memory.update({
              where: { id: old.id },
              data: {
                status: 'SUPERSEDED',
                supersededByMemoryId: m.id,
                version: { increment: 1 },
              },
            });
            superseded.add(old.id);
          }
        } else if (
          d.outcome === 'SUPPORTS_EXISTING' ||
          d.outcome === 'UPDATES_EXISTING'
        ) {
          if (!targetId)
            throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
          const m = await tx.memory.findFirst({
            where: { id: targetId, userId: job.userId },
            include: { activeVersion: true },
          });
          if (!m || m.status === 'SUPERSEDED')
            throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
          if (d.outcome === 'SUPPORTS_EXISTING')
            await addProvenance(
              tx,
              job.userId,
              m.activeVersionId!,
              sourceOrigin(job, c),
            );
          else {
            if (
              m.status !== 'ACTIVE' ||
              m.activeVersion?.authorKind !== 'AI_EXTRACTION'
            )
              throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
            await appendVersion(
              tx,
              job.userId,
              m.id,
              c,
              'AI_EXTRACTION',
              sourceOrigin(job, c),
            );
          }
          await tx.memory.update({
            where: { id: m.id },
            data: { version: { increment: 1 } },
          });
          created.set(d.candidateIndex, m.id);
        } else if (d.outcome === 'DUPLICATE') {
          if (!targetId)
            throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
          const m = await tx.memory.findFirst({
            where: { id: targetId, userId: job.userId },
            include: {
              activeVersion: {
                include: {
                  provenance: {
                    where: job.sourceJournalEntryVersionId
                      ? {
                          journalEntryVersionId:
                            job.sourceJournalEntryVersionId,
                        }
                      : { messageId: job.sourceMessageId! },
                  },
                },
              },
            },
          });
          // A different source supporting the same concept is SUPPORTS, not DUPLICATE.
          if (!m?.activeVersion?.provenance.length)
            throw new MemoryFailure('INVALID_RECONCILIATION_OUTPUT', true);
          created.set(d.candidateIndex, targetId);
        }
      }
      if (
        plan.some((d) =>
          ['NEW', 'SUPPORTS_EXISTING', 'UPDATES_EXISTING'].includes(d.outcome),
        )
      )
        await revise(tx, job.userId);
      const completed =
        await tx.$executeRaw`UPDATE jobs SET status='COMPLETED',candidate_count=${candidates.length},outcome_summary=${JSON.stringify(counts)}::jsonb,completed_at=clock_timestamp(),locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`;
      if (completed !== 1) throw new MemoryFailure('MEMORY_LEASE_LOST');
      return true;
    });
  }
  private async fail(job: Job, error: MemoryFailure) {
    const retry = error.retryable && job.attemptCount < job.maxAttempts;
    const delay =
      (job.attemptCount <= 1 ? this.env.retryFirstMs : this.env.retryLaterMs) *
      (1 + Math.random() * 0.2);
    await this.db
      .$executeRaw`UPDATE jobs SET status=${retry ? 'PENDING' : 'FAILED'}::job_status,available_at=clock_timestamp()+(${Math.round(delay)} * interval '1 millisecond'),completed_at=CASE WHEN ${retry} THEN NULL ELSE clock_timestamp() END,locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code=${error.code},version=version+1,updated_at=clock_timestamp() WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`;
  }
}
type Matched = Memory & {
  activeVersion:
    | (MemoryVersion & {
        provenance: {
          messageId: string | null;
          journalEntryVersionId?: string | null;
        }[];
      })
    | null;
};
