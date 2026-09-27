# Phase 6 / Set 20

Authority: DEC-516–575 and the approved [implementation amendment](../specs/decisions/phase-6-set-20-implementation-amendment.md). The specification commit is `b41b3f3`; Set 19 implementation is `32c1ad4`.

## Surfaces

- `/search` explicitly submits a query to `GET /api/v1/search`. Search covers owned Memories, Goals, Projects and both Message roles. Filters use `sourceTypes`, `memoryStatuses`, `goalStatuses`, `projectStatuses`, and `conversationStatus`; omitted lifecycle filters include all states. Plain-text results navigate to canonical records.
- `/today` uses `GET /api/v1/today` for active Goals and active/paused Projects. It reads canonical records immediately, uses the profile timezone for date labels, and makes no provider requests. Quick Capture explicitly creates a Conversation through the existing CSRF/idempotency-protected API.
- `/timeline` uses `GET /api/v1/timeline`. It shows creation and latest current lifecycle facts for surviving Goals/Projects, not a full change history. Creation entries explicitly label current status rather than claiming that status existed at creation.

Search defaults to 50 candidates per channel (hard configuration maximum 200), 20 results per page (maximum 100) and a 15-minute encrypted cursor. It pages a bounded fused window and exposes no exhaustive total. A full channel produces neutral top-match wording. Cursors bind owner/query digest/normalized filters/page size/ranking configuration/retrieval mode/time anchor/offset/expiry, with no raw query, vectors, scores or diagnostics. Queries and candidate sets are not persisted. Mode/configuration changes require a fresh Search; concurrent canonical edits may change later pages.

## Indexing and retrieval

The single migration `20260928000000_set20_knowledge_surfaces` adds typed owned Goal/Project references to SearchDocument, Job and GenerationEvidence, restrictive composite foreign keys, source-shape checks, source uniqueness and Timeline indexes. The existing 1536-dimensional cosine HNSW index now covers Memory/Goal/Project only. No migration/startup backfill or provider request occurs.

Goal/Project creation and actual title/description changes enqueue durable reindex Jobs atomically. Projection version `goal-project-search-document-v1` uses literal title plus visible Markdown description, with no lifecycle, target date, parent title or relations in embedding input. Metadata-only mutations reuse vectors. Canonical hydration and embedding completion fences reject stale text, mismatched document revisions, incompatible spaces and deleted sources. The existing PostgreSQL claim/lease/recovery mechanism handles the extended typed Jobs.

Embeddings remain disabled by default and use the existing configured model, dimension and `memory-embedding-v1` identity when explicitly enabled. Ordinary relevance gates remain unchanged. Historical Goal/Project personal context requires lexical relevance at least 0.10 OR cosine similarity at least 0.65. These are server configuration, never automatically evaluation-tuned. Relevance remains primary; lifecycle influence is modest. Manual relations and parent hierarchy do not expand retrieval.

## RAG and Sources

New generations use executable `conversation-v3` and `personal-context-v2`; the prior v2/v1 implementation is retained in `personal-context-legacy.ts`, and original conversation-v1 remains available. Factual conflict authority follows DEC-535 independently of retrieval rank. Exact title/Markdown/status and Goal calendar target date are stored in immutable evidence JSON snapshots, with current resource versions fenced before dispatch and final save. IDs/scores never enter the model evidence block.

Sources display stored snapshots, resource version changes, and links to current canonical records. Source deletion removes evidence, index/vector and typed Jobs while preserving completed Assistant prose. Set 19 hierarchy, original creation receipts, independent Memory relations and ownership/version semantics remain authoritative.

## Operator commands

Operator commands default to dry run. Use the existing explicit owner/all-users scope and `--apply` only after reviewing output:

```powershell
pnpm search:backfill --user <uuid> --source goal
pnpm search:backfill --user <uuid> --source project
pnpm search:rebuild --user <uuid> --source all
```

These commands schedule durable work. With embeddings enabled, subsequent workers can make provider requests; Set 20 validation keeps real providers disabled and uses synthetic fake adapters.

New configuration examples are in `apps/api/.env.example`: historical gates, cursor TTL, and Today section limits. Search candidate and page settings reuse existing server configuration.

## Validation

```powershell
pnpm db:config
pnpm db:up
pnpm db:test:setup
pnpm prisma:validate
pnpm prisma:migrate:deploy
pnpm prisma:migrate:status
pnpm set20:validate-migrations
pnpm test
pnpm test:integration
pnpm search:evaluate
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
git diff --check
```

The migration harness creates separately named synthetic fresh/upgrade databases, checks repeat deployment and Prisma drift, compares all original columns (including Goal/Project relations and receipts), and verifies restrictive constraints/indexes without resetting existing data. Evaluation extends the synthetic Memory suite with current and historical Goals/Projects, fake semantic vectors, lexical-only recall and zero-leak gates. Browser validation must use fake providers and synthetic owned records. Actual results and retained validation database names belong in `CODEX_PROGRESS.md`.

No new dependencies, Journal integration, Message embeddings, Tasks, reminders, agents, automations or Set 21 features are included.
