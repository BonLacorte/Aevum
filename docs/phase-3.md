# Phase 3 — Memory foundation

Authority: `specs/decisions/phase-3-implementation-amendment.md` and the Phase 3 domain/prompt specifications. No new dependencies. No embeddings, SearchDocument, RAG or later-phase features.

## Local operation

Run `pnpm db:up`, `pnpm prisma:migrate:deploy`, then `pnpm dev`. Chat is at localhost:3000; Memories is at `/memories`; the API remains localhost:3001. Keep root POSTGRES_PORT and both API database URLs aligned if another local application occupies 5432. Current local validation uses 5433; repository defaults remain configurable.

Every new USER Message atomically enqueues one logical extraction Job. Assistant generation never waits for the worker. Pre-Phase-3 Messages are not backfilled. `AEVUM_MEMORY_WORKER_ENABLED=false` suspends polling without removing pending work. Missing OPENAI_API_KEY permits startup and manual Memory management; extraction fails safely and can be explicitly retried after configuration is fixed.

All Memory settings are documented in `apps/api/.env.example`. The model is independently configurable; when unset it initially follows Chat configuration. The provider ceiling is 32768 output tokens, including reasoning, while the structured payload remains bounded. Both provider operations use store:false, no tools/provider state, and no SDK retries.

## Worker and privacy

Claims and timing use PostgreSQL, SKIP LOCKED, one processing Job per User, and lease-token fencing. Provider calls occur outside transactions. Lease recovery and three total default automatic attempts prevent abandoned processing. Explicit Retry grants exactly one further attempt on the same lifetime lineage; its cooldown is 60 seconds. No generic worker deployment or Job administration endpoint exists.

MemoryRevision is separate from profile concurrency and invalidates prepared reconciliation plans. Final commit rechecks ownership, source, current state and unexpired lease; all candidate writes and completion commit together. Prompt versions are memory-extraction-v1 and memory-reconciliation-v1.

Source deletion removes unsupported historical versions without renumbering. Loss of active-version support deletes the entire Memory, including otherwise supported history. User corrections are independent provenance. Supersession preserves immutable old versions; deleting a successor clears links without restoring predecessors. Idempotency receipts are retired and scrubbed on deletion.

Only operational codes/counts/timing and identifiers may be logged or stored on Jobs. Candidates and provider payloads exist only in memory. Exact excerpts and optional Unicode code-point offsets are validated against target USER Messages. Dates are nullable PostgreSQL DATE values with inclusive end dates. Ambiguous/unrepresentable temporal precision is retained in content, not fabricated dates.

Lexical matching is bounded and can miss semantic duplicates outside its candidate set. Provider interpretation is not a factual truth guarantee. Confidence measures source faithfulness. Deterministic checks protect ownership, dates, source shapes, version/lifecycle rules and credential patterns; prompts additionally enforce semantic support and secret exclusion.

## API

All routes are `/api/v1`, session-owned, and documented in development OpenAPI. Mutations require approved Origin and CSRF. Missing/invalid resource versions return 422; stale versions return 409 after ownership checks. Add/correction/retry require Idempotency-Key; retained deleted-resource keys return 404.

- GET/POST `/memories`; list defaults active, updatedAt/id descending, 20/max100 cursor pagination.
- GET/PATCH/DELETE `/memories/:id`; metadata PATCH accepts archived and userImportance only.
- POST `/memories/:id/corrections`; semantic corrections create immutable versions.
- GET `/memories/:id/versions` and `/memories/:id/versions/:versionId/provenance`.
- GET `/messages/:id/memory-processing`; nullable for pre-Phase-3 Messages.
- POST `/messages/:id/memory-processing/retry`; empty object, failed Job version, and idempotency key.

Only PENDING/PROCESSING/COMPLETED/FAILED are public processing states. The UI polls pending work with a bounded lifetime and exposes manual refresh/retry. There is no version-delete endpoint.

## Verification

Run format:check, lint, typecheck, test, test:integration, build, prisma:validate, db:config and prisma:migrate:status sequentially; multiple root commands generate the same Prisma artifacts. Tests use fake providers and do not spend credits. `node scripts/validate-memory-upgrade.mjs` from apps/api creates a uniquely named disposable database, applies Phase 1/2 SQL, seeds non-sensitive history, upgrades and checks data/custom integrity objects plus Prisma drift. It does not reset existing databases.

Manual Memory smoke tooling is separate from automated test discovery and requires explicit `--live`. Authorized live limits are six extraction Jobs and twelve Memory-provider requests. Never expose the key. Browser-mode fixtures use fake providers and an ignored temporary authentication-state file; cleanup removes the fixture data and file.

Compile with `pnpm --filter @aevum/api exec tsc -p tsconfig.test.json`, then run `node .test-dist/test/manual/memory-smoke.js --live` from `apps/api` only when a paid smoke is explicitly authorized. Cumulative reservations are stored in ignored `output/playwright/phase3-smoke-budget.json`; never reset this file to bypass authorization. `--skip-verified-zero` skips only a zero-candidate scenario already verified in the same authorized smoke. The completed Phase 3 validation used six Jobs/nine requests, so another live run requires new authorization.

For offline browser checks, use `--browser` in an interactive terminal plus `pnpm dev:web`, load the ignored `phase3-auth.json` into an isolated browser, and send `stop` to the harness terminal when finished. If that process was interrupted, stop it first and use `--cleanup-browser`; cleanup verifies the saved session belongs to the disposable Phase 3 fixture. No production authentication bypass is introduced. The earlier Phase 2 smoke harness disables Memory polling so Chat smoke cannot accidentally make Memory-provider calls.
