import { Inject, Injectable } from '@nestjs/common';
import type { Job, SearchDocument } from '../generated/prisma/client';
import { UnitOfWork } from '../database/unit-of-work';
import { databaseNow, type Tx } from '../memory/persistence';
import { tokenCounter } from '../generation/context';
import {
  sourceIndexVersion,
  SEARCH_ENV,
  type SearchEnvironment,
} from './config';
import {
  EMBEDDING_PROVIDER,
  SearchFailure,
  vectorLiteral,
  type EmbeddingProvider,
} from './provider';
import { journalSkipValid, journalOversizeMarker } from './journal-embedding';
import {
  searchableJournal,
  searchableMarkdown,
  searchableGoalProject,
  textHash,
} from './text';

@Injectable()
export class SearchIndexer {
  constructor(
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(SEARCH_ENV) private env: SearchEnvironment,
    @Inject(EMBEDDING_PROVIDER) private provider: EmbeddingProvider,
  ) {}
  async onModuleInit() {
    // Load the ESM Markdown parser before workers take database locks.
    await searchableMarkdown('');
  }
  async enqueueEmbedding(tx: Tx, doc: SearchDocument, retryFailed = false) {
    if (doc.journalEntryId) {
      const marker = journalOversizeMarker(doc, this.env);
      if (
        JSON.stringify(marker) !==
        JSON.stringify({
          embeddingSkipReason: doc.embeddingSkipReason,
          embeddingSkipContentHash: doc.embeddingSkipContentHash,
          embeddingSkipConfigHash: doc.embeddingSkipConfigHash,
        })
      )
        doc = await tx.searchDocument.update({
          where: { id: doc.id },
          data: marker,
        });
      if (journalSkipValid(doc, this.env)) {
        if (doc.embeddedAt) await this.clearVector(tx, doc.id);
        return;
      }
    }
    if (
      this.env.unavailable ||
      !(doc.memoryId || doc.goalId || doc.projectId || doc.journalEntryId)
    )
      return;
    if (
      doc.embeddedContentHash === doc.contentHash &&
      doc.embeddingModel === this.env.model &&
      doc.embeddingDimensions === this.env.dimensions &&
      doc.embeddingVersion === this.env.embeddingVersion
    )
      return;
    const where = {
      userId: doc.userId,
      type: 'GENERATE_EMBEDDING' as const,
      searchDocumentId: doc.id,
      targetDocumentRevision: doc.revision,
      model: this.env.model,
      embeddingDimensions: this.env.dimensions,
      embeddingVersion: this.env.embeddingVersion,
    };
    const existing = await tx.job.findFirst({
      where: { ...where, status: { in: ['PENDING', 'PROCESSING', 'FAILED'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      if (existing.status === 'FAILED' && retryFailed)
        await tx.job.update({
          where: { id: existing.id },
          data: {
            status: 'PENDING',
            maxAttempts: existing.attemptCount + 1,
            availableAt: await databaseNow(tx),
            completedAt: null,
            lastRetriedAt: await databaseNow(tx),
            version: { increment: 1 },
          },
        });
      return;
    }
    await tx.job.create({
      data: {
        ...where,
        sourceJournalEntryId: doc.journalEntryId,
        sourceJournalEntryVersionId: doc.journalEntryVersionId,
        sourceJournalRevision: doc.journalMaterialRevision,
        sourceMemoryId: doc.memoryId,
        sourceGoalId: doc.goalId,
        sourceProjectId: doc.projectId,
        sourceMessageRole: null,
        indexVersion: doc.indexVersion,
        targetContentHash: doc.contentHash,
        availableAt: await databaseNow(tx),
        maxAttempts: this.env.attempts,
      },
    });
  }
  async reindex(tx: Tx, job: Job) {
    if (job.indexVersion !== sourceIndexVersion(job))
      throw new SearchFailure('INDEX_VERSION_UNSUPPORTED');
    const memory = job.sourceMemoryId
      ? await tx.memory.findFirst({
          where: { id: job.sourceMemoryId, userId: job.userId },
          include: { activeVersion: true },
        })
      : null;
    const message = job.sourceMessageId
      ? await tx.message.findFirst({
          where: { id: job.sourceMessageId, userId: job.userId },
        })
      : null;
    const goal = job.sourceGoalId
      ? await tx.goal.findFirst({
          where: { id: job.sourceGoalId, userId: job.userId },
        })
      : null;
    const project = job.sourceProjectId
      ? await tx.project.findFirst({
          where: { id: job.sourceProjectId, userId: job.userId },
        })
      : null;
    const journal = job.sourceJournalEntryId
      ? await tx.journalEntry.findFirst({
          where: { id: job.sourceJournalEntryId, userId: job.userId },
          include: { currentVersion: true },
        })
      : null;
    if (
      !memory?.activeVersion &&
      !message &&
      !goal &&
      !project &&
      !journal?.currentVersion
    )
      return;
    const text = journal?.currentVersion
      ? await searchableJournal(journal.currentVersion)
      : goal || project
        ? await searchableGoalProject((goal ?? project)!)
        : (memory?.activeVersion?.content ??
          (await searchableMarkdown(message!.content)));
    const hash = textHash(text);
    const where = {
      userId: job.userId,
      journalEntryId: journal?.id ?? null,
      memoryId: memory?.id ?? null,
      messageId: message?.id ?? null,
      goalId: goal?.id ?? null,
      projectId: project?.id ?? null,
    };
    let doc = await tx.searchDocument.findFirst({ where });
    const version = memory?.activeVersionId ?? null;
    if (!doc)
      doc = await tx.searchDocument.create({
        data: {
          ...where,
          journalEntryVersionId: journal?.currentVersionId ?? null,
          journalMaterialRevision: journal?.materialRevision ?? null,
          memoryVersionId: version,
          searchableText: text,
          contentHash: hash,
          embeddingSkipReason: null,
          embeddingSkipContentHash: null,
          embeddingSkipConfigHash: null,
          indexVersion: sourceIndexVersion(job),
          sourceCreatedAt: (memory ?? message ?? goal ?? project ?? journal)!
            .createdAt,
        },
      });
    else if (
      doc.journalMaterialRevision !== (journal?.materialRevision ?? null) ||
      doc.contentHash !== hash ||
      doc.memoryVersionId !== version ||
      doc.indexVersion !== sourceIndexVersion(job) ||
      doc.searchableText !== text
    ) {
      if (doc.contentHash !== hash) await this.clearVector(tx, doc.id);
      doc = await tx.searchDocument.update({
        where: { id: doc.id },
        data: {
          journalEntryVersionId: journal
            ? doc.journalMaterialRevision === journal.materialRevision
              ? doc.journalEntryVersionId
              : journal.currentVersionId
            : null,
          journalMaterialRevision: journal?.materialRevision ?? null,
          ...(doc.contentHash !== hash
            ? {
                embeddingSkipReason: null,
                embeddingSkipContentHash: null,
                embeddingSkipConfigHash: null,
              }
            : {}),
          memoryVersionId: version,
          searchableText: text,
          contentHash: hash,
          indexVersion: sourceIndexVersion(job),
          revision: { increment: 1 },
        },
      });
    }
    await this.enqueueEmbedding(tx, doc);
  }
  async clearVector(tx: Tx, id: string) {
    await tx.$executeRaw`UPDATE search_documents SET embedding=NULL,embedding_model=NULL,embedding_dimensions=NULL,embedding_version=NULL,embedded_content_hash=NULL,embedded_at=NULL WHERE id=${id}::uuid`;
  }
  private async snapshot(tx: Tx, job: Job) {
    await tx.$queryRaw`SELECT id FROM jobs WHERE id=${job.id}::uuid FOR UPDATE`;
    const now = await databaseNow(tx);
    const lease = await tx.job.findFirst({
      where: {
        id: job.id,
        userId: job.userId,
        status: 'PROCESSING',
        leaseToken: job.leaseToken,
        lockExpiresAt: { gt: now },
      },
    });
    if (!lease) throw new SearchFailure('INDEX_LEASE_LOST');
    if (
      this.env.unavailable ||
      job.model !== this.env.model ||
      job.embeddingDimensions !== this.env.dimensions ||
      job.embeddingVersion !== this.env.embeddingVersion ||
      job.indexVersion !== sourceIndexVersion(job)
    )
      return null;
    const doc = await tx.searchDocument.findFirst({
      where: { id: job.searchDocumentId!, userId: job.userId },
      include: {
        memory: { include: { activeVersion: true } },
        goal: true,
        project: true,
        journalEntry: { include: { currentVersion: true } },
      },
    });
    if (
      !doc ||
      !(doc.memory || doc.goal || doc.project || doc.journalEntry) ||
      journalSkipValid(doc, this.env) ||
      doc.journalEntryId !== job.sourceJournalEntryId ||
      doc.journalEntryVersionId !== job.sourceJournalEntryVersionId ||
      doc.journalMaterialRevision !== job.sourceJournalRevision ||
      (doc.journalEntry &&
        doc.journalEntry.materialRevision !== doc.journalMaterialRevision) ||
      doc.memoryId !== job.sourceMemoryId ||
      doc.goalId !== job.sourceGoalId ||
      doc.projectId !== job.sourceProjectId ||
      (doc.memory && doc.memory.activeVersionId !== doc.memoryVersionId) ||
      doc.revision !== job.targetDocumentRevision ||
      doc.contentHash !== job.targetContentHash ||
      doc.indexVersion !== sourceIndexVersion(job) ||
      (doc.journalEntry?.currentVersion
        ? await searchableJournal(doc.journalEntry.currentVersion)
        : doc.memory
          ? doc.memory.activeVersion?.content
          : await searchableGoalProject((doc.goal ?? doc.project)!)) !==
        doc.searchableText
    )
      return null;
    if (doc.journalEntryId) {
      // A queued job can outlive an eligibility configuration change.
      const marker = journalOversizeMarker(doc, this.env);
      if (marker.embeddingSkipReason) {
        await tx.searchDocument.update({ where: { id: doc.id }, data: marker });
        if (doc.embeddedAt) await this.clearVector(tx, doc.id);
        return null;
      }
      if (doc.embeddingSkipReason)
        await tx.searchDocument.update({ where: { id: doc.id }, data: marker });
    }
    const user = await tx.user.findUnique({ where: { id: job.userId } });
    return user?.status === 'ACTIVE' ? doc : null;
  }
  async embed(job: Job, parent: AbortSignal) {
    const snapshot = await this.uow.retry(async (tx) => {
      await this.uow.lockUser(tx, job.userId);
      return this.snapshot(tx, job);
    });
    if (!snapshot) return;
    if (
      snapshot.embeddedContentHash === snapshot.contentHash &&
      snapshot.embeddingModel === this.env.model &&
      snapshot.embeddingDimensions === this.env.dimensions &&
      snapshot.embeddingVersion === this.env.embeddingVersion
    )
      return;
    if (
      tokenCounter(this.env.model)(snapshot.searchableText) >
      this.env.documentTokens
    )
      throw new SearchFailure('EMBEDDING_INPUT_TOO_LARGE');
    const signal = AbortSignal.any([
      parent,
      AbortSignal.timeout(this.env.documentMs),
    ]);
    const result = await this.provider.embed(
      {
        input: snapshot.searchableText,
        model: this.env.model,
        dimensions: this.env.dimensions,
      },
      signal,
    );
    if (signal.aborted) throw new SearchFailure('EMBEDDING_ABORTED', true);
    const literal = vectorLiteral(result.vector);
    if (
      result.model !== this.env.model ||
      result.dimensions !== this.env.dimensions
    )
      throw new SearchFailure('EMBEDDING_INVALID_RESPONSE');
    await this.uow.retry(async (tx) => {
      await this.uow.lockUser(tx, job.userId);
      const current = await this.snapshot(tx, job);
      if (!current || signal.aborted) return;
      const count =
        await tx.$executeRaw`UPDATE search_documents SET embedding=${literal}::vector,embedding_model=${this.env.model},embedding_dimensions=${this.env.dimensions},embedding_version=${this.env.embeddingVersion},embedded_content_hash=content_hash,embedded_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=${current.id}::uuid AND EXISTS(SELECT 1 FROM jobs WHERE id=${job.id}::uuid AND status='PROCESSING' AND lease_token=${job.leaseToken}::uuid AND lock_expires_at>clock_timestamp())`;
      if (!count) throw new SearchFailure('INDEX_LEASE_LOST');
    });
  }
}
