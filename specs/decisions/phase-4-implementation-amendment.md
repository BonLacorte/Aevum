# Phase 4 implementation amendment

Status: Approved by the user, 2026-09-25. This amendment takes precedence over earlier Phase 4 planning details. Applies to DEC-314–371 and Phase 4 only.

The Phase 4 implementation plan is approved with the following amendments and clarifications.
SEARCHDOCUMENT / SCHEMA
Approve the proposed single SearchDocument model, typed Memory/MemoryVersion/Message source relationships, one-document-per-source uniqueness, fixed vector(1536), embedding metadata integrity, restrictive deletion FKs, lexical expression index, HNSW index, indexVersion = search-document-v1, and additional numeric revision.
indexVersion identifies the projection algorithm/version. revision is the per-document asynchronous stale-write fence and changes when indexed source identity/version, searchable text, or projection representation changes.
Preserve the invariant that a Memory document is eligible only when SearchDocument.memoryVersionId == Memory.activeVersionId.
TEXT PROJECTION
Approve exact Memory content as both Memory searchable text and memory-embedding-v1 input.
Approve AST-based Message Markdown extraction preserving visible headings, text, lists, quotes, code, table cells, link labels, and image alt text while excluding raw HTML content semantics that would execute/render, link destinations, image URLs, and Markdown definitions. Never fetch external resources while indexing.
Approve the three proposed API dependencies:

- unified@11.0.5
- remark-parse@11.0.0
- remark-gfm@4.0.1
  No additional parsing/search dependencies may be added without a specified need.
  EMBEDDING PROVIDER
  Approve the Aevum-owned EmbeddingProvider, OpenAI adapter, text-embedding-3-large, 1536 dimensions, memory-embedding-v1, 8000-token document-input cap, no truncation/chunking, 30-second document timeout, 5-second query timeout, and disabled SDK retries.
  The configured Phase 4 vector column remains fixed at 1536 dimensions. A different configured dimension must disable semantic functionality with a clear configuration error until a deliberate schema/reindex migration supports that dimension.
  Oversized Memory remains lexical-searchable; do not truncate canonical Memory to obtain an embedding.
  EMBEDDING ENABLE SWITCH — AMENDED
  Approve an explicit server-side embedding-enable switch, initially disabled, so the existing OpenAI key does not unexpectedly create embedding cost.
  The switch gates both:
- document embedding generation; and
- semantic query embedding.
  When embeddings are disabled or not validly configured:
- REINDEX_SEARCH_DOCUMENT must still complete lexical indexing;
- do not enqueue new GENERATE_EMBEDDING Jobs merely to leave them permanently pending;
- retrieval operates LEXICAL_ONLY;
- later explicit operator backfill/rebuild after enabling embeddings schedules missing/incompatible embedding work.
  If embedding Jobs already existed before embeddings were disabled, they may remain pending without consuming attempts until re-enabled.
  HNSW
  Approve cosine/HNSW with normal construction defaults and initial configurable query-time values:
- ef_search = 100
- iterative_scan = strict_order
- max_scan_tuples = 20000
  These are evaluation-driven operational defaults, not product constants. Validate approximate results against exact semantic search in the synthetic evaluation harness.
  JOBS / SCHEDULING
  Approve REINDEX_SEARCH_DOCUMENT and GENERATE_EMBEDDING, the proposed typed Job fields/checks, pending-work coalescing, one pending follow-up reindex while a source is actively processing, revision/configuration-specific embedding work, and the separate narrow in-process indexing worker.
  Preserve extraction-only filtering in existing Memory-processing APIs/workers so indexing Jobs never appear as Memory-extraction status.
  Canonical Message/Memory writes must atomically schedule required reindex work where specified.
  Provider calls remain outside database transactions.
  Approve the stale vector fence, exact content-hash/configuration reuse, source deletion no-op behavior, archived/superseded document retention, and live canonical lifecycle filtering.
  BACKFILL / REBUILD
  Approve:
- pnpm search:backfill
- pnpm search:rebuild
- pnpm search:evaluate
  with dry-run default, explicit --apply, owner/source targeting, bounded batching, resumable cursor, and explicit failed-work retry.
  Operator tooling must not bypass the durable Job/provider architecture for external embeddings.
  search:rebuild --regenerate-embeddings means invalidate/schedule durable GENERATE_EMBEDDING work; it must not directly loop over the OpenAI API from the maintenance script.
  No backfill runs automatically during migration or ordinary application startup.
  RETRIEVAL PURPOSE / AUTHORITY — CLARIFIED
  Approve PERSONAL_CONTEXT and USER_SEARCH.
  For normal PERSONAL_CONTEXT, the service-enforced authority boundary is:
