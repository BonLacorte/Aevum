import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import type { Job } from '../generated/prisma/client';
import { databaseNow } from '../memory/persistence';
import { SEARCH_ENV, type SearchEnvironment } from './config';
import { SearchIndexer } from './indexer';
import { SearchFailure } from './provider';
import { LifecycleCoordinator } from '../lifecycle/coordinator';

@Injectable()
export class SearchWorker
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private task?: Promise<void>;
  private controller?: AbortController;
  private logger = new Logger('SearchWorker');
  constructor(
    @Inject(PrismaService) private db: PrismaService,
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(SEARCH_ENV) private env: SearchEnvironment,
    @Inject(SearchIndexer) private indexer: SearchIndexer,
    @Optional()
    @Inject(LifecycleCoordinator)
    private lifecycle?: LifecycleCoordinator,
  ) {}
  onApplicationBootstrap() {
    this.lifecycle?.registerStop(() => this.beforeApplicationShutdown());
    if (this.env.unavailable === 'EMBEDDING_CONFIGURATION_INVALID')
      this.logger.warn({ code: this.env.unavailable });
    if (this.env.workerEnabled) this.schedule();
  }
  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.task = this.tick();
    }, this.env.pollMs);
    this.timer.unref();
  }
  private async tick() {
    try {
      if (this.lifecycle && !this.lifecycle.ready) return;
      await this.recover();
      if (this.stopped) return;
      const job = await this.claim();
      if (job) {
        this.controller = new AbortController();
        if (this.stopped) this.controller.abort();
        await this.process(job, this.controller.signal);
      }
    } catch {
      this.logger.warn({ code: 'INDEX_POLL_FAILED' });
    } finally {
      this.controller = undefined;
      this.schedule();
    }
  }
  async beforeApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.controller?.abort();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.task,
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, this.env.shutdownMs);
      }),
    ]);
    clearTimeout(timeout);
  }
  async claim(userId?: string): Promise<Job | null> {
    return this.uow.retry(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT j.id FROM jobs j JOIN users u ON u.id=j.user_id WHERE (${userId ?? null}::uuid IS NULL OR j.user_id=${userId ?? null}::uuid) AND (j.type='REINDEX_SEARCH_DOCUMENT' OR (${!this.env.unavailable} AND j.type='GENERATE_EMBEDDING')) AND j.status='PENDING' AND j.available_at<=clock_timestamp() AND j.attempt_count<j.max_attempts AND u.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM jobs running WHERE running.user_id=j.user_id AND running.type=j.type AND running.status='PROCESSING') ORDER BY j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1`;
      if (!rows[0]) return null;
      const pending = await tx.job.findUniqueOrThrow({
        where: { id: rows[0].id },
      });
      const now = await databaseNow(tx);
      return tx.job.update({
        where: { id: rows[0].id },
        data: {
          status: 'PROCESSING',
          attemptCount: { increment: 1 },
          ...(pending.attemptCount === 0
            ? { maxAttempts: this.env.attempts }
            : {}),
          lockedAt: now,
          lockExpiresAt: new Date(now.getTime() + this.env.leaseMs),
          leaseToken: randomUUID(),
          startedAt: now,
          lastErrorCode: null,
          version: { increment: 1 },
        },
      });
    });
  }
  async recover() {
    // A pending follow-up already represents the latest source; do not collide with it.
    await this.db.$executeRaw`
      WITH expired AS (
        SELECT j.id, CASE
          WHEN j.type='REINDEX_SEARCH_DOCUMENT' AND EXISTS(
            SELECT 1 FROM jobs p WHERE p.user_id=j.user_id AND p.type=j.type AND p.status='PENDING'
              AND p.source_memory_id IS NOT DISTINCT FROM j.source_memory_id
              AND p.source_message_id IS NOT DISTINCT FROM j.source_message_id
              AND p.source_goal_id IS NOT DISTINCT FROM j.source_goal_id
              AND p.source_project_id IS NOT DISTINCT FROM j.source_project_id
              AND p.source_journal_entry_id IS NOT DISTINCT FROM j.source_journal_entry_id
          ) THEN 'COMPLETED'::job_status
          WHEN j.attempt_count<j.max_attempts THEN 'PENDING'::job_status
          ELSE 'FAILED'::job_status END AS next_status
        FROM jobs j WHERE j.type IN ('REINDEX_SEARCH_DOCUMENT','GENERATE_EMBEDDING')
          AND j.status='PROCESSING' AND j.lock_expires_at<=clock_timestamp()
        ORDER BY j.lock_expires_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 100
      ) UPDATE jobs j SET status=expired.next_status,
        available_at=clock_timestamp()+(${this.env.retryLaterMs} * interval '1 millisecond'),
        completed_at=CASE WHEN expired.next_status='PENDING' THEN NULL ELSE clock_timestamp() END,
        locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code='INDEX_LEASE_EXPIRED',
        version=version+1,updated_at=clock_timestamp() FROM expired WHERE j.id=expired.id`;
  }
  async process(job: Job, parent = new AbortController().signal) {
    const lost = new AbortController();
    const signal = AbortSignal.any([
      parent,
      lost.signal,
      AbortSignal.timeout(120000),
    ]);
    let renewing = false;
    const heartbeat = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void this.db
        .$executeRaw`UPDATE jobs SET lock_expires_at=clock_timestamp()+(${this.env.leaseMs} * interval '1 millisecond') WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`
        .then((count) => {
          if (!count) lost.abort();
        })
        .catch(() => lost.abort())
        .finally(() => {
          renewing = false;
        });
    }, this.env.heartbeatMs);
    heartbeat.unref();
    try {
      if (signal.aborted) throw new SearchFailure('INDEX_ABORTED', true);
      if (job.type === 'GENERATE_EMBEDDING')
        await this.indexer.embed(job, signal);
      else if (job.type !== 'REINDEX_SEARCH_DOCUMENT')
        throw new SearchFailure('INDEX_JOB_TYPE_INVALID');
      await this.uow.retry(async (tx) => {
        await this.uow.lockUser(tx, job.userId);
        await tx.$queryRaw`SELECT id FROM jobs WHERE id=${job.id}::uuid FOR UPDATE`;
        const current = await tx.job.findFirst({
          where: {
            id: job.id,
            status: 'PROCESSING',
            leaseToken: job.leaseToken,
            lockExpiresAt: { gt: await databaseNow(tx) },
          },
        });
        if (!current) return;
        if (signal.aborted) throw new SearchFailure('INDEX_ABORTED', true);
        if (job.type === 'REINDEX_SEARCH_DOCUMENT')
          await this.indexer.reindex(tx, job);
        const count =
          await tx.$executeRaw`UPDATE jobs SET status='COMPLETED',completed_at=clock_timestamp(),locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=${job.id}::uuid AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`;
        if (!count) throw new SearchFailure('INDEX_LEASE_LOST');
      });
    } catch (error) {
      const failure =
        error instanceof SearchFailure
          ? error
          : new SearchFailure('INDEX_PROCESSING_FAILED', true);
      await this.uow.retry(async (tx) => {
        await this.uow.lockUser(tx, job.userId);
        const followup =
          job.type === 'REINDEX_SEARCH_DOCUMENT' &&
          (await tx.job.findFirst({
            where: {
              userId: job.userId,
              type: job.type,
              status: 'PENDING',
              sourceMemoryId: job.sourceMemoryId,
              sourceMessageId: job.sourceMessageId,
              sourceGoalId: job.sourceGoalId,
              sourceProjectId: job.sourceProjectId,
              sourceJournalEntryId: job.sourceJournalEntryId,
            },
          }));
        const retry = failure.retryable && job.attemptCount < job.maxAttempts;
        const delay = Math.round(
          (job.attemptCount <= 1
            ? this.env.retryFirstMs
            : this.env.retryLaterMs) *
            (1 + Math.random() * 0.2),
        );
        await tx.$executeRaw`UPDATE jobs SET status=${followup ? 'COMPLETED' : retry ? 'PENDING' : 'FAILED'}::job_status,available_at=clock_timestamp()+(${delay} * interval '1 millisecond'),completed_at=CASE WHEN ${retry && !followup} THEN NULL ELSE clock_timestamp() END,locked_at=NULL,lock_expires_at=NULL,lease_token=NULL,last_error_code=${failure.code},version=version+1,updated_at=clock_timestamp() WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp()`;
      });
      this.logger.warn({ code: failure.code });
    } finally {
      clearInterval(heartbeat);
    }
  }
}
