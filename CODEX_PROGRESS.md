# Aevum — Codex Progress

## Current State — Phase 4 complete, 2026-09-25

Phase 4 Retrieval Foundation is implemented and validated under DEC-314–371 and `specs/decisions/phase-4-implementation-amendment.md`. All **130 automated tests** pass (41 API unit/security, 31 frontend, 58 PostgreSQL integration), as do lint, formatting, typecheck, builds, migration/drift checks, synthetic evaluation and the authorized bounded real embedding smoke. Phase 4 changes are uncommitted. Stop before Chat RAG, retrieval injection, Assistant Sources and global Search UI; those require a new explicit gate.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma`: one new SearchDocument model, explicit owned Memory/MemoryVersion/Message relationships, per-source uniqueness, exact content hash, `search-document-v1`, numeric revision, fixed `vector(1536)` and complete embedding identity. PostgreSQL checks prevent invalid source/vector shapes; restrictive FKs preserve privacy orchestration. Lexical GIN expression uses `simple`; cosine HNSW uses normal construction defaults.
- `apps/api/src/search/`: exact Memory text and safe AST Markdown projection, Aevum-owned EmbeddingProvider/OpenAI adapter, two-stage durable indexing, narrow in-process worker, owner/session-scoped internal retrieval, backfill/rebuild tooling. Provider calls occur outside transactions; final writes revalidate source/version/revision/hash/configuration and current lease. Scheduling and leases use PostgreSQL time, avoiding application/database clock skew.
- Job enum and typed fields now support REINDEX_SEARCH_DOCUMENT and GENERATE_EMBEDDING. Pending reindex work coalesces; processing allows one pending follow-up. Embedding work binds revision/configuration. Worker supports SKIP LOCKED, heartbeat, lease recovery with terminal timestamps, bounded retry and graceful shutdown. Existing extraction worker/status/retry APIs explicitly filter EXTRACT_MEMORIES.
- Memory version creation, USER Message persistence and final ASSISTANT persistence atomically schedule indexing. Memory/Message deletion removes derived vectors/documents/Jobs. Deleting unsupported historical MemoryVersions also removes any stale projection referencing them and schedules the surviving current representation. Archive/supersession/importance/provenance use live canonical metadata and do not force embedding calls.
- Internal RetrievalService enforces normal PERSONAL_CONTEXT as ACTIVE Memory plus lexical USER Messages. Generic filters cannot widen authority; explicit historical entry point allows SUPERSEDED, never ARCHIVED Memory. USER_SEARCH permits explicit lifecycle filters and both Message roles. Conversation archive does not suppress Messages. Final canonical hydration revalidates owner/version/lifecycle/role in bounded batch reads.
- Separate FTS and semantic candidates feed weighted RRF (60 + rank, equal weights); defaults 50 candidates/channel, top-K 10, lexical threshold 0.05, minimum cosine similarity 0.50. Metadata boosts follow relevance qualification; canonical active-version/Message creation timestamps supply weak recency. HNSW search defaults: ef_search 100, strict iterative scan, max_scan_tuples 20000. Query text/vectors are ephemeral and excluded from logs.
- Embeddings default **disabled**, including document and query calls. Disabled/missing/invalid configuration still supports lexical indexing/retrieval and creates no new embedding Jobs. Existing pending embedding Jobs spend no attempts while disabled. Enablement requires explicit operator backfill/rebuild for old data. Fixed configuration: text-embedding-3-large, 1536 dimensions, memory-embedding-v1; incompatible spaces are excluded. 8000-token whole-document cap, 30-second document timeout, 5-second query timeout, no SDK retries.
- Root scripts: `search:backfill`, `search:rebuild`, `search:evaluate`, `search:validate-migrations`. Maintenance defaults to dry-run, requires explicit owner/all-users, supports bounded batches/cursor and explicit retry/regeneration, and never directly calls the provider or starts workers. Migration/startup never backfills canonical data.
- `apps/api/test/`: deterministic fake 1536-vector provider, unit/integration fixtures, PostgreSQL evaluation harness and separately invoked live smoke with durable cumulative request/token accounting. `docs/phase-4.md`, README, environment example and approved specifications document behavior. Temporary browser artifacts are excluded from lint/format, matching their existing Git exclusion.
- Only approved direct dependencies were added: unified 11.0.5, remark-parse 11.0.0 and remark-gfm 4.0.1 (already transitive in the lockfile). No infrastructure dependencies, public retrieval endpoints, frontend features or later-phase models were added.

### Migrations and databases

Created and applied `20260925000000_search_job_types` and `20260925000100_search_foundation` to development `aevum` and dedicated `aevum_phase3_validation_test`. All six migrations are current. No historical migration was modified; no migration/provider backfill occurred. Development Prisma drift is empty.

The migration harness passed fresh installation and populated Phase-3 upgrade, repeat deploy, migration status, Prisma drift and SQL-only catalog checks (source/vector/Job constraints, GIN/HNSW and vector(1536)). Successful inspectable synthetic databases: `aevum_search_fresh_1790337469142_test` and `aevum_search_upgrade_1790337469142_test`. Earlier attempt databases with the same search-validation prefix remain disposable synthetic artifacts; the initial upgrade fixture enum-cast error was fixed before the successful run. Existing databases were not reset. PostgreSQL remains on port 5433 with its original volume.

### Validation actually completed

| Check                                                                     | Result                                                                                                                                                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm prisma:validate`, generate, deploy/status, development migrate diff | Pass; no drift, six migrations current                                                                                                                                                                         |
| `pnpm search:validate-migrations`                                         | Fresh + populated Phase-3 upgrade, repeat deployment, catalog checks and drift pass                                                                                                                            |
| `pnpm test`                                                               | 41 backend + 31 frontend pass; fake transports only                                                                                                                                                            |
| `pnpm test:integration`                                                   | 58 PostgreSQL tests pass, including Phase 1–3 regressions                                                                                                                                                      |
| `pnpm search:evaluate`                                                    | 20 positive queries + 3 required negative queries; recall@5 1.00, MRR@10 1.00, lexical recall@5 1.00, approximate/exact agreement 1.00, zero leaks                                                             |
| HNSW evaluation                                                           | EXPLAIN assertion confirms HNSW execution; compared against index-disabled exact semantic baseline                                                                                                             |
| `pnpm typecheck`, lint, format:check                                      | Pass                                                                                                                                                                                                           |
| `pnpm build`                                                              | Shared, NestJS and Next.js production builds pass; API rebuilt after final recovery bookkeeping fix                                                                                                            |
| `pnpm db:config`, db:up/test setup                                        | Pass; existing PostgreSQL volume preserved                                                                                                                                                                     |
| Operator entry points                                                     | Backfill and rebuild CLI dry-runs pass; synthetic integration covers apply/repeat/rebuild/regeneration, disabled-to-enabled scheduling and durable provider boundary                                           |
| Bounded real OpenAI embedding smoke                                       | Pass: **6 HTTP requests**, **61 conservatively counted input tokens** (upper bound, not billing usage), synthetic data only, no retries; 3 Memories, correction, relevant/irrelevant queries and rebuild reuse |
| `git diff --check`                                                        | Pass                                                                                                                                                                                                           |