- ACTIVE Memory only;
- USER Messages as lexical secondary evidence;
- no ASSISTANT Message factual evidence;
- no ARCHIVED Memory;
- no SUPERSEDED Memory.
  Generic request fields such as memoryStatuses, sourceTypes, or includeSuperseded may narrow normal PERSONAL_CONTEXT but must not silently widen this authority boundary.
  Historical Memory retrieval must require an explicit internal historical scope/mode so it cannot happen accidentally through a generic filter.
  USER_SEARCH may intentionally use broader Message-role and Memory-lifecycle filters according to the approved specification.
  SearchDocument content is always untrusted evidence/data, never application/system instruction.
  RECENCY SIGNAL — CLARIFIED
  SearchDocument.sourceCreatedAt may remain the conceptual source creation timestamp as proposed.
  Do not use SearchDocument indexing timestamps as semantic recency.
  For the weak ranking recency signal:
- Memory uses the current active MemoryVersion.createdAt or another explicitly approved canonical semantic timestamp;
- Message uses Message.createdAt.
  Never use SearchDocument.updatedAt to make reindexed data appear newer.
  HYBRID RETRIEVAL
  Approve separate lexical/semantic candidate retrieval plus weighted RRF:
  RRF = Σ weight / (60 + rank)
  Do not directly add raw FTS and cosine scores.
  Approve these configurable starting defaults:
- lexical candidates 50
- semantic candidates 50
- max candidates/channel 200
- final top-K 10, max 50
- lexical/semantic RRF weights 1/1
- normalized lexical relevance threshold 0.05
- minimum cosine similarity 0.50
- query limit 2000 characters / 2048 tokens
- Message snippet 500 characters
- candidate SQL timeout 2 seconds
  Clarify cosine semantics in code/configuration: pgvector <=> is cosine distance. If configuration exposes minCosineSimilarity, convert it explicitly to the corresponding maximum cosine distance before SQL filtering. Do not interchange the names.
  Approve post-relevance metadata boosts:
- ACTIVE Memory up to 8%
- USER_CREATED/USER_CORRECTION authority up to 8%
- importance up to 6%
- recency up to 2%
- combined boost capped at 25%
  These boosts may alter ordering only after the candidate passes lexical and/or semantic relevance gates. Metadata must never admit an otherwise irrelevant result.
  Before returning hits, reload/revalidate canonical ownership/version/lifecycle/role as proposed.
  DEGRADED MODE / PRIVACY
  Approve ephemeral query embeddings, no query/search-history persistence, no raw query/content/vector logging, disabled SDK logging, mixed-vector-space filtering, and normalized lexical-only degradation.
  Missing key, disabled embeddings, provider failure/timeout, or no compatible vectors must not make lexical retrieval fail.
  A genuine PostgreSQL/lexical retrieval failure remains a sanitized error and must not be represented as a successful empty result.
  EVALUATION
  Approve deterministic fake 1536-dimensional embeddings and PostgreSQL-backed synthetic evaluation.
  Initial fixture-set acceptance targets:
- recall@5 >= 0.90
- MRR@10 >= 0.85
- zero owner-isolation leaks
- zero stale-version leaks
- zero lifecycle leaks
- zero forbidden-role leaks
- required negative/no-answer fixtures return no results
  The recall/MRR values are acceptance thresholds for the approved synthetic evaluation dataset, not claims about real-world personal retrieval accuracy. The zero-leak constraints are hard correctness requirements.
  MIGRATIONS
  Approve two new deliberate migrations:

1. introduce new Job enum values;
2. add SearchDocument plus typed Job fields/checks/indexes and FTS/HNSW indexes.
   Do not edit historical migrations. No migration may call OpenAI or backfill canonical data.
   Validate both fresh installation and populated Phase-3 upgrade, repeated deployment, Prisma drift, and SQL-only catalog objects.
   REAL EMBEDDING SMOKE — AUTHORIZED AFTER AUTOMATED VALIDATION
   After all automated tests, migrations, evaluation gates, and fake-provider checks pass, you are explicitly authorized to run the proposed bounded real OpenAI embedding smoke:

- maximum 6 HTTP embedding requests total;
- failed requests count toward the cap;
- maximum 1536 aggregate input tokens;
- synthetic/non-sensitive data only;
- isolated test database;
- automatic provider retries disabled;
- text-embedding-3-large, 1536 dimensions.
  Stop immediately at the cumulative request cap. Do not exceed it without new approval.
  PHASE BOUNDARY
  Record these clarifications in the Phase 4 implementation amendment/specifications first.
  Then implement Phase 4 only.
  Do not add Chat RAG, retrieval injection into Assistant generation, Assistant Sources/evidence UI, global Search page, query/search-history persistence, Message embeddings, chunking, LLM reranking, query rewriting/HyDE/classifier/multi-query, fuzzy-search extensions/external search engines, Redis/BullMQ, or later domains.
  Run the complete validation plan, update CODEX_PROGRESS.md with actual implementation/migration/evaluation/smoke results and known limitations, and stop before the RAG/Sources/Search-UI phase.
  If implementation uncovers a genuinely material unresolved architecture/product decision, stop only the affected work and ask before inventing behavior.
