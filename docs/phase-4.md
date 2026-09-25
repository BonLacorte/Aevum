# Phase 4 retrieval operations

Phase 4 adds derived Memory/Message indexing and internal retrieval. It does not connect retrieval to Chat, expose a Search REST endpoint, or add Search/Sources UI. Existing authentication and Memory processing APIs keep their contracts.

## Configuration

All settings are server-only in `apps/api/.env`. `AEVUM_EMBEDDING_ENABLED` defaults to `false` and gates both document and query embedding. Lexical indexing remains enabled. A missing key or invalid embedding configuration does not block application startup or lexical retrieval. No new embedding Jobs are created in that state; previously pending embedding Jobs consume no attempts while disabled.

After deliberate enablement, run an explicit backfill to schedule missing vectors. Neither migration nor ordinary startup backfills historical data. New canonical writes schedule their own indexing.

Model defaults to `text-embedding-3-large`, dimensions to `1536`, and input version to `memory-embedding-v1`. The database column is fixed at `vector(1536)`; changing the configuration cannot resize it. Unsupported dimensions/input versions disable semantics. A model change requires a controlled rollout and explicit reindexing; retrieval only compares matching model/dimensions/version. Stop old workers before changing deployment configuration.

Embedding input is exact canonical Memory content. No provenance, profile, Message text, or generated instructions are appended. Whole inputs above the 8,000-token conservative local cap remain lexical-only with a failed embedding Job. Messages never receive vectors. Queries and query vectors are ephemeral and never written to Jobs or history.

The search worker runs in the API process with one active task per process, PostgreSQL claiming, one processing task per owner/type, 60-second leases, 15-second heartbeats and bounded recovery/retry. Extraction runs independently and its status API excludes indexing Jobs.

## Maintenance commands

Run from the repository root. Commands default to dry-run and require an explicit owner or `--all-users`:

```text
pnpm search:backfill --user <UUID>
pnpm search:backfill --user <UUID> --apply
pnpm search:rebuild --user <UUID> --source memory --apply
pnpm search:rebuild --user <UUID> --regenerate-embeddings --apply
pnpm search:backfill --all-users --batch-size 100 --apply
pnpm search:backfill --user <UUID> --retry-failed --apply
```

Use `--source memory|message|all` and `--cursor memory:<UUID>` or `message:<UUID>` to resume a scan. Batch size is 1–1000, default 100. Each reported cursor is the last scanned canonical ID. Concurrent writes schedule their own work, so the scan is not a frozen snapshot.

Backfill schedules missing/stale projections and, when enabled, missing/incompatible embeddings. Rebuild re-derives canonical projections without deleting the entire index. Equal input/configuration reuses vectors. `--regenerate-embeddings` invalidates vectors and queues durable work; maintenance commands never call OpenAI directly and never start workers. Run the API to process queued work. `--retry-failed` explicitly permits failed work to be retried; embedding retry grants one additional attempt.

## Retrieval

`RetrievalService.retrieve` accepts authenticated session context and explicit purpose. Normal `PERSONAL_CONTEXT` permits ACTIVE Memory and lexical USER Messages; generic filters only narrow it. `retrieveHistoricalContext` is the separate internal historical entry point allowing SUPERSEDED but never ARCHIVED Memory. `USER_SEARCH` may explicitly select broader Memory states and includes both Message roles. Archived Conversations retain searchable Messages.

Lexical candidates use PostgreSQL `simple`, `websearch_to_tsquery`, and normalized `ts_rank_cd`. Search syntax supports quoted phrases, OR, and exclusion. It is not fuzzy or language-stemmed search. Empty/pure-negative lexical queries do not match everything. No rewriting or expansion occurs.

Semantic candidates use cosine distance, with `maximum distance = 1 - minimum cosine similarity`. HNSW construction uses pgvector defaults; query defaults are `ef_search=100`, `iterative_scan=strict_order`, `max_scan_tuples=20000`.

Defaults: 50 candidates per channel (maximum 200), top-K 10 (maximum 50), lexical threshold 0.05, cosine similarity threshold 0.50, equal RRF weights and denominator `60 + rank`. Metadata boosts apply only after relevance gates: active Memory 8%, explicit user authority 8%, importance up to 6%, recency up to 2%, combined maximum 25%. Memory recency uses active MemoryVersion creation; Message recency uses Message creation. Index update time never affects recency.

Results contain canonical identities/versions, typed metadata, content/snippets and channel/fusion scores; they contain no vectors or public SearchDocument identity. Scores are ranking diagnostics, not probabilities. Final canonical ownership/version/lifecycle/role is revalidated before return. Retrieved text remains untrusted data.

Provider unavailability or incompatible/missing vectors yields `LEXICAL_ONLY` with a safe reason. Genuine lexical/database failure yields a sanitized error. Logs exclude queries, source content, excerpts, vectors and provider payloads.

## Validation

```text
pnpm db:up
pnpm db:test:setup
pnpm search:validate-migrations
pnpm test
pnpm test:integration
pnpm search:evaluate
pnpm prisma:validate
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
```

The migration harness creates named synthetic fresh/Phase-3-upgrade databases, checks repeat deployment, drift, vector type and SQL-only constraints/indexes, and retains those databases for inspection. It never resets existing databases.

Normal tests and evaluation use fake providers with no OpenAI credits. The synthetic fixture gate is recall@5 >= 0.90, MRR@10 >= 0.85 and zero ownership/version/lifecycle/role leaks. These results validate mechanics on fixed synthetic fixtures, not real-world OpenAI retrieval accuracy. Approximate search can underfill under restrictive filters; bounded retrieval intentionally allows fewer than K results.

A real embedding smoke is a separate, explicit operator action with a cumulative six-request/1536-input-token budget. It must run only after automated gates pass and must use synthetic data in an isolated test database. Never run live smoke as part of CI, migration, or backfill.

## Recorded validation (2026-09-25)

130 automated tests pass (41 backend unit, 31 frontend, 58 database integration). The fixed synthetic evaluation achieved recall@5 = 1.00 and MRR@10 = 1.00 with zero leaks; the harness verifies actual HNSW execution against exact semantic retrieval.

The separately approved real smoke passed with six HTTP requests and 61 conservatively counted input tokens. This approval's request budget is exhausted. Its cumulative record is ignored under `output/playwright/phase4-embedding-smoke-budget.json`; rerunning requires new authorization. The manual entry point is `apps/api/test/manual/embedding-smoke.ts`, compiled with the API test configuration and invoked only with `--live`. Normal CI never invokes it.