Coverage includes source/owner/role constraints, Message-only lexical indexing, extraction-status isolation, stale-version rejection, lifecycle/historical authority, relevance before authority/importance boosts, final hydration after lifecycle races, mixed vector spaces, provider failure/no-compatible-vector degradation, true database failures, correction/deletion during embedding, vector reuse, source-to-Memory privacy, pending coalescing, expired/lost leases, shutdown during claim, oversized input, rollback and rebuild idempotency.

The live smoke budget is **exhausted by request count**. Its ignored cumulative record is `output/playwright/phase4-embedding-smoke-budget.json`; do not run additional real embedding requests without new authorization. The saved key was never displayed or modified, and normal embedding configuration remains disabled. Live fixtures were removed. Two interrupted synthetic evaluation owners were verified against exact fixture text and removed through application deletion services; final read-only verification confirmed all eleven personal-data/derived tables in the validation database are empty.

Initial validation failures were resolved: Windows process permissions, simultaneous Prisma generation, stopped PostgreSQL, extraction-only test selectors, application/database scheduling-clock skew and an upgrade-fixture SQL cast. Final validation is passing; no unresolved material specification conflict remains.

### Known limits and next gate

Synthetic metrics validate the fixed fixture set, not real-world retrieval accuracy. PostgreSQL simple FTS lacks stemming/fuzzy matching; filtered approximate retrieval can return fewer than K hits. Indexing is asynchronous and failed work requires the documented bounded retry/operator action. Oversized content is never truncated for embedding. Search results are internal untrusted data and are not yet used by Chat. No current Phase 4 implementation follow-up is outstanding. Await a new explicit planning/approval gate before RAG/Sources/Search UI.

