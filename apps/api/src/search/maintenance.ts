import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { sourceIndexVersion, type SearchEnvironment } from './config';
import { SearchIndexer } from './indexer';
import { journalSkipValid, journalSkipConfigHash } from './journal-embedding';
import { searchableGoalProject, textHash } from './text';
import { enqueueReindex } from './scheduling';

export type MaintenanceOptions = {
  mode: 'backfill' | 'rebuild';
  userId?: string;
  allUsers?: boolean;
  source: 'memory' | 'message' | 'goal' | 'project' | 'journal' | 'all';
  batchSize: number;
  cursor?: string;
  apply: boolean;
  retryFailed: boolean;
  regenerateEmbeddings: boolean;
};
export class SearchMaintenance {
  constructor(
    private db: PrismaService,
    private uow: UnitOfWork,
    private indexer: SearchIndexer,
    private env: SearchEnvironment,
  ) {}
  async run(
    options: MaintenanceOptions,
    report: (counts: {
      scanned: number;
      scheduled: number;
      cursor: string;
    }) => void = () => {},
  ) {
    if (
      !!options.userId === !!options.allUsers ||
      !Number.isInteger(options.batchSize) ||
      options.batchSize < 1 ||
      options.batchSize > 1000 ||
      (options.regenerateEmbeddings && options.mode !== 'rebuild')
    )
      throw new Error('Invalid maintenance options.');
    const sourceKinds =
      options.source === 'all'
        ? (['memory', 'message', 'goal', 'project', 'journal'] as const)
        : [options.source];
    const position = options.cursor?.split(':');
    if (
      position &&
      (position.length !== 2 ||
        !['memory', 'message', 'goal', 'project', 'journal'].includes(
          position[0]!,
        ) ||
        !/^[0-9a-f-]{36}$/.test(position[1]!))
    )
      throw new Error('Invalid cursor.');
    let scanned = 0,
      scheduled = 0;
    for (const source of sourceKinds) {
      if (
        position &&
        ['memory', 'message', 'goal', 'project', 'journal'].indexOf(source) <
          ['memory', 'message', 'goal', 'project', 'journal'].indexOf(
            position[0]!,
          )
      )
        continue;
      let after = position?.[0] === source ? position[1] : undefined;
      for (;;) {
        const where = {
          ...(options.userId ? { userId: options.userId } : {}),
          ...(after ? { id: { gt: after } } : {}),
        };
        const rows =
          source === 'journal'
            ? await this.db.journalEntry.findMany({
                where,
                orderBy: { id: 'asc' },
                take: options.batchSize,
              })
            : source === 'memory'
              ? await this.db.memory.findMany({
                  where,
                  orderBy: { id: 'asc' },
                  take: options.batchSize,
                })
              : source === 'goal'
                ? await this.db.goal.findMany({
                    where,
                    orderBy: { id: 'asc' },
                    take: options.batchSize,
                  })
                : source === 'project'
                  ? await this.db.project.findMany({
                      where,
                      orderBy: { id: 'asc' },
                      take: options.batchSize,
                    })
                  : await this.db.message.findMany({
                      where,
                      orderBy: { id: 'asc' },
                      take: options.batchSize,
                    });
        if (!rows.length) break;
        for (const row of rows) {
          scanned++;
          const work = async (
            tx: Parameters<Parameters<UnitOfWork['retry']>[0]>[0],
          ) => {
            const live =
              source === 'journal'
                ? await tx.journalEntry.findFirst({
                    where: { id: row.id, userId: row.userId },
                    include: { currentVersion: true },
                  })
                : source === 'memory'
                  ? await tx.memory.findFirst({
                      where: { id: row.id, userId: row.userId },
                      include: { activeVersion: true },
                    })
                  : source === 'goal'
                    ? await tx.goal.findFirst({
                        where: { id: row.id, userId: row.userId },
                      })
                    : source === 'project'
                      ? await tx.project.findFirst({
                          where: { id: row.id, userId: row.userId },
                        })
                      : await tx.message.findFirst({
                          where: { id: row.id, userId: row.userId },
                        });
            if (!live) return false;
            const doc = await tx.searchDocument.findFirst({
              where: {
                userId: row.userId,
                ...(source === 'journal'
                  ? { journalEntryId: row.id }
                  : source === 'memory'
                    ? { memoryId: row.id }
                    : source === 'goal'
                      ? { goalId: row.id }
                      : source === 'project'
                        ? { projectId: row.id }
                        : { messageId: row.id }),
              },
            });
            const embeddingMissing =
              source !== 'message' &&
              (!doc || !journalSkipValid(doc, this.env)) &&
              !this.env.unavailable &&
              (!doc?.embeddedAt ||
                doc.embeddedContentHash !== doc.contentHash ||
                doc.embeddingModel !== this.env.model ||
                doc.embeddingDimensions !== this.env.dimensions ||
                doc.embeddingVersion !== this.env.embeddingVersion);
            const needed =
              options.mode === 'rebuild' ||
              !doc ||
              doc.indexVersion !==
                sourceIndexVersion({
                  journalEntryId: source === 'journal' ? row.id : null,
                  goalId: source === 'goal' ? row.id : null,
                  projectId: source === 'project' ? row.id : null,
                }) ||
              ('materialRevision' in live &&
                (doc.journalMaterialRevision !== live.materialRevision ||
                  (doc.embeddingSkipReason !== null &&
                    doc.embeddingSkipConfigHash !==
                      journalSkipConfigHash(this.env)))) ||
              ('title' in live &&
                doc.contentHash !==
                  textHash(await searchableGoalProject(live))) ||
              ('activeVersionId' in live &&
                doc.memoryVersionId !== live.activeVersionId) ||
              embeddingMissing;
            if (!needed) return false;
            const sourceFilter = {
              userId: row.userId,
              type: 'REINDEX_SEARCH_DOCUMENT' as const,
              sourceJournalEntryId: source === 'journal' ? row.id : null,
              sourceMemoryId: source === 'memory' ? row.id : null,
              sourceMessageId: source === 'message' ? row.id : null,
              sourceGoalId: source === 'goal' ? row.id : null,
              sourceProjectId: source === 'project' ? row.id : null,
            };
            const latest = await tx.job.findFirst({
              where: sourceFilter,
              orderBy: { createdAt: 'desc' },
            });
            if (latest?.status === 'FAILED' && !options.retryFailed)
              return false;
            if (!options.apply) return true;
            if (
              doc &&
              options.regenerateEmbeddings &&
              source !== 'message' &&
              !journalSkipValid(doc, this.env)
            ) {
              await this.indexer.clearVector(tx, doc.id);
              await tx.searchDocument.update({
                where: { id: doc.id },
                data: { revision: { increment: 1 } },
              });
            }
            if (options.retryFailed && doc) {
              const current = await tx.searchDocument.findUniqueOrThrow({
                where: { id: doc.id },
              });
              await this.indexer.enqueueEmbedding(tx, current, true);
            }
            await enqueueReindex(
              tx,
              row.userId,
              source === 'journal'
                ? { journalEntryId: row.id }
                : 'role' in live
                  ? { messageId: row.id, role: live.role }
                  : source === 'goal'
                    ? { goalId: row.id }
                    : source === 'project'
                      ? { projectId: row.id }
                      : { memoryId: row.id },
            );
            return true;
          };
          const needed = options.apply
            ? await this.uow.retry(async (tx) => {
                await this.uow.lockUser(tx, row.userId);
                return work(tx);
              })
            : await work(this.db);
          if (needed) scheduled++;
        }
        after = rows.at(-1)!.id;
        report({ scanned, scheduled, cursor: `${source}:${after}` });
        if (rows.length < options.batchSize) break;
      }
    }
    return { scanned, scheduled, applied: options.apply };
  }
}
