# Phase 7 / Set 22 — Journal retrieval

Authority: DEC-636–695 and `specs/decisions/phase-7-set-22-implementation-amendment.md`. See `CODEX_PROGRESS.md` for validation results.

Saved Journal entries participate directly in unified Search and Chat personal context. One SearchDocument per entry retains the exact immutable source version and materialRevision. Tags-only saves preserve document/evidence identity; current tags are read from canonical state. Title/body/date edits schedule reindex atomically. Date-only edits can reuse compatible vectors because date and tags are excluded from projection. Existing embedding configuration/1536-dimensional space and disabled-by-default behavior remain unchanged.

The projection is optional literal title, a newline when title exists, then the existing visible Markdown projection. `journal-search-document-v1` and exact UTF-8 SHA-256 identify it. Oversized projections persist a content/config-bound `INPUT_TOO_LARGE` marker before embedding scheduling. This is successful lexical-only coverage. Eligibility changes reevaluate the marker; retry/regenerate operator flags cannot override a matching marker. Journal recency uses entryDate only, after relevance qualification.

## Operations

Existing entries are not automatically backfilled. From the repository root:

```powershell
pnpm search:backfill --all-users --source journal
pnpm search:backfill --all-users --source journal --apply
pnpm search:rebuild --all-users --source journal
```

The first and third commands are dry runs. Use `--user <uuid>` instead of `--all-users` for one owner. Existing batch/cursor, `--retry-failed`, and rebuild-only `--regenerate-embeddings` behavior remains. The command schedules durable work; it never directly invokes a provider. Applying jobs in an environment with embeddings enabled may let its separately running worker call the configured provider, so provider-free validation uses only the isolated fake-provider fixture. Set 22 authorizes no real calls.

## Contracts and privacy

`GET /api/v1/search` accepts `JOURNAL` in sourceTypes. Results contain canonical ID, nullable title, safe query-centered snippet, entryDate, current tags and canonical link. No global Journal tag/date filters, history results, query persistence or exhaustive totals. Search configuration v2 invalidates older continuations.

Chat uses `conversation-v4` / `personal-context-v3`, retaining earlier executable versions. Full or partial Journal snapshots are exact, bounded, independently relevant untrusted data. Sources disclose partial excerpts, link to current/exact versions and mark changes by materialRevision only. Pre-provider revalidation/reprepare and final original-manifest fences protect edits/deletions; best-effort cancellation is an optimization. Completed historical evidence survives material edits. Permanent deletion removes direct evidence, search Jobs/document/vector/skip marker, extraction/provenance and unsupported Memories before restrictive entry/history deletion. Completed Assistant prose survives.

`GET /api/v1/today` adds at most three `recentJournal` entries with 300-code-point visible previews. “Write in Journal” opens `/journal?new=1`; only Save creates an entry. Timeline v2 distinguishes real timestamped Goal/Project events from DATE Journal events with null occurredAt. It orders owner-local date, timestamp precision before date precision, then time/tie-break identity. Journal updatedAt is only a tie-breaker. Cursors bind owner, timezone, page size and full position; timezone changes and v1 cursors require refresh.

## Validation

`pnpm set22:validate-migrations` checks fresh install and populated Set 21 upgrade, repeat deployment, drift, preservation, SQL-only constraints/triggers/indexes and absence of automatic backfill. It retains uniquely named synthetic databases and never resets existing data. Standard unit/frontend, PostgreSQL integration, retrieval evaluation, lint, format, typecheck/build and Prisma checks also apply.

`apps/api/test/manual/set22-browser.ts` starts an isolated synthetic API on 3011 with fake Chat/Memory/embedding providers. Use web port 3010 with `NEXT_PUBLIC_API_BASE_URL=http://localhost:3011/api/v1`. The ignored `output/playwright/set22-browser-auth.json` authenticates the synthetic owner. Writing `output/playwright/set22-browser-stop` requests cleanup. No live-provider mode exists. No dependency, chunking, AI Journal mutation or Set 23 functionality was added.