## Completed Phase 3 — 2026-09-25

Phase 3 Memory Foundation is implemented and validated under `specs/decisions/phase-3-implementation-amendment.md`. All 112 automated tests pass, as do production builds, migration checks, responsive browser verification and the bounded real-provider smoke. Phase 3 was subsequently committed in `f4c0802`; Phase 4 planning specifications were committed in `ecef2fb`. No dependencies were added, and no embeddings, SearchDocument, RAG, Assistant Sources or other later-phase functionality was introduced. Stop here; the next phase requires a new explicit gate.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma` and migration `20260924000000_memory_foundation`: exactly Memory, MemoryVersion, MemoryProvenance and Job; approved revision/receipt/source-role fields; owned composite FKs, partial/lexical indexes, checks, immutable versions, deferred active-version/provenance integrity and supersession-cycle protection.
- `apps/api/src/memory/`: typed REST/OpenAPI contracts, Memory management, source privacy transactions, structured extraction/reconciliation providers, executable versioned prompts and PostgreSQL in-process worker. Message + logical Job enqueue commits atomically; provider work never blocks Chat or holds database transactions.
- Jobs use PostgreSQL time, SKIP LOCKED, one processing Job per user, leases/heartbeats, token fencing, recovery, bounded retries and shutdown. Explicit Retry grants exactly one further lifetime attempt. A shutdown/claim race is covered: stopping waits for the claim and cannot start new provider work.
- Version/provenance mutations revalidate owner/source/state/revision before atomic commit. Corrections preserve user authority, importance and lifecycle. Source deletion removes unsupported historical versions without ordinal reuse; loss of active support deletes the entire Memory. Supersession never edits historical versions. Deleted-resource receipts are scrubbed/retired.
- Independent Memory model configuration defaults to the Chat model, medium reasoning and 32768 output-token headroom. Strict schemas cap candidates/content/excerpts; interpretation and lexical matching are bounded. Both Responses operations use store:false, no tools/state and no SDK retries. Candidates remain temporary; Jobs retain fixed counts/codes only. Prompts are `memory-extraction-v1` and `memory-reconciliation-v1`.
- `apps/api/src/core/` integrates scheduling, processing summaries and deletion orchestration. `packages/shared/src/memory.ts`, `/memories`, `memories.tsx`, `memory-processing.tsx` and Chat integration provide Add, correction/history/provenance, importance, archive/restore/delete, source navigation and bounded processing polling/retry.
- Approved amendments are reflected in SDD/domain/architecture documents. `docs/phase-3.md`, README and `.env.example` describe operations/settings. Deterministic fake providers, unit/integration/UI tests and separate manual smoke/upgrade tools were added. The Phase 2 manual harness explicitly disables Memory polling.

### Database and local environment

All four migrations are applied to development `aevum` and fresh `aevum_phase3_validation_test`; repeat deployment is a no-op and development Prisma drift is empty. Fresh migration validation passed. A separately created `aevum_upgrade_1790288593626_test` database passed Phase 2 fixture upgrade, preserved historical data/profile versions, created no backfill Jobs, and verified six custom triggers/six indexes plus no schema drift. This non-sensitive upgrade database is retained.

Prisma refused resetting the earlier scratch `aevum_test`; the reset was not retried or bypassed. That database remains unused with its earlier development migration state. The configured validation database is the fresh `aevum_phase3_validation_test`. Another project's PostgreSQL occupied port 5432, so Aevum's existing volume now uses **5433**; ignored root POSTGRES_PORT and both API database URLs were aligned. Other project containers, development data and credentials were preserved.

### Validation actually completed

| Check                                                         | Result                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                   | 37 backend unit/API/security and 31 frontend tests pass; fake providers only                                                                                                                                                                                      |
| `pnpm test:integration`                                       | 44 PostgreSQL tests pass, including all Phase 1/2 regression tests                                                                                                                                                                                                |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`            | Passed                                                                                                                                                                                                                                                            |
| `pnpm build`                                                  | Shared, API and Next.js production builds pass; final worker change additionally rebuilt API                                                                                                                                                                      |
| Prisma validate/generate/deploy/status/diff                   | Passed; development current, repeat deploy no-op, no difference                                                                                                                                                                                                   |
| `pnpm db:config`, Compose startup/health                      | Passed; Aevum PostgreSQL healthy on 5433                                                                                                                                                                                                                          |
| Fresh database and `node scripts/validate-memory-upgrade.mjs` | Passed; existing databases not reset                                                                                                                                                                                                                              |
| OpenAPI/ownership/CSRF/version/idempotency                    | Covered by passing automated tests                                                                                                                                                                                                                                |
| Browser via cached Playwright CLI                             | Add/correction/history/provenance, importance, archive/restore, confirmed delete, Chat + asynchronous extraction, extracted Memory appearance and source navigation pass; 1440px/390px layouts checked, no mobile horizontal overflow or post-auth console errors |
| Bounded live OpenAI smoke                                     | Passed across authorized runs: zero/one/multiple candidates, supporting provenance, management and source-deletion cascade; **6 Jobs / 9 Memory-provider requests total**                                                                                         |
| Browser asset credential scan                                 | Saved server key absent from all 16 compiled static files scanned                                                                                                                                                                                                 |
| `git diff --check`                                            | Passed                                                                                                                                                                                                                                                            |

