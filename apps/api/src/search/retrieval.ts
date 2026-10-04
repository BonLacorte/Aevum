import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { UnitOfWork } from '../database/unit-of-work';
import {
  Prisma,
  type GoalStatus,
  type ProjectStatus,
  type MemoryStatus,
} from '../generated/prisma/client';
import { Problem } from '../http/problem';
import { tokenCounter } from '../generation/context';
import {
  JOURNAL_INDEX_VERSION,
  INDEX_VERSION,
  GOAL_PROJECT_INDEX_VERSION,
  SEARCH_ENV,
  type SearchEnvironment,
} from './config';
import { journalSkipConfigHash } from './journal-embedding';
import {
  searchableJournal,
  searchableGoalProject,
  goalEvidence,
  projectEvidence,
} from './text';
import {
  EMBEDDING_PROVIDER,
  vectorLiteral,
  type EmbeddingProvider,
} from './provider';

export type RetrievalRequest = {
  query: string;
  purpose: 'PERSONAL_CONTEXT' | 'USER_SEARCH';
  topK?: number;
  sourceTypes?: ('MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT' | 'JOURNAL')[];
  memoryStatuses?: MemoryStatus[];
  goalStatuses?: GoalStatus[];
  projectStatuses?: ProjectStatus[];
  conversationStatus?: 'active' | 'archived' | 'all';
  excludeConversationId?: string;
  window?: boolean;
  rankingTime?: number;
};
export type RetrievalHit = {
  sourceType: 'MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT' | 'JOURNAL';
  sourceId: string;
  sourceVersionId?: string;
  resourceVersion?: number;
  journalMaterialRevision?: number;
  journalPartial?: boolean;
  journalBodyStart?: number | null;
  journalBodyEnd?: number | null;
  contentOrSnippet: string;
  truncated: boolean;
  retrievalChannels: ('LEXICAL' | 'SEMANTIC')[];
  lexicalScore?: number;
  semanticScore?: number;
  fusedScore: number;
  rank: number;
  canonicalMetadata: {
    status?: MemoryStatus | GoalStatus | ProjectStatus;
    title?: string;
    entryDate?: string;
    tags?: string[];
    updatedAt?: string;
    targetDate?: string | null;
    goalId?: string;
    historical?: boolean;
    archived?: boolean;
    type?: string;
    authorKind?: string;
    effectiveImportance?: number;
    confidence?: number;
    validFrom?: string | null;
    validUntil?: string | null;
    createdAt: string;
    role?: 'USER' | 'ASSISTANT';
    conversationId?: string;
    sequence?: string;
  };
};
export type RetrievalResult = {
  mode: 'HYBRID' | 'LEXICAL_ONLY';
  bounded?: boolean;
  degradedReason?: string;
  hits: RetrievalHit[];
};
type Candidate = {
  id: string;
  sourceId: string;
  sourceVersionId: string | null;
  sourceType: 'MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT' | 'JOURNAL';
  score: number;
};
export function metadataMultiplier(
  active: boolean,
  authority: boolean,
  importance: number,
  canonicalTime: Date,
  now: number,
): number {
  const recency =
    0.02 * 2 ** (-Math.max(0, now - canonicalTime.getTime()) / (90 * 86400000));
  return (
    1 +
    Math.min(
      0.25,
      (active ? 0.08 : 0) +
        (authority ? 0.08 : 0) +
        (0.06 * (importance - 1)) / 4 +
        recency,
    )
  );
}
@Injectable()
export class RetrievalService {
  constructor(
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(SEARCH_ENV) private env: SearchEnvironment,
    @Inject(EMBEDDING_PROVIDER) private provider: EmbeddingProvider,
  ) {}
  retrieve(
    auth: AuthContext,
    request: RetrievalRequest,
    signal = new AbortController().signal,
  ) {
    return this.run(auth, request, false, signal);
  }
  queryTooLarge(query: string) {
    return (
      query.length > this.env.queryCharacters ||
      tokenCounter(this.env.model)(query) > this.env.queryTokens
    );
  }
  // Explicit internal entry point. No generic request filter can enable this mode.
  retrieveHistoricalContext(
    auth: AuthContext,
    request: Omit<RetrievalRequest, 'purpose'>,
    signal = new AbortController().signal,
  ) {
    return this.run(
      auth,
      { ...request, purpose: 'PERSONAL_CONTEXT' },
      true,
      signal,
    );
  }
  private scope(request: RetrievalRequest, historical: boolean) {
    const allowed: MemoryStatus[] =
      request.purpose === 'USER_SEARCH'
        ? ['ACTIVE', 'ARCHIVED', 'SUPERSEDED']
        : historical
          ? ['ACTIVE', 'SUPERSEDED']
          : ['ACTIVE'];
    const statuses = (
      request.memoryStatuses ??
      (historical || request.purpose === 'USER_SEARCH' ? allowed : ['ACTIVE'])
    ).filter((s) => allowed.includes(s as MemoryStatus));
    return {
      statuses,
      memory: request.sourceTypes?.includes('MEMORY') ?? true,
      message: request.sourceTypes?.includes('MESSAGE') ?? true,
      journal: request.sourceTypes?.includes('JOURNAL') ?? true,
      goal: request.sourceTypes?.includes('GOAL') ?? true,
      project: request.sourceTypes?.includes('PROJECT') ?? true,
      assistant: request.purpose === 'USER_SEARCH',
    };
  }
  private eligibility(
    userId: string,
    request: RetrievalRequest,
    historical: boolean,
  ) {
    const scope = this.scope(request, historical);
    const lifecycle = scope.statuses.length
      ? Prisma.sql`m.status::text IN (${Prisma.join(scope.statuses)})`
      : Prisma.sql`FALSE`;
    const goalStatus = request.goalStatuses?.length
      ? Prisma.sql`g.status::text IN (${Prisma.join(request.goalStatuses)})`
      : Prisma.sql`TRUE`;
    const projectStatus = request.projectStatuses?.length
      ? Prisma.sql`p.status::text IN (${Prisma.join(request.projectStatuses)})`
      : Prisma.sql`TRUE`;
    const conversation =
      request.conversationStatus === 'active'
        ? Prisma.sql`c.archived_at IS NULL`
        : request.conversationStatus === 'archived'
          ? Prisma.sql`c.archived_at IS NOT NULL`
          : Prisma.sql`TRUE`;
    const thread = request.excludeConversationId
      ? Prisma.sql`msg.conversation_id <> ${request.excludeConversationId}::uuid`
      : Prisma.sql`TRUE`;
    return Prisma.sql`d.user_id=${userId}::uuid AND ((d.journal_entry_id IS NULL AND d.goal_id IS NULL AND d.project_id IS NULL AND d.index_version=${INDEX_VERSION}) OR ((d.goal_id IS NOT NULL OR d.project_id IS NOT NULL) AND d.index_version=${GOAL_PROJECT_INDEX_VERSION}) OR (d.journal_entry_id IS NOT NULL AND d.index_version=${JOURNAL_INDEX_VERSION})) AND ((
      ${scope.memory} AND d.memory_id IS NOT NULL AND m.user_id=d.user_id AND m.active_version_id=d.memory_version_id AND ${lifecycle}
    ) OR (${scope.message} AND d.message_id IS NOT NULL AND msg.user_id=d.user_id AND (${scope.assistant} OR msg.role='USER') AND ${conversation} AND ${thread}) OR (${scope.goal} AND d.goal_id IS NOT NULL AND g.user_id=d.user_id AND ${goalStatus}) OR (${scope.project} AND d.project_id IS NOT NULL AND p.user_id=d.user_id AND ${projectStatus}) OR (${scope.journal} AND j.user_id=d.user_id AND j.material_revision=d.journal_material_revision AND jv.id=d.journal_entry_version_id AND jv.journal_entry_id=j.id AND jv.user_id=d.user_id AND jv.material_revision=j.material_revision))`;
  }
  private async lexical(
    auth: AuthContext,
    request: RetrievalRequest,
    historical: boolean,
  ) {
    return this.uow.run(auth, async (tx) => {
      await tx.$queryRaw`SELECT set_config('statement_timeout',${String(this.env.sqlMs)},true)`;
      return tx.$queryRaw<Candidate[]>(Prisma.sql`WITH ranked AS (
        SELECT d.id,COALESCE(d.memory_id,d.message_id,d.goal_id,d.project_id,d.journal_entry_id) AS "sourceId",COALESCE(d.memory_version_id::text,g.version::text,p.version::text,d.journal_entry_version_id::text) AS "sourceVersionId",
          CASE WHEN d.memory_id IS NOT NULL THEN 'MEMORY' WHEN d.message_id IS NOT NULL THEN 'MESSAGE' WHEN d.goal_id IS NOT NULL THEN 'GOAL' WHEN d.project_id IS NOT NULL THEN 'PROJECT' ELSE 'JOURNAL' END AS "sourceType",
          ts_rank_cd(to_tsvector('simple'::regconfig,d.searchable_text),q.query,32)::float8 AS score
        FROM search_documents d LEFT JOIN memories m ON m.id=d.memory_id LEFT JOIN messages msg ON msg.id=d.message_id LEFT JOIN goals g ON g.id=d.goal_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN conversations c ON c.id=msg.conversation_id LEFT JOIN journal_entries j ON j.id=d.journal_entry_id LEFT JOIN journal_entry_versions jv ON jv.id=d.journal_entry_version_id
        CROSS JOIN (SELECT ${request.purpose === 'USER_SEARCH' ? Prisma.sql`plainto_tsquery('simple'::regconfig,${request.query})` : Prisma.sql`websearch_to_tsquery('simple'::regconfig,${request.query})`} AS query) q
        WHERE ${this.eligibility(auth.userId, request, historical)} AND querytree(q.query) NOT IN ('','T')
          AND to_tsvector('simple'::regconfig,d.searchable_text) @@ q.query
      ) SELECT * FROM ranked WHERE score>=${this.env.lexicalThreshold} ORDER BY score DESC,"sourceId" LIMIT ${this.env.lexicalCandidates}`);
    });
  }
  private compatible() {
    return Prisma.sql`(d.memory_id IS NOT NULL OR d.goal_id IS NOT NULL OR d.project_id IS NOT NULL OR d.journal_entry_id IS NOT NULL) AND d.embedding IS NOT NULL AND d.embedding_model=${this.env.model} AND d.embedding_dimensions=${this.env.dimensions} AND d.embedding_version=${this.env.embeddingVersion} AND d.embedded_content_hash=d.content_hash`;
  }
  private async hasVectors(
    auth: AuthContext,
    request: RetrievalRequest,
    historical: boolean,
  ) {
    return this.uow.run(auth, async (tx) => {
      const rows = await tx.$queryRaw<{ present: boolean }[]>(
        Prisma.sql`SELECT EXISTS(SELECT 1 FROM search_documents d LEFT JOIN memories m ON m.id=d.memory_id LEFT JOIN messages msg ON msg.id=d.message_id LEFT JOIN goals g ON g.id=d.goal_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN conversations c ON c.id=msg.conversation_id LEFT JOIN journal_entries j ON j.id=d.journal_entry_id LEFT JOIN journal_entry_versions jv ON jv.id=d.journal_entry_version_id WHERE ${this.eligibility(auth.userId, request, historical)} AND ${this.compatible()}) AS present`,
      );
      return rows[0]!.present;
    });
  }
  private async semantic(
    auth: AuthContext,
    request: RetrievalRequest,
    historical: boolean,
    vector: number[],
    exact?: boolean,
  ) {
    const literal = vectorLiteral(vector);
    return this.uow.run(auth, async (tx) => {
      await tx.$queryRaw`SELECT set_config('statement_timeout',${String(this.env.sqlMs)},true),set_config('hnsw.ef_search',${String(this.env.efSearch)},true),set_config('hnsw.iterative_scan','strict_order',true),set_config('hnsw.max_scan_tuples',${String(this.env.maxScanTuples)},true)`;
      if (exact)
        await tx.$queryRaw`SELECT set_config('enable_indexscan','off',true),set_config('enable_bitmapscan','off',true)`;
      if (exact === false)
        await tx.$queryRaw`SELECT set_config('enable_seqscan','off',true),set_config('enable_bitmapscan','off',true),set_config('enable_sort','off',true),set_config('jit','off',true)`;
      const query = Prisma.sql`WITH nearest AS MATERIALIZED (
        SELECT d.id,COALESCE(d.memory_id,d.goal_id,d.project_id,d.journal_entry_id) AS "sourceId",COALESCE(d.memory_version_id::text,g.version::text,p.version::text,d.journal_entry_version_id::text) AS "sourceVersionId",CASE WHEN d.memory_id IS NOT NULL THEN 'MEMORY' WHEN d.goal_id IS NOT NULL THEN 'GOAL' WHEN d.project_id IS NOT NULL THEN 'PROJECT' ELSE 'JOURNAL' END AS "sourceType",d.embedding <=> ${literal}::vector AS distance
        FROM search_documents d LEFT JOIN memories m ON m.id=d.memory_id LEFT JOIN messages msg ON msg.id=d.message_id LEFT JOIN goals g ON g.id=d.goal_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN conversations c ON c.id=msg.conversation_id LEFT JOIN journal_entries j ON j.id=d.journal_entry_id LEFT JOIN journal_entry_versions jv ON jv.id=d.journal_entry_version_id
        WHERE ${this.eligibility(auth.userId, request, historical)} AND ${this.compatible()}
        ORDER BY d.embedding <=> ${literal}::vector LIMIT ${this.env.semanticCandidates}
      ) SELECT id,"sourceId","sourceVersionId","sourceType",(1-distance)::float8 AS score FROM nearest ORDER BY distance,"sourceId"`;
      if (exact === false) {
        const plan = await tx.$queryRaw(
          Prisma.sql`EXPLAIN (FORMAT JSON) ${query}`,
        );
        if (
          !JSON.stringify(plan).includes('search_documents_embedding_hnsw_idx')
        )
          throw new Error('Evaluation did not exercise the HNSW index.');
      }
      return tx.$queryRaw<Candidate[]>(query);
    });
  }
  // Offline evaluation helper; caller supplies a fake vector, no provider request.
  async evaluateCandidates(
    auth: AuthContext,
    request: RetrievalRequest,
    vector: number[],
    exact: boolean,
  ) {
    return (await this.semantic(auth, request, false, vector, exact)).filter(
      (c) => c.score >= this.env.minCosineSimilarity,
    );
  }
  private async run(
    auth: AuthContext,
    request: RetrievalRequest,
    historical: boolean,
    parent: AbortSignal,
  ): Promise<RetrievalResult> {
    if (
      !['PERSONAL_CONTEXT', 'USER_SEARCH'].includes(request.purpose) ||
      typeof request.query !== 'string' ||
      !request.query.trim() ||
      request.query.length > this.env.queryCharacters ||
      tokenCounter(this.env.model)(request.query) > this.env.queryTokens ||
      (request.topK !== undefined &&
        (!Number.isInteger(request.topK) ||
          request.topK < 1 ||
          request.topK > 50))
    )
      throw new Problem(
        422,
        'RETRIEVAL_QUERY_INVALID',
        'Invalid retrieval request.',
      );
    try {
      const lexical = await this.lexical(auth, request, historical);
      let semantic: Candidate[] = [];
      let semanticBounded = false;
      let degradedReason = this.env.unavailable;
      if (!degradedReason)
        try {
          if (!(await this.hasVectors(auth, request, historical)))
            degradedReason = 'NO_COMPATIBLE_EMBEDDINGS';
          else {
            const signal = AbortSignal.any([
              parent,
              AbortSignal.timeout(this.env.queryMs),
            ]);
            const result = await this.provider.embed(
              {
                input: request.query,
                model: this.env.model,
                dimensions: this.env.dimensions,
              },
              signal,
            );
            if (
              signal.aborted ||
              result.model !== this.env.model ||
              result.dimensions !== this.env.dimensions
            )
              throw new Error('unavailable');
            semantic = await this.semantic(
              auth,
              request,
              historical,
              result.vector,
            );
            semanticBounded = semantic.length >= this.env.semanticCandidates;
            semantic = semantic.filter(
              (c) => c.score >= this.env.minCosineSimilarity,
            );
          }
        } catch {
          degradedReason = 'SEMANTIC_UNAVAILABLE';
        }
      if (degradedReason && degradedReason !== 'EMBEDDINGS_DISABLED') {
        const scope = this.scope(request, historical);
        const eligibleMemory =
          scope.memory &&
          (await this.uow.run(auth, (tx) =>
            tx.memory.findFirst({
              where: {
                userId: auth.userId,
                status: { in: scope.statuses },
                activeVersionId: { not: null },
              },
              select: { id: true },
            }),
          ));
        const eligibleStructured =
          (scope.goal || scope.project) &&
          (await this.uow.run(
            auth,
            async (tx) =>
              (scope.goal &&
                (await tx.goal.findFirst({
                  where: {
                    userId: auth.userId,
                    ...(request.goalStatuses
                      ? { status: { in: request.goalStatuses } }
                      : {}),
                  },
                  select: { id: true },
                }))) ||
              (scope.project &&
                (await tx.project.findFirst({
                  where: {
                    userId: auth.userId,
                    ...(request.projectStatuses
                      ? { status: { in: request.projectStatuses } }
                      : {}),
                  },
                  select: { id: true },
                }))),
          ));
        const eligibleJournal =
          scope.journal &&
          (await this.uow.run(auth, async (tx) => {
            const rows = await tx.$queryRaw<
              { present: boolean }[]
            >`SELECT EXISTS(SELECT 1 FROM journal_entries j WHERE j.user_id=${auth.userId}::uuid AND NOT EXISTS(SELECT 1 FROM search_documents d WHERE d.user_id=j.user_id AND d.journal_entry_id=j.id AND d.journal_material_revision=j.material_revision AND d.index_version=${JOURNAL_INDEX_VERSION} AND d.embedding_skip_reason='INPUT_TOO_LARGE' AND d.embedding_skip_content_hash=d.content_hash AND d.embedding_skip_config_hash=${journalSkipConfigHash(this.env)})) AS present`;
            return rows[0]!.present;
          }));
        if (!eligibleMemory && !eligibleStructured && !eligibleJournal)
          degradedReason = 'NO_ELIGIBLE_SEMANTIC_SOURCES';
      }
      const combined = new Map<
        string,
        {
          candidate: Candidate;
          lexicalScore?: number;
          semanticScore?: number;
          fused: number;
        }
      >();
      for (const [channel, rows, weight] of [
        ['LEXICAL', lexical, this.env.lexicalWeight],
        ['SEMANTIC', semantic, this.env.semanticWeight],
      ] as const)
        rows.forEach((candidate, i) => {
          const key = `${candidate.sourceType}:${candidate.sourceId}`;
          const hit = combined.get(key) ?? { candidate, fused: 0 };
          // Do not fuse scores collected from different canonical versions.
          if (hit.candidate.sourceVersionId !== candidate.sourceVersionId)
            return;
          hit.fused += weight / (60 + i + 1);
          if (channel === 'LEXICAL') hit.lexicalScore = candidate.score;
          else hit.semanticScore = candidate.score;
          combined.set(key, hit);
        });
      const hits = await this.uow.run(auth, async (tx) => {
        const output: RetrievalHit[] = [];
        const scope = this.scope(request, historical);
        const now = request.rankingTime ?? Date.now();
        const candidates = [...combined.values()].map(
          (value) => value.candidate,
        );
        const documents = new Map(
          (
            await tx.searchDocument.findMany({
              where: {
                id: { in: candidates.map((c) => c.id) },
                userId: auth.userId,
                indexVersion: {
                  in: [
                    INDEX_VERSION,
                    GOAL_PROJECT_INDEX_VERSION,
                    JOURNAL_INDEX_VERSION,
                  ],
                },
              },
            })
          ).map((d) => [d.id, d]),
        );
        const memories = new Map(
          (
            await tx.memory.findMany({
              where: {
                id: {
                  in: candidates
                    .filter((c) => c.sourceType === 'MEMORY')
                    .map((c) => c.sourceId),
                },
                userId: auth.userId,
              },
              include: { activeVersion: true },
            })
          ).map((m) => [m.id, m]),
        );
        const messages = new Map(
          (
            await tx.message.findMany({
              where: {
                id: {
                  in: candidates
                    .filter((c) => c.sourceType === 'MESSAGE')
                    .map((c) => c.sourceId),
                },
                userId: auth.userId,
              },
            })
          ).map((m) => [m.id, m]),
        );
        const goals = new Map(
          (
            await tx.goal.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: candidates
                    .filter((c) => c.sourceType === 'GOAL')
                    .map((c) => c.sourceId),
                },
              },
            })
          ).map((g) => [g.id, g]),
        );
        const projects = new Map(
          (
            await tx.project.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: candidates
                    .filter((c) => c.sourceType === 'PROJECT')
                    .map((c) => c.sourceId),
                },
              },
            })
          ).map((p) => [p.id, p]),
        );
        const journals = new Map(
          (
            await tx.journalEntry.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: candidates
                    .filter((c) => c.sourceType === 'JOURNAL')
                    .map((c) => c.sourceId),
                },
              },
              include: { currentVersion: true },
            })
          ).map((j) => [j.id, j]),
        );
        const journalVersions = new Map(
          (
            await tx.journalEntryVersion.findMany({
              where: {
                userId: auth.userId,
                id: {
                  in: candidates
                    .filter(
                      (c) => c.sourceType === 'JOURNAL' && c.sourceVersionId,
                    )
                    .map((c) => c.sourceVersionId!),
                },
              },
            })
          ).map((v) => [v.id, v]),
        );
        const conversations = new Map(
          (
            await tx.conversation.findMany({
              where: {
                userId: auth.userId,
                id: { in: [...messages.values()].map((m) => m.conversationId) },
              },
            })
          ).map((c) => [c.id, c]),
        );
        for (const value of combined.values()) {
          const c = value.candidate;
          const doc = documents.get(c.id);
          if (!doc) continue;
          let hit: RetrievalHit;
          let multiplier: number;
          if (c.sourceType === 'MEMORY') {
            const m = memories.get(c.sourceId);
            if (
              !scope.memory ||
              !m?.activeVersion ||
              !scope.statuses.includes(m.status) ||
              m.activeVersionId !== c.sourceVersionId ||
              doc.memoryVersionId !== m.activeVersionId
            )
              continue;
            const v = m.activeVersion;
            const importance = m.userImportance ?? v.aiImportance;
            multiplier = metadataMultiplier(
              m.status === 'ACTIVE',
              v.authorKind !== 'AI_EXTRACTION',
              importance,
              v.createdAt,
              now,
            );
            hit = {
              sourceType: 'MEMORY',
              sourceId: m.id,
              sourceVersionId: v.id,
              contentOrSnippet: v.content,
              truncated: false,
              retrievalChannels: [],
              fusedScore: 0,
              rank: 0,
              canonicalMetadata: {
                status: m.status,
                type: v.type,
                authorKind: v.authorKind,
                effectiveImportance: importance,
                confidence: Number(v.confidence),
                createdAt: v.createdAt.toISOString(),
                validFrom: v.validFrom?.toISOString() ?? null,
                validUntil: v.validUntil?.toISOString() ?? null,
              },
            };
          } else if (c.sourceType === 'JOURNAL') {
            const j = journals.get(c.sourceId),
              v = journalVersions.get(c.sourceVersionId!);
            if (
              !scope.journal ||
              !j?.currentVersion ||
              !v ||
              v.journalEntryId !== j.id ||
              v.materialRevision !== j.materialRevision ||
              doc.journalMaterialRevision !== j.materialRevision ||
              doc.journalEntryVersionId !== v.id ||
              (await searchableJournal(v)) !== doc.searchableText
            )
              continue;
            multiplier = metadataMultiplier(false, false, 1, v.entryDate, now);
            hit = {
              sourceType: 'JOURNAL',
              sourceId: j.id,
              sourceVersionId: v.id,
              journalMaterialRevision: v.materialRevision,
              contentOrSnippet: doc.searchableText,
              truncated: false,
              retrievalChannels: [],
              fusedScore: 0,
              rank: 0,
              canonicalMetadata: {
                title: v.title ?? undefined,
                entryDate: v.entryDate.toISOString().slice(0, 10),
                tags: j.currentVersion.tags,
                createdAt: j.createdAt.toISOString(),
                updatedAt: j.updatedAt.toISOString(),
              },
            };
          } else if (c.sourceType === 'GOAL' || c.sourceType === 'PROJECT') {
            const source =
              c.sourceType === 'GOAL'
                ? goals.get(c.sourceId)
                : projects.get(c.sourceId);
            if (
              !source ||
              String(source.version) !== c.sourceVersionId ||
              (await searchableGoalProject(source)) !== doc.searchableText
            )
              continue;
            const historicalSource =
              source.status !== 'ACTIVE' && source.status !== 'PAUSED';
            if (
              request.purpose === 'PERSONAL_CONTEXT' &&
              historicalSource &&
              !(
                (value.lexicalScore ?? -1) >=
                  this.env.historicalLexicalThreshold ||
                (value.semanticScore ?? -2) >=
                  this.env.historicalMinCosineSimilarity
              )
            )
              continue;
            const text =
              'targetDate' in source
                ? goalEvidence(source)
                : projectEvidence(source);
            multiplier =
              metadataMultiplier(false, false, 1, source.updatedAt, now) +
              (!historicalSource ? 0.02 : 0);
            hit = {
              sourceType: c.sourceType,
              sourceId: source.id,
              resourceVersion: source.version,
              contentOrSnippet: text,
              truncated: false,
              retrievalChannels: [],
              fusedScore: 0,
              rank: 0,
              canonicalMetadata: {
                title: source.title,
                status: source.status,
                createdAt: source.createdAt.toISOString(),
                updatedAt: source.updatedAt.toISOString(),
                historical: historicalSource,
                ...('targetDate' in source
                  ? {
                      targetDate:
                        source.targetDate?.toISOString().slice(0, 10) ?? null,
                    }
                  : { goalId: source.goalId }),
              },
            };
          } else {
            const m = messages.get(c.sourceId);
            if (
              !scope.message ||
              !m ||
              (!scope.assistant && m.role !== 'USER') ||
              m.conversationId === request.excludeConversationId ||
              (request.conversationStatus === 'active' &&
                conversations.get(m.conversationId)?.archivedAt) ||
              (request.conversationStatus === 'archived' &&
                !conversations.get(m.conversationId)?.archivedAt)
            )
              continue;
            multiplier = metadataMultiplier(false, false, 1, m.createdAt, now);
            hit = {
              sourceType: 'MESSAGE',
              sourceId: m.id,
              contentOrSnippet: doc.searchableText.slice(0, this.env.snippet),
              truncated: doc.searchableText.length > this.env.snippet,
              retrievalChannels: [],
              fusedScore: 0,
              rank: 0,
              canonicalMetadata: {
                role: m.role,
                title: conversations.get(m.conversationId)?.title ?? undefined,
                archived: !!conversations.get(m.conversationId)?.archivedAt,
                conversationId: m.conversationId,
                sequence: String(m.sequence),
                createdAt: m.createdAt.toISOString(),
              },
            };
          }
          if (request.purpose === 'USER_SEARCH' && c.sourceType === 'MEMORY') {
            multiplier =
              metadataMultiplier(
                false,
                false,
                1,
                new Date(hit.canonicalMetadata.createdAt),
                now,
              ) + (hit.canonicalMetadata.status === 'ACTIVE' ? 0.02 : 0);
          }
          hit.lexicalScore = value.lexicalScore;
          hit.semanticScore = value.semanticScore;
          if (value.lexicalScore !== undefined)
            hit.retrievalChannels.push('LEXICAL');
          if (value.semanticScore !== undefined)
            hit.retrievalChannels.push('SEMANTIC');
          const maxBase =
            (this.env.lexicalWeight + this.env.semanticWeight) / 61;
          hit.fusedScore = maxBase ? (value.fused / maxBase) * multiplier : 0;
          output.push(hit);
        }
        return output
          .sort(
            (a, b) =>
              b.fusedScore - a.fusedScore ||
              a.sourceType.localeCompare(b.sourceType) ||
              a.sourceId.localeCompare(b.sourceId),
          )
          .slice(
            0,
            request.purpose === 'USER_SEARCH' && request.window
              ? undefined
              : (request.topK ?? this.env.topK),
          )
          .map((h, i) => ({ ...h, rank: i + 1 }));
      });
      return {
        mode: degradedReason ? 'LEXICAL_ONLY' : 'HYBRID',
        bounded:
          lexical.length >= this.env.lexicalCandidates || semanticBounded,
        ...(degradedReason ? { degradedReason } : {}),
        hits,
      };
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem(
        503,
        'RETRIEVAL_UNAVAILABLE',
        'Retrieval is temporarily unavailable.',
      );
    }
  }
}
