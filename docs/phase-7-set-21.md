# Phase 7 / Set 21 — Journal capture

Authority: DEC-576–635 and `specs/decisions/phase-7-set-21-implementation-amendment.md`.

Journal is available at `/journal`. Save is explicit. Unsaved drafts remain in component memory; there is no autosave, localStorage, IndexedDB or server draft storage. Each semantic save creates an immutable snapshot. Reordering unchanged tag spellings is a no-op. Historical bodies load on demand and cannot be edited, deleted individually or reverted through a special action.

The server defaults an omitted creation date to the owner's current calendar date in their profile IANA timezone. Body Markdown is retained exactly and rendered through the existing sanitized pipeline. Tags use first trimmed display spelling and comparison keys produced by NFKC, trim, whitespace collapse, and JavaScript lowercase (not full Unicode case folding). Date filters are inclusive; multiple tag filters require all keys.

## API

All routes are under `/api/v1/journal-entries`, require authenticated ownership, and return uncached personal data. Mutations require Origin and session-bound CSRF validation.

- GET/POST collection: owned filtered cursor list / idempotent creation.
- GET/PATCH/DELETE `/:id`: current detail / explicit save / permanent deletion. PATCH and DELETE require the entry's X-Resource-Version.
- GET `/:id/versions`: summary-sized history ordered by descending ordinal.
- GET `/:id/versions/:versionId`: exact historical snapshot.
- GET `/:id/memory-processing`: currently applicable extraction status.
- POST `/:id/versions/:versionId/memory-processing/retry`: current saved version only, empty body, Idempotency-Key and processing X-Resource-Version. It grants one additional lifetime attempt under existing cooldown rules.

Collection filters: dateFrom, dateTo, repeated tag, limit and cursor. Defaults are DEFAULT_PAGE_SIZE=20 and MAX_PAGE_SIZE=100. Cursors are signed and bound to owner/collection/normalized filters. They paginate live canonical state, not a frozen snapshot.

## Persistence and processing

Two additive migrations introduce USER_JOURNAL provenance and JournalEntry/JournalEntryVersion with paired tag arrays, typed owner foreign keys, immutable history and deferred current-version integrity. There is no generic Tag domain or Journal lifecycle state.

Journal resource version protects edits/deletion. Private materialRevision identifies extraction-relevant entryDate/title/body. Tags-only versions preserve it and the processing lineage. Jobs/provenance retain the exact earlier immutable version actually supplied as evidence; they are never relabeled as a newer tags-only snapshot.

Canonical save, stale-support cleanup and durable extraction scheduling commit together under the existing per-user lock. Material edits synchronously remove old Journal support and apply existing unsupported-Memory privacy cleanup. Obsolete Jobs become FAILED/MEMORY_SOURCE_STALE without consuming an extra attempt; leases are cleared and late responses cannot commit. Heartbeat loss aborts an in-flight transport where possible. Permanent deletion removes Journal Jobs, provenance, versions, entry and related receipt payloads.

Message extraction retains executable v1 prompts. Journal uses memory-extraction-v2 and memory-reconciliation-v2, the same structured output schemas/model settings/worker/reconciliation outcomes, and exact body plus title/date/locale context. Tags are omitted. Body evidence offsets are zero-based, end-exclusive Unicode code points. entryDate grounds relative calendar expressions; an undated fact gets no fabricated validity date. Provider calls stay outside transactions. Processing failure never undoes a successful Journal save.

Direct Journal indexing, Search, RAG, Assistant Sources, Today and Timeline were outside Set 21; they are now covered by [Set 22](phase-7-set-22.md). Journal-derived Memories use the existing Memory pipeline and privacy rules.

## Verification

`pnpm set21:validate-migrations` creates fresh uniquely named synthetic databases and a populated Set 20 upgrade database, verifies preservation, repeat deploy, drift and SQL-only catalog invariants, and retains them for inspection. It does not reset existing databases.

`pnpm test`, `pnpm test:integration`, `pnpm search:evaluate`, lint, format check, typecheck, build and Prisma checks cover the approved gate. Automated tests use fake providers. The isolated `apps/api/test/manual/journal-browser.ts` fixture uses ports 3011/3010 and an ignored browser auth file; writing `output/playwright/set21-browser-stop` requests fixture cleanup. No live-provider mode exists.

Set 21 introduced no new dependency; Set 22 is governed separately. See CODEX_PROGRESS.md for actual validation results and remaining work.