Coverage includes all five reconciliation outcomes, user correction authority, immutable versions, all provenance origins/no Assistant sources, Unicode evidence offsets, secret exclusion, date-only/relative-date validation, bounded context, owner isolation, stale decisions, source deletion during processing, claim races, heartbeat renewal, lease recovery, exhaustion/manual retry, shutdown and keyless failure. No automated test spent OpenAI credits.

Initial live smoke attempts failed; sanitized diagnosis identified strict candidate-validation rejection. Prompt wording was clarified to prefer null optional offsets and leave undated facts' dates null; validation was not weakened. Subsequent live one/multiple/support cases passed. The zero-candidate case passed earlier. The cumulative authorization is exhausted by Job count; do not run another live smoke without new authorization. No key was printed, modified or committed.

Temporary browser/live fixtures and authentication state were removed. Three verified disposable integration fixtures left by an earlier interrupted cleanup were also removed from the dedicated validation database. Test API/browser/web processes were stopped; PostgreSQL remains running. Browser artifacts and the cumulative smoke budget are ignored under `output/playwright/` and `.playwright-cli/`.

Final read-only cleanup verification passed: all ten validation tables (Users, Sessions, Conversations, Messages, GenerationAttempts, receipts, Memories, versions, provenance and Jobs) are empty, and the temporary browser authentication file is absent. Automatic approval review briefly failed at the account usage limit; after the user continued, the stopped PostgreSQL service was restarted with its existing volume and the check completed. No additional provider calls or implementation changes were needed.

### Limits and stop boundary

Bounded lexical matching can miss semantic duplicates; model interpretation remains probabilistic. Invalid output fails safely and follows the approved retry policy. Unknown-model token counting uses a conservative UTF-8 byte bound. No historical Message backfill is performed. Date-only precision and source-deletion privacy behavior follow the approved amendment. No unresolved material product/architecture decision or required Phase 3 follow-up remains. Stop before embeddings/Search/RAG.

## Completed Phase 2 — 2026-09-24

Phase 2 — AI Conversation is complete and committed (`bf2a09b`); Phase 3 planning specifications were committed in `04f3336`. All 78 Phase 2 automated tests, production builds, database/migration checks, responsive browser verification and authorized real OpenAI smoke tests passed. Phase 1 remains complete, including the user's confirmed manual Google login/profile/logout verification.

The approved Phase 2 scope and refinements are recorded in `specs/decisions/phase-2-implementation-amendment.md`. No new infrastructure or later-phase feature was introduced. Operational configuration, endpoints and repeatable smoke tools are documented in `docs/phase-2.md` and README.

### Phase 2 implementation

- Server-owned AIProvider abstraction and official OpenAI Responses adapter: `store:false`, streaming, `gpt-5.6-terra`, medium reasoning, configurable 32768 input/output ceilings, no tools/provider conversation state/fallback, SDK retries disabled.
- Repository-owned `conversation-v1` instructions, approved profile whitelist and bounded current-thread context. Local supported tokenizer mappings use margin; unknown models use a conservative UTF-8 byte estimate. Mandatory context over budget returns 422 without losing USER content. Provider usage is factual metadata, not estimated cost.
- GenerationAttempt lifecycle, nullable unique Assistant association, persisted deadline, ownership FKs, lifecycle/usage CHECK constraints and partial uniqueness for one active generation per Conversation and one completed generation per surviving source USER.
- Short per-user PostgreSQL transactions serialize admission and final persistence across instances. Assistant/Attempt/sequence/activity commit atomically without changing Conversation metadata version. Conditional completion and retries handle late output, expiry and lost commit acknowledgements.
- Session/Origin/CSRF/owner-protected POST generation with required idempotency and owner-scoped GET generation-state. Seven Aevum NDJSON events include distinct confirmed-unsaved and unconfirmed-save outcomes. Same-key replay never calls the provider; explicit Retry uses a new Attempt for the same eligible USER.
- Browser/socket cancellation, first-text/overall deadlines, bounded transient pre-output retries, persisted per-user rate/concurrency limits and opportunistic expired-attempt recovery. No worker, queue or resumable stream.
- Archive/Message deletion cancels active generation; source deletion preserves separately saved Assistants with minimal metadata; Assistant deletion does not enable Regenerate; Conversation deletion removes Attempts/messages and scrubs receipts.
- Responsive Chat list/create/history/composer, transient streaming, Cancel/Retry, refresh/reconciliation, rename/archive/restore/delete and existing account/profile route. Safe Markdown supports code/tables, blocks raw HTML/unsafe links/remote image loads. Native deletion confirmation supports keyboard focus and dismissal.
- Metadata-only logging and optional server key: keyless startup/non-AI use works; generation returns sanitized 503. No API key is sent through generation responses.

### Phase 2 dependencies and migration

Only the approved direct dependencies were added and pinned after registry verification:

| Package         | Version | Problem solved                           |
| --------------- | ------- | ---------------------------------------- |
| openai          | 7.23.0  | Official Responses streaming SDK         |
| js-tiktoken     | 1.0.21  | Local token counting without runtime CDN |
| react-markdown  | 10.1.0  | React Markdown rendering                 |
| remark-gfm      | 4.0.1   | Tables and other approved GFM syntax     |
| rehype-sanitize | 6.0.0   | Sanitize rendered Markdown structure     |

Added/reviewed/deployed `20260923000000_generation_attempts` without rewriting either earlier migration. All three migrations are applied to development `aevum` and `aevum_test`; repeated deployment is a no-op and Prisma reports no drift. A uniquely named fresh database also passed all three migrations, then was removed. Raw PostgreSQL inspection confirmed both partial unique indexes, both GenerationAttempt CHECK constraints, four owner/Conversation FKs and pgvector 0.8.6. Development data/volume were retained.

### Phase 2 validation actually run

| Check                                        | Result                                                                                                                                                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`             | Passed; exact lockfile retained                                                                                                                                                                       |
| `pnpm lint`                                  | Passed                                                                                                                                                                                                |
| `pnpm format:check`                          | Passed                                                                                                                                                                                                |
| `pnpm typecheck`                             | Passed                                                                                                                                                                                                |
| `pnpm test`                                  | Passed: 29 backend unit/API/security + 25 frontend tests                                                                                                                                              |
| `pnpm test:integration`                      | Passed: 24 PostgreSQL tests                                                                                                                                                                           |
| `pnpm build`                                 | Passed: shared, API and Next.js production builds                                                                                                                                                     |
| Prisma validate/generate/deploy/status/drift | Passed; all three migrations current, no difference                                                                                                                                                   |
| Compose configuration/start/health           | Passed                                                                                                                                                                                                |
| Fresh migration/custom SQL inspection        | Passed using `scripts/check-phase2-database.mjs`                                                                                                                                                      |
| OpenAPI/NDJSON contracts                     | Passed in automated suite                                                                                                                                                                             |
| Playwright browser                           | Create/send, Markdown history, refresh/reload, rename, archive/restore; 1440px desktop and 390px mobile, no horizontal overflow; permanent deletion, safe initial focus and Escape dismissal verified |
| Explicit real OpenAI smoke                   | Passed twice, including final adapter/save logic; streaming, durable Assistant/usage/history, cancel/no partial, Retry without duplicate USER, keyless restart/503 and working non-AI routes          |
| `git diff --check`                           | Passed                                                                                                                                                                                                |

All 78 automated tests are deterministic and independent of real OpenAI credits. Coverage includes context privacy/budget, refusal/incomplete/EOF handling, retry ceilings, timeouts, actual HTTP disconnect, owner/CSRF isolation, two-instance admission races, minute/hour limits, deletion/late-output fences, completed-source duplicate prevention, confirmed vs ambiguous persistence, lost commit acknowledgement, session revocation at finalization, and startup recovery racing final persistence. No durable Assistant survives a losing terminal transition.

Live smoke used the explicitly authorized key from `apps/api/.env`, temporary dedicated-test fixtures and non-sensitive prompts. The final successful short response reported 262 input / 16 output / 278 total tokens with model `gpt-5.6-terra`. Two full smoke runs made six intended provider generations (including cancellation and Retry); cancellation usage is not claimed as fully accounted. Saved credentials were not changed or printed. Manual fixtures are cleaned by the harness.

Browser artifacts are ignored under `output/playwright/` and `.playwright-cli/`. Browser verification used an isolated fake-provider/test-session harness, with no production auth bypass or fake-provider endpoint. The real provider was verified separately through the actual HTTP generation/security/persistence path.

Final cleanup verification passed: the manual browser harness compiles, exits successfully on Enter and removes its temporary authentication state. All dedicated-test Users, Sessions, Conversations, Messages, Attempts and receipts were verified empty after cleanup. Test browser/API/web processes were stopped; the local PostgreSQL service remains healthy. The saved OpenAI key was absent from all 14 compiled browser asset files checked, and no credentials were printed or modified.

Environment interruptions were resolved without resetting volumes: the E: workspace was temporarily unavailable, automatic approval review briefly failed due to account usage limits, and PostgreSQL needed restarting after reconnection. The interrupted browser fixture was explicitly removed using its verified test-session owner. The final graceful-cleanup check passed in an interactive terminal; no additional paid OpenAI calls were needed during this completion step.

### Phase 2 limits and stop boundary

- As approved, deleting a Conversation removes its Attempt-based rate history; these limits are basic cost/abuse protection, not deletion-resistant billing quotas.
- Unknown-model token estimates are intentionally conservative and can omit more older context. No summarization is performed.
- Cancellation cannot undo a commit that already won, and network loss can temporarily leave save status unconfirmed. The UI reconciles against durable state; interrupted slots recover on expiry/relevant requests.
- No unresolved product/major architecture decision is identified. Production deployment/TLS/at-rest encryption remain outside this local implementation.
- Optional transitive `@scarf/scarf` installation telemetry remains disabled; no unapproved dependency/build script was enabled.
- Stop after the Phase 2 completion report. Do not begin Memory, embeddings, RAG, Journal, Goals, Projects or any later phase without a new explicit gate.

## Historical Phase 1 Report

Phase 1 — Identity & Core Persistence is complete. All 48 automated tests pass: 23 backend unit/API/security tests, 16 frontend component tests, and 9 PostgreSQL integration tests. Lint, formatting, typecheck, production builds, Prisma validation/generation, migration deployment/status/drift checks, and Compose health pass.

On 2026-09-22, the user confirmed successful manual Google sign-in: OAuth returned to Aevum correctly, the authenticated account/profile was accessible, profile edits saved and persisted after reload/refresh, and both sign-out and sign-out everywhere behaved correctly. Manual verification is complete.

Phase 0 and Phase 1 specifications were committed before implementation (40b8874 and b19fc6a). Phase 1 was committed as 9aa8d76. Phase 2 specifications were committed as b8db70f; implementation is now approved under specs/decisions/phase-2-implementation-amendment.md.

## Historical Phase 1 Completion / Phase 2 Handoff

Phase 1 — Identity & Core Persistence was completed under the approved 2026-09-21 implementation amendment. Phase 2 implementation was authorized on 2026-09-23. The sections below retain Phase 1 historical results; the Phase 2 state above supersedes their scope/architecture snapshot.

## Completed Milestones

- Phase 0: pnpm monorepo, Next.js/NestJS/shared package, PostgreSQL/pgvector Compose, extension-only migration, health/OpenAPI, lint/typecheck/build and 18 tests validated on 2026-09-20.
- Phase 1 complete: approved identity/session, CSRF, owner-scoped profile/Conversation/Message persistence, concurrency, idempotency, minimal account UI, and localhost browser transition; automated validation and user-confirmed manual verification passed.
- Applied DEC-102–178 and `specs/decisions/phase-1-implementation-amendment.md`; no new unapproved product or infrastructure decision.

## Recent Work — 2026-09-21 to 2026-09-22

### Manual verification and completion — 2026-09-22

- User confirmed Google OAuth returned to Aevum and the authenticated account/profile was accessible.
- User confirmed saving profile changes, reloading the profile, and persistence after refresh.
- User confirmed both current-session sign-out and sign-out everywhere behaved correctly.
- Marked Phase 1 complete. This completion update changes only CODEX_PROGRESS.md; no product, implementation, dependency or migration changes, and no Phase 2 work.
- Existing automated validation results are retained; tests were not rerun for this documentation-only update.

### Identity and transport

- NestJS owns Google OIDC code flow with S256 PKCE, state, nonce, explicit JWS verification, issuer/audience/expiry checks, and verified email.
- Temporary login state is an authenticated-encrypted HttpOnly cookie; no OAuth-flow database table. A new initiation replaces the pending flow.
- Stable Google subject resolves AuthIdentity. First login seeds profile; later login preserves edits and can refresh verified email. Disabled accounts cannot sign in or use sessions.
- Sessions use 32-byte opaque tokens with only SHA-256 hashes persisted. Supports sliding/absolute expiry, multiple sessions, successful-login rotation, current logout and logout-all.
- Mutations require exact allowed Origin plus session-bound HMAC CSRF header. No localStorage credentials or development authentication bypass.
- Explicit DTOs reject unknown fields, control profile/Message ownership fields, and return safe Problem Details with fresh request IDs. Public health stays independent of database availability.
- Development OpenAPI documents endpoints, security, version/idempotency headers, request/response DTOs and pagination.

### Persistence and UI

- Six Prisma models: User, AuthIdentity, Session, Conversation, Message, IdempotencyRecord.
- UUIDv7 IDs, UTC timestamptz(3), restrictive FKs, composite Message ownership integrity, owner/list indexes, positive counters/content checks, and scrubbed-retired-receipt checks.
- Profile and Conversation metadata updates enforce X-Resource-Version: invalid/missing 422, stale 409, ownership checked before Conversation conflicts.
- Conversation archive/restore is explicit. Archived Conversations remain readable and reject new Messages.
- Message sequence is authoritative ascending order; new activity updates lastActivityAt without changing Conversation metadata version/updatedAt. Conversation order defaults to lastActivityAt DESC, id DESC, active only.
- Atomic idempotent Conversation/Message creation, bounded transaction retries, and per-user PostgreSQL row locks. Deletes scrub receipts and preserve retired-key markers until expiry; no resurrection within retention.
- Minimal Next.js Google login/account/profile UI with browser timezone seeding/update, version-aware saves, logout/current-all and error/retry handling. No Conversation/Chat UI.
- Browser URLs standardized to localhost:3000 / localhost:3001. Local setup preserves provider credentials and generates AUTH_SECRET without printing it.
- Dedicated aevum_test database setup and guarded integration runner prevent use of the development database for fixtures.

### Material files

- `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/20260921120000_identity_core/migration.sql`.
- `apps/api/src/auth/`, `src/core/`, `src/http/`, `src/config/`, `src/database/unit-of-work.ts`, app wiring/configuration.
- `apps/api/test/`, `apps/api/scripts/`, API package dependencies and NodeNext module resolution for Node 24/package exports.
- `apps/web/src/components/account.tsx`, page/layout/styles, component tests and environment defaults.
- `scripts/setup-env.mjs`, root scripts, manifests/lockfile, environment examples, README, `docs/phase-1.md`, phase/domain specifications and approved amendment.

### Dependencies

Only the five approved direct runtime dependencies were added: openid-client 6.8.8 (OIDC/PKCE), jose 6.2.12 (encrypted flow cookie), cookie 2.0.1 (cookie parsing/serialization), class-validator 0.15.1 and class-transformer 0.5.1 (strict DTO validation). Versions are pinned and the frozen lockfile validates.

## Architecture Snapshot

- Next.js 16.3.5 / React 19.3.0 renders and consumes the NestJS API; no Next.js business routes.
- NestJS 12.0.3 owns REST/JSON under /api/v1, authentication, authorization, validation and persistence.
- Prisma 7.10.0 / PostgreSQL 17 / pgvector 0.8.6; lazy backend connections, explicit transactions, no external calls inside database transactions.
- Node 24.13.1, pnpm 10.30.0, TypeScript 5.9.3; Node test runner and Vitest.
- Defaults: Session idle 7 days/absolute 30 days, flow 10 minutes, idempotency 24 hours, pagination 20/max100; configurable.
- No Redis, BullMQ, WebSockets, generic Job worker, Memory, RAG, embeddings, LLM or other later-phase functionality.

## Database / Migration State

- Existing `20260920000000_enable_vector` preserved.
- Created/reviewed/deployed `20260921120000_identity_core`. Additive transactional migration with no Phase 0 domain data to backfill.
- Both migrations applied to development aevum and fresh aevum_test. Repeated development deployment was a no-op; status up to date.
- Prisma migrate diff from configured database to schema: no difference detected.
- Verified database UTC, pgvector 0.8.6, six domain tables and all four custom CHECK constraints.
- Integration fixtures cleaned up: test Users, Sessions, Conversations, Messages and receipts all zero after the suite.
- Development volume retained; never reset/deleted. Generated Prisma output and local secrets remain ignored.

## Validation Actually Run

| Command/check                                                            | Final result                                                                                                            |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| pnpm install --frozen-lockfile                                           | Passed                                                                                                                  |
| pnpm env:setup                                                           | Passed; existing secrets preserved                                                                                      |
| pnpm lint                                                                | Passed                                                                                                                  |
| pnpm format:check                                                        | Passed                                                                                                                  |
| pnpm typecheck                                                           | Passed                                                                                                                  |
| pnpm test                                                                | Passed: 23 backend + 16 frontend                                                                                        |
| pnpm test:integration                                                    | Passed: all 9 PostgreSQL tests                                                                                          |
| pnpm build                                                               | Passed: shared, API, Next.js production                                                                                 |
| pnpm prisma:validate / prisma:generate                                   | Passed                                                                                                                  |
| pnpm db:config / db:up                                                   | Passed; Compose service healthy                                                                                         |
| Prisma migrate diff --from-empty --to-schema ... --script                | Created migration; SQL reviewed and integrity checks added                                                              |
| pnpm prisma:migrate:deploy / prisma:migrate:status                       | Applied; repeat no-op; up to date                                                                                       |
| pnpm db:test:setup                                                       | Created test database and applied both migrations                                                                       |
| Prisma migrate diff --from-config-datasource --to-schema ... --exit-code | Passed; no schema difference                                                                                            |
| Docker/psql inspection                                                   | UTC, vector 0.8.6, six tables, integrity checks, clean test fixtures                                                    |
| Playwright CLI browser smoke                                             | Account/sign-in screen, API reachable, Google authorization redirect, 390px mobile without overflow, desktop screenshot |
| git diff --check                                                         | Passed after whitespace cleanup                                                                                         |

Security coverage includes OIDC state/nonce/PKCE/signature/issuer/audience/expiry/unverified-email failures and provider outage, production settings, CSRF/token binding, stable identity/email changes, profile preservation, disabled users, hash-only sessions, rotation/expiry/revocation/multi-session logout, owner isolation, strict DTOs, stale versions, cursors, idempotent concurrent writes, archive/restore, sequence/activity semantics and deletion scrubbing.

Browser artifacts are ignored under `output/playwright/` and `.playwright-cli/`. Expected unauthenticated /users/me 401 appears in the browser console.

Local startup was subsequently verified with pnpm db:up, pnpm prisma:migrate:deploy and pnpm dev. PostgreSQL was healthy, migrations were up to date, and the API health endpoint returned 200. The user then completed the manual sign-in/profile/logout checks successfully.

## Resolved Environment Events

- E: drive was temporarily disconnected; user restored access and implementation files were intact.
- Docker Desktop repeatedly failed on inaccessible sailor-ingest.sock. Targeted stop/rename/delete attempts did not modify the socket or database volumes. User restored the engine; Docker 29.7.2 and Compose subsequently passed.
- Initial database-dependent commands failed solely because PostgreSQL was unreachable; all were rerun successfully after recovery.
- Initial frontend test typing and lint issues were corrected before final passing checks.

## Known Limits / Follow-up

- No remaining Phase 1 verification blocker: manual Google sign-in/profile persistence/logout is user-confirmed, and automated OIDC/database session flows pass.
- Consent screen currently displays the provider-configured app name “Notes”; branding is Google Cloud configuration, not an application code failure.
- Expired idempotency receipts are removed opportunistically on the user's next durable creation; no cleanup worker was introduced.
- Cursor pagination is over live activity and does not promise a frozen snapshot during concurrent new activity.
- Optional @scarf/scarf installation telemetry remains blocked; deprecated transitive whatwg-encoding warning remains nonblocking.
- Production hosting/TLS termination/storage encryption are outside this implementation; HTTPS cookie and configuration rules are implemented.
- No unresolved material Phase 1 specification conflict identified.
