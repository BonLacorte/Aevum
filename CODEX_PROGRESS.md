# Aevum — Codex Progress

## Current state — Phase 7 / Set 21 complete, 2026-09-28

Implemented DEC-576–635 and the user-approved clarifications recorded before implementation in `specs/decisions/phase-7-set-21-implementation-amendment.md`. Verified specification commit `d673d80`, following committed Set 20 implementation `712343c`. Baseline was clean with nine migrations and 191 tests. Set 21 changes remain uncommitted. Stop here; Set 22 and later work are not authorized.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma` and two additive migrations, `20260929000000_journal_origin` then `20260929000100_journal_capture`: JournalEntry and immutable JournalEntryVersion, date-only entry date, paired tag arrays, same-owner typed references, deferred current/latest-version integrity, immutable history, typed Journal extraction Jobs/provenance and idempotency receipt cleanup. The provenance enum commits separately before use. Historical migrations are unchanged.
- `apps/api/src/journal/`: strict owned REST/OpenAPI CRUD, explicit saves, timezone-derived default dates, inclusive date and AND-tag filtering, bounded cursor lists, lazy version summaries/details, processing status and explicit Retry. Creation/retry use existing idempotency; edits/deletion use resource versions. No-op saves preserve versions; tags-only saves create history without changing extraction materialRevision or relabeling existing provenance.
- `memory/{worker,persistence,prompts,provider}.ts`: atomic Journal save/Job scheduling; material edit synchronously removes stale support and applies existing last-source cleanup; obsolete pending/processing Jobs become terminal MEMORY_SOURCE_STALE without spending attempts. Exact source version/material-revision and lease fences reject late extraction/reconciliation writes. Permanent deletion removes entry/history/provenance/Jobs and scrubs receipts. Mixed Message/Journal support and user correction authority remain intact.
- Journal uses executable `memory-extraction-v2` and `memory-reconciliation-v2`, retaining Message v1 and the existing schemas/model/configuration. Exact body, title, entryDate and bounded interpretation context are provided; tags are excluded. Evidence offsets use Unicode code points; relative dates are grounded in entryDate. Provider work remains outside transactions and cannot roll back a successful entry save.
- `packages/shared/src/journal.ts`, `/journal`, `components/journal.tsx`, navigation, Memory provenance/processing components and CSS: responsive list/filter/create/edit/detail/history/delete UI, explicit save, component-only drafts, discard protection, stale-edit preservation, safe Markdown, separate processing/Retry and exact historical Journal provenance navigation. The general extraction label now says “Extracted from your writing” so Journal sources are not mislabeled as Messages.
- API unit, integration and frontend tests; fake-provider browser fixture; fresh/upgrade migration harness; `docs/phase-7-set-21.md`, README and Journal/provenance/processing spec authority notes. Root SDD superseded standalone Tag/archive wording is reconciled. Planning prompt and Journal UI specification changes are formatting only. No dependencies or lockfile changes.

### Validation actually completed

| Check                                                            | Result                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                      | 56 API unit + 55 frontend tests passed; frontend suite passed again after the final source-label correction                                                                                                                                                                                                                                        |
| `pnpm test:integration`                                          | All 99 PostgreSQL integration tests passed, including Phase 1–6 regressions; final complete run passed after explicit OpenAPI property-type fix                                                                                                                                                                                                    |
| `pnpm search:evaluate`                                           | 20 positive / 3 negative queries; recall@5, MRR@10, lexical recall and approximate/exact recall all 1.0; zero leaks                                                                                                                                                                                                                                |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` | Passed; production routes include `/journal`                                                                                                                                                                                                                                                                                                       |
| Prisma validate/generate/deploy/status and development drift     | Passed; 11 migrations, no drift                                                                                                                                                                                                                                                                                                                    |
| `pnpm set21:validate-migrations`                                 | Fresh install and populated Set 20 upgrade, repeated deploy, status, drift, original-column preservation (including Goal/Project SearchDocuments and Job), SQL-only constraints/triggers/indexes passed                                                                                                                                            |
| Cached Playwright CLI                                            | 1440px desktop / 390px mobile: explicit create/save, safe Markdown, tags-only history, immutable snapshot, failed processing/Retry to zero-candidate completion, deletion confirmation focus/Escape, deletion, dirty draft discard protection, exact Journal-version provenance link, no horizontal overflow; zero browser console errors/warnings |
| `git diff --check`                                               | Passed                                                                                                                                                                                                                                                                                                                                             |

210 automated tests pass, including 19 new tests (3 API unit, 6 frontend, 10 integration). New coverage protects Unicode/date/tag bounds and normalization, timezone defaults and stable replay, ownership/CSRF/strict fields, optimistic concurrency, no-op/tag-only/material versions, atomic scheduling rollback, rapid edits, exact provenance, stale provider fences during extraction/reconciliation, manual Retry, mixed/multiple support and correction authority, last-source cleanup, immutable SQL history and retired receipts. Deterministic fake providers were used throughout. The development browser caught missing explicit Swagger property types under tsx; those are fixed and validated.

### Database, cleanup, limitations and stop state

Development `aevum` and isolated `aevum_phase3_validation_test` have all 11 migrations. Successful final synthetic databases `aevum_set21_fresh_1790563415368_test` and `aevum_set21_upgrade_1790563415368_test` are retained for inspection, as are earlier uniquely named validation databases. Docker resumed after the user restored its engine; existing data/volumes were not reset.

Ignored screenshots: `output/playwright/set21-journal-desktop.png` and `set21-journal-mobile.png`. The browser fixture reported successful cleanup of its synthetic personal records and Session; its temporary auth/stop files were removed. Isolated browser, API 3011 and web 3010 previews are stopped. PostgreSQL remains running.

No real provider calls, dependencies installed, provider configuration changes, direct Journal SearchDocument/RAG/evidence/Sources integration, Today/Timeline integration or Set 22 work. Existing pg concurrent-client.query deprecation warnings remain non-failing test output. Best-effort cancellation uses lease heartbeat loss; final transaction fences are authoritative. No unresolved Set 21 specification ambiguity or required implementation follow-up remains. Next step is user review of the uncommitted changes.

## Historical completion — Phase 6 / Set 20, 2026-09-27

Implemented the approved Set 20 plan under DEC-516–575 and `specs/decisions/phase-6-set-20-implementation-amendment.md`. Verified specification commit `b41b3f3` atop Set 19 implementation `32c1ad4` before changing implementation code; recorded all clarifications first. Set 20 implementation is committed as `712343c`. The active Set 21 authorization above supersedes this historical stop boundary.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma` and the single additive migration `20260928000000_set20_knowledge_surfaces`: typed same-owner Goal/Project references for SearchDocument, Job and GenerationEvidence; exactly-one-source checks; positive evidence resource versions; canonical-source uniqueness; restrictive composite foreign keys; typed pending-reindex uniqueness; four Timeline indexes; existing cosine HNSW index extended to Memory/Goal/Project only. No historical migration changes, migration backfill, extra model or dependency.
- `apps/api/src/search/{config,text,scheduling,indexer,worker,maintenance,operator,retrieval}.ts`: atomic durable Goal/Project reindex scheduling, literal-title/visible-Markdown projection `goal-project-search-document-v1`, compatible 1536-dimensional embedding identity, metadata-only vector reuse, canonical hydration and stale-write/lease fences, typed recovery/coalescing and operator Goal/Project/all support. Embeddings remain disabled by default. Parent hierarchy and manual relations do not expand or boost retrieval.
- Historical Goal/Project PERSONAL_CONTEXT requires normalized lexical >=0.10 OR cosine >=0.65 (server-configurable); ordinary evidence keeps Phase 4 thresholds. Working lexical retrieval alone may admit historical evidence. Relevance-first fusion/packing is retained, with modest lifecycle influence; DEC-535 governs factual conflicts rather than unconditional ranking tiers.
- `generation/{personal-context,personal-context-legacy,evidence}.ts`, Core Sources contracts/service and shared Chat contracts: executable conversation-v3/personal-context-v2; previous versions retained; exact Goal/Project JSON snapshots and resource-version fences before provider dispatch/final persistence; reprepare-once, unchanged same-key replay, changed-since-response Sources and canonical navigation. Goal/Project source deletion removes evidence, index/vector and typed Jobs while retaining completed Assistant prose and existing receipt/hierarchy rules.
- `search/{contracts,controller,public-search}.ts`: owned `/api/v1/search`, explicit types/status filters, plaintext FTS, bounded fused candidate pagination and no exhaustive totals. Defaults remain 50 candidates/channel (max200), page20 (max100), encrypted cursor15min. Cursors bind owner/query digest/normalized filters/size/ranking config/mode/fixed-time anchor/offset/expiry, with no raw query/vector/score/diagnostics. No Search sessions/history/query persistence. Mode/config changes reject continuation; live canonical edits may affect later pages.
- `apps/api/src/surfaces/`: provider-free canonical `/today` and `/timeline`; deterministic Goal/Project ordering; profile-timezone calendar labels; current parent links; creation/latest-status entries only; owner-bound pagination, no synthetic prior transitions or deletion tombstones. OpenAPI/shared contracts cover the new surfaces.
- `apps/web/src/app/{search,today,timeline}`, corresponding components, global navigation, Sources and CSS: responsive explicit Search, filters/continuation/empty/error/degraded states and late-response guards; Today Quick Capture via existing CSRF/idempotent Conversation creation; truthful limited Timeline; stored Goal/Project Sources with changed indicators and safe Markdown.
- New Set 20 unit/integration/frontend tests, expanded synthetic retrieval dataset, migration harness and fake-provider browser fixture. `docs/phase-6-set-20.md`, README, environment example, SDD scope note, RAG architecture note and `specs/prompts/conversation-v3.md` document the approved behavior.

### Validation actually completed

| Check                                                                    | Result                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                              | 53 API unit + 49 frontend tests passed                                                                                                                                                                                                                                                                          |
| `pnpm test:integration`                                                  | All 89 PostgreSQL integration tests passed, including Phase 1–5 and Set 19 regressions                                                                                                                                                                                                                          |
| `pnpm search:evaluate`                                                   | 20 positive / 3 negative queries over Memory and current/historical Goal/Project fixtures; recall@5, MRR@10, lexical recall and approximate/exact recall all 1.0; zero leaks                                                                                                                                    |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`         | Passed; production routes include `/search`, `/today`, `/timeline`                                                                                                                                                                                                                                              |
| `pnpm prisma:validate`, generate/deploy/status, development Prisma drift | Passed; all nine migrations applied, no drift                                                                                                                                                                                                                                                                   |
| `pnpm set20:validate-migrations`                                         | Fresh install, populated Set 19 upgrade, repeat deploy, status, drift, original-column preservation (including Goals/Projects/relations/receipts), typed constraints and HNSW checks passed                                                                                                                     |
| Actual operator CLI dry runs                                             | `pnpm search:backfill --all-users --source goal` and `pnpm search:rebuild --all-users --source project` passed; applied=false, no work scheduled. Populated apply/rebuild/repeat behavior covered by synthetic integration tests                                                                                |
| `pnpm db:config`, `git diff --check`                                     | Passed                                                                                                                                                                                                                                                                                                          |
| Cached Playwright CLI                                                    | 1440px desktop / 390px mobile: Today/current-parent links, Search filters/pagination/canonical navigation, Project archive → Today exclusion/Timeline current status, immutable Sources/changed indicators, explicit Quick Capture, no horizontal overflow. Final browser page had zero console errors/warnings |

191 automated tests pass, including 19 new tests. New coverage exercises same-owner typed SQL integrity, historical admission, canonical staleness, metadata vector reuse, late embedding writes, pre-dispatch reprepare and final generation fences, reassignment/parent independence, deletion cleanup, encrypted cursor payload/expiry/tampering/config/mode/owner binding, Today timezone boundaries and truthful Timeline pagination. Earlier test-only token/assertion mismatches and the obsolete Set 19 no-indexing expectation were corrected. An unrestricted file-parallel run showed indexing timing failures under host load; test-file concurrency is now bounded to two, while explicit in-suite concurrency/race tests remain concurrent. The complete bounded suite passed twice, including final cursor tests.

### Database, cleanup, limitations and stop state

Development `aevum` and isolated `aevum_phase3_validation_test` have nine migrations. Fresh/upgrade validation databases `aevum_set20_fresh_1790489416680_test` and `aevum_set20_upgrade_1790489416680_test` are retained for inspection. Docker Desktop was reopened after an engine outage; existing volumes/databases were never reset.

Browser screenshots are ignored files `output/playwright/set20-today-desktop.png`, `set20-search-mobile.png`, `set20-timeline-mobile.png`, and `set20-sources-mobile.png`. The synthetic fixture cleaned its Goals, Projects, Memories, Conversations, evidence, Jobs, receipts, Session and User; temporary browser auth/stop files are absent. Browser and API/web previews are stopped. PostgreSQL remains running.

No real OpenAI/provider calls were made, no dependencies installed and no provider configuration changed. The original Phase 5 smoke ledger SHA256 remains `F185B7E3D19527759DB58F605F2932EB2F79A4210866AB0901E2EC6D61089F14`. Existing pg driver concurrent-client.query deprecation warnings remain non-failing test output. Search deliberately exposes bounded top matches and Timeline deliberately exposes only creation/latest lifecycle facts; neither claims exhaustive history. No unresolved Set 20 specification ambiguity, implementation deviation or required follow-up remains. Next step is user review. Stop before Set 21 or another planning set.

## Historical completion — Phase 6 / Set 19, 2026-09-26

Implemented the approved plan under DEC-456–515 and `specs/decisions/phase-6-set-19-implementation-amendment.md`. The amendment was recorded before implementation. Reconciled superseded optional Project→Goal and old canonical-field wording in AEVUM_SDD.md and AGENTS.md. Phase 5 baseline is committed as 7ea91d8; Set 19 specifications as 21bf182. Set 19 implementation is committed as 32c1ad4. Stop here: no Set 20 or other later-set work is authorized or started.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma` and additive migration `20260927000000_goals_projects/migration.sql`: canonical Goal/Project, exact approved statuses, Goal calendar targetDate, statusChangedAt/resource versions, mandatory non-null same-owner Goal parent, typed MemoryGoalRelation/MemoryProjectRelation, restrictive composite foreign keys, pair uniqueness, text/version CHECKs and owner/filter/sort indexes. Idempotency receipts add owned Goal/Project references. Historical migrations unchanged.
- `apps/api/src/goals-projects/{contracts,controller,service,module,openapi}.ts`: owned REST CRUD, strict DTOs, Unicode limits, real-date validation, filter-bound cursor pagination, derived counts, parent summary and manual relation APIs. Mutations reuse session revalidation, per-user PostgreSQL transaction locking, ordered Goal locks and current resource-version checks. CORS/OpenAPI now include PUT.
- Archived Projects accept only status-only restoration to ACTIVE/PAUSED/COMPLETED or permanent deletion. Restore increments version once and updates updatedAt/statusChangedAt. No hidden previous status. Goal deletion returns GOAL_HAS_PROJECTS for any referencing Project, regardless of status. Reassignment is direct and atomic; no status propagation or parent version changes.
- `core/idempotency.service.ts`: projects:create receipts preserve created Project plus original Goal, original fingerprint and original response across reassignment. Deleting either original reference retires/scrubs the receipt. Deleting an original Goal after reassignment leaves the surviving Project untouched.
- `memory/persistence.ts`: direct and source-driven Memory deletion remove both typed relation sets, including archived-Project links. Unsupported historical-version deletion retains links to a surviving corrected Memory. Relation PUT/DELETE require ownership/CSRF, neither mutation header, and never change Goal/Project versions or Memory content/authority/reconciliation revision.
- `packages/shared/src/goals-projects.ts`, web `/goals` and `/projects`, GoalPicker/RelatedMemories/GoalsProjects components, navigation and CSS: responsive CRUD, explicit lifecycle, calendar dates, required/preselected Goal, reassignment, safe Markdown, manual linking, deletion confirmations, errors/reload and late-response guards.
- Unit, frontend and PostgreSQL tests; `apps/api/scripts/validate-goals-migrations.mjs`, root `goals:validate-migrations`, `docs/phase-6-set-19.md`, README, domain/lifecycle specification clarification and this progress record. No package dependency or lockfile change.

### Validation actually completed

| Check                                                                             | Result                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test` / frontend suite                                                      | 49 API unit + 43 frontend tests passed; fake providers only                                                                                                                                                                                                               |
| `pnpm test:integration`                                                           | All 80 PostgreSQL tests passed, including the complete Phase 1–5 regression suite                                                                                                                                                                                         |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`                  | Passed; production routes include /goals and /projects                                                                                                                                                                                                                    |
| `pnpm prisma:validate`, generate/deploy/status, development and test Prisma drift | Passed; all eight migrations applied, no drift                                                                                                                                                                                                                            |
| `pnpm goals:validate-migrations`                                                  | Fresh install, populated Phase 5 upgrade, repeat deploy, status, drift, SQL constraints/indexes and original-column data comparison passed                                                                                                                                |
| `pnpm search:evaluate`                                                            | 20 positive / 3 negative queries; recall@5, MRR@10, lexical recall and approximate/exact recall all 1.0; zero leaks                                                                                                                                                       |
| `pnpm db:config`, `git diff --check`                                              | Passed                                                                                                                                                                                                                                                                    |
| Cached Playwright CLI                                                             | 1440px desktop and 390px mobile; creation, Markdown/date display, preselected required parent, linking/unlinking, archive/restore, blocked Goal deletion, reassignment, mobile edit/reload, deletion preservation, confirmation focus and no horizontal overflow verified |

New coverage comprises 3 unit, 7 frontend and 9 integration tests (172 total with existing suites). Tests include concurrent replay/create/reassign/delete, ownership-before-conflict, same-owner SQL integrity, independent relation sets, archived privacy cleanup, last-source deletion, supported-history retention, retired receipts after reassignment, deterministic ordering/cursor scopes and no Goal/Project indexing Jobs. A browser-discovered duplicate React sibling key was fixed; a delayed-pagination regression protects filter changes. Final browser navigation had zero console errors/warnings; the intentional blocked deletion produced its expected 409 earlier.

### Database, cleanup and stop state

Development `aevum` and isolated `aevum_phase3_validation_test` have all eight migrations. No existing database was reset. Successful synthetic migration databases `aevum_goals_fresh_1790428399160_test` and `aevum_goals_upgrade_1790428399160_test` are retained for inspection. The earlier harness-only column-array decoding failure was fixed and the complete fresh/upgrade run passed; its separately named synthetic databases were not reused or reset.

Browser artifacts are ignored files `output/playwright/phase6-goals-desktop.png`, `phase6-projects-mobile.png`, and `phase6-goals-mobile.png`. Synthetic browser data, relation rows, Session and temporary auth file were removed; cleanup queries confirmed zero Set 19 Goal/Project/relation fixtures. Temporary API/web/browser previews are stopped; PostgreSQL remains running.

No real OpenAI/provider calls were made, no dependencies installed and no provider configuration changed. The original Phase 5 smoke ledger hash remains `F185B7E3D19527759DB58F605F2932EB2F79A4210866AB0901E2EC6D61089F14`. Existing pg driver deprecation warnings about concurrent client.query remain non-failing regression-suite output. No unresolved Set 19 product/architecture ambiguity or required follow-up remains. Next step is user review; do not start the next planning set, Search/RAG indexing, Today/Timeline, Tasks, reminders, agents or automations.

## Historical completion — Phase 5, 2026-09-26

**Latest authorization and result:** The user accepted the transport diagnosis and separately approved `specs/decisions/phase-5-live-supplemental-authorization.md`: +1 Chat / +3 embedding / +4 combined requests, making lifetime caps 5 / 8 / 13. The complete fresh four-scenario live smoke **passed**, after same-process credential-free DNS/TLS/base-URL/proxy preflight. No application or system DNS, resolver, proxy, Node networking or base-URL settings changed. The original ENOTFOUND remains unconfirmed transient/environmental failure. Original ledger bytes/hash were preserved exactly; supplemental authorization is write-once and new accounting is append-only. Lifetime consumption is **5 Chat + 7 embedding = 12 dispatch attempts**. The Chat cap is exhausted. Stop after Phase 5; no further provider calls or later phase work are needed or authorized by this completion.

Phase 5 RAG, evidence persistence and Sources are implemented under DEC-372–455 and `specs/decisions/phase-5-implementation-amendment.md`. The amendment was recorded before implementation. All **153 automated tests** pass (46 API unit, 36 frontend, 71 PostgreSQL integration), as do lint, formatting, typecheck, production builds, migrations/drift, search evaluation, desktop/mobile browser verification and the authorized live smoke. The supplemental accounting/diagnostic changes were additionally checked with API unit/typecheck/lint and all five Sources UI tests. Changes are uncommitted; no later phase is authorized.

### Delivered architecture and material files

- `apps/api/prisma/schema.prisma` and the single additive migration `20260926000000_generation_evidence`: immutable GenerationEvidence with typed owned Attempt/Memory/MemoryVersion/USER Message relationships, canonical-source deduplication, contiguous application labels, database ordinal/label and count bounds, exact UTF-8 SHA-256 hashes, bounded diagnostics and byte limits. Nullable Attempt retrieval/context metadata preserves legacy history without backfill. Historical migrations were not changed.
- `apps/api/src/generation/personal-context.ts`, `evidence.ts`, `generation.service.ts`, `context.ts`: executable conversation-v2/personal-context-v1 while retaining conversation-v1; complete current USER query; canonical hydration; deterministic whole-item packing; current-thread exclusion; trusted instruction/state, profile, bounded history, escaped untrusted evidence, current USER ordering. Default 8 items / 6000 evidence tokens. Internal IDs and ranking diagnostics never enter evidence prompts.
- Preparation persists metadata/snapshots atomically before dispatch, has a separate 10-second allowance, and permits only one unsent reprepare, including staleness after the context event. Provider first-text/overall clocks start at first dispatch. Retries reuse frozen evidence; explicit Retry re-retrieves. Original-manifest fences reject missing rows and changed source ownership/version/lifecycle/role before dispatch and final save. Complete output rejected by the final fence remains visibly unsaved. Same-key replay and uncertain-commit reconciliation retain Phase 2 semantics.
- `apps/api/src/search/retrieval.ts`: oversized queries preserve Chat with UNAVAILABLE/NONE; bounded canonical existence distinguishes no eligible Memories from unexpected semantic coverage loss. Deliberately disabled embeddings remain successful lexical-only retrieval. No query rewriting or new retrieval domain was introduced.
- `apps/api/src/memory/persistence.ts` and `core/core.service.ts`: Memory/Message/Conversation, unsupported-version and last-source cleanup removes evidence before restrictive source deletion, with best-effort active cancellation and authoritative final fencing. Completed Assistant prose survives source deletion. Deleting the Assistant removes snapshots and clears Phase 5 context metadata while retaining Phase 2's no-Regenerate marker.
- `apps/api/src/core/contracts.ts`, `core.controller.ts`, shared Chat contracts: owned lazy Sources API with no-store, 401/404/422/503 behavior, exact persisted historical text/version, and current surviving source counts in history. Nonterminal context events carry only retrieval state and preparation-time count. Existing NestJS OpenAPI contracts are updated.
- `apps/web/src/components/sources.tsx`, Chat/Memory components, `lib/locate-source.ts`, Chat stream reader and CSS: lazy accessible Sources, safe Markdown, historical identity, degraded/unavailable indicators, close/reopen refetch, bounded source locating/focus and retained manual pagination. No evidence localStorage or Sources for transient/unsaved output.
- Fake-provider unit/API/database/UI regression coverage; `apps/api/scripts/validate-rag-migrations.mjs`; explicit `test/manual/rag-smoke.ts`; `docs/phase-5.md`, environment example, README and approved spec references. No new package dependencies, infrastructure or future-scope features.

### Migration and database state

All seven migrations are applied to development `aevum` and isolated `aevum_phase3_validation_test`. The new migration's metadata CHECK was tightened during development to reject SQL NULL loopholes. Only its then-empty unshipped schema was guardedly reapplied; existing Phase 1–4 records/migrations were preserved. Final Prisma drift is empty.

The migration harness passed fresh installation, populated Phase 4 upgrade (including legacy Attempt/SearchDocument fixtures), repeat deployment, status, drift and SQL-only constraint/trigger checks. Successful synthetic databases `aevum_rag_fresh_1790382024027_test` and `aevum_rag_upgrade_1790382024027_test` are retained for inspection. Existing databases were not reset.

### Validation actually completed

| Commands/checks                                                              | Actual result                                                                                                                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                                  | 46 API unit and 36 frontend tests passed; fake providers only                                                                                                                                           |
| `pnpm test:integration`                                                      | 71 PostgreSQL integration tests passed, including Phase 1–4 regressions and the final pre-dispatch race regression                                                                                      |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`             | Passed; final race fix revalidated with integration, lint, typecheck and builds                                                                                                                         |
| `pnpm prisma:validate`, Prisma generate/deploy/status/diff, `pnpm db:config` | Passed; seven current migrations, no drift, PostgreSQL healthy on port 5433                                                                                                                             |
| `pnpm rag:validate-migrations`                                               | Fresh/populated-upgrade/repeat/drift/catalog checks passed                                                                                                                                              |
| `pnpm search:evaluate`                                                       | 20 positive / 3 negative queries; recall@5, MRR@10, lexical recall and approximate/exact recall all 1.0; zero leaks                                                                                     |
| Cached Playwright CLI                                                        | Lazy network load, exact historical Memory evidence/version navigation, Message navigation/focus, accessible expansion, 1440px/390px layouts; no mobile horizontal overflow or post-auth console errors |
| `node --import tsx test/manual/rag-smoke.ts --live` and `--live 1`           | Initial attempts failed; supplemental fresh run passed all four scenarios and persistence/privacy checks; lifetime 5 Chat + 7 embedding dispatches                                                      |
| `git diff --check`                                                           | Passed                                                                                                                                                                                                  |

Regression coverage includes prompt authority/injection escaping, exact provider ordering, deterministic packing and database bounds, zero/lexical/degraded/unavailable cases, oversized queries, replay/Retry/reprepare/frozen provider retries, correction/archive/supersession/deletion races, missing original evidence, additional provenance/importance stability, last-source and unsupported-history privacy, Sources authorization/history, uncertain commit and unsaved output behavior. Browser artifacts are `output/playwright/phase5-desktop.png` and `phase5-mobile.png` (ignored).

### Completed live smoke, accounting and cleanup

The fresh supplemental run of `node --import tsx test/manual/rag-smoke.ts --live` passed all four scenarios: personal recall with persisted Sources (one source); current USER statement overriding older Memory (one source); unsupported personal-history question acknowledging insufficient context (zero sources); and truthful retrieval-unavailable behavior (UNAVAILABLE, zero sources). Each Assistant and its status/count were reloaded from persistence. Exact historical MemoryVersion text survived correction, deletion removed evidence while preserving Assistant prose, current surviving sourceCount became zero, and same-key replay made no provider calls or resurrected evidence. The five Sources UI tests additionally passed, including unavailable/degraded notices. No further provider calls were needed for those checks.

Preflight ran inside the same Node v24.13.1/tsx/import/dotenv process before any real dispatch: default `api.openai.com` lookup succeeded over IPv4; TLS certificate verification succeeded; no active OpenAI base-URL override or proxy variables were present. All eight new HTTP responses were 200. Automatic SDK/generation retries remained disabled. Synthetic data used only `aevum_phase3_validation_test`; normal Chat model/reasoning/output ceiling and text-embedding-3-large / 1536 dimensions were preserved.

New consumption: **4 Chat + 4 embedding = 8 dispatches**. Add unchanged prior consumption **1 Chat + 3 embedding = 4**: lifetime **5 Chat + 7 embedding = 12**, within caps **5 / 8 / 13**. Conservative lifetime embedding-input bound is **115 / 1536 tokens**, comprising prior 36 plus new 79. Actual returned usage for the successful run: **1743 Chat input tokens, 56 Chat output tokens, 0 reasoning tokens; 64 embedding input tokens**. Earlier failures returned no usage; do not reinterpret them as zero usage.

| Scenario                      | Chat input tokens | Chat output tokens | Reasoning tokens |
| ----------------------------- | ----------------- | ------------------ | ---------------- |
| Recall + Sources              | 469               | 12                 | 0                |
| Current statement override    | 478               | 13                 | 0                |
| Insufficient personal context | 398               | 12                 | 0                |
| Retrieval unavailable         | 398               | 19                 | 0                |

The original `output/playwright/phase5-smoke-budget.json` is untouched, with SHA-256 `F185B7E3D19527759DB58F605F2932EB2F79A4210866AB0901E2EC6D61089F14`. `phase5-smoke-supplement-authorization.json` is created once and checked byte-for-byte before each new event. `phase5-smoke-supplement-events.jsonl` durably appends reservations before dispatch, sanitized transport metadata, usage and validation results. Never reset/delete/rewrite any of these records. Harness changes are confined to `test/manual/rag-smoke.ts`, new `rag-smoke-accounting.ts`, and `test/unit/rag-smoke-accounting.test.ts`; no application/networking behavior changed. Further Chat requests require new explicit authorization.

After successful exit, read-only verification confirmed all twelve personal/derived validation tables empty. Temporary authentication and smoke-lock files are absent. No preview processes were started for this run; prior browser/API/web previews remain stopped. PostgreSQL remains running. Final cleanup and original-ledger verification passed.

### Earlier live attempts and diagnosis (historical record)

The original authorization was **4 Chat + 5 embedding HTTP dispatch attempts, 9 combined**, with at most 1536 aggregate embedding input tokens. Before the supplement, consumption was **1 Chat + 3 embedding = 4 dispatch attempts**, conservative embedding input bound **36 tokens**. This remains recorded without alteration in `output/playwright/phase5-smoke-budget.json`. Those failures returned no usage; do not reinterpret their usage as zero. The supplemental record above is additive. Normal configured model/reasoning/output ceiling were preserved; no 4096 hard ceiling or aggregate-output promise was introduced. Automatic retries were disabled.

The first run returned sanitized AI_PROVIDER_TEMPORARILY_UNAVAILABLE after failed embedding coverage. A second separately invoked run stopped at document embedding: TypeError / ENOTFOUND, without an API response. Both runs were escalated. Later credential-free diagnosis could not reproduce the failure or establish its root cause; no networking changes were justified or applied. The user then approved the separate supplemental allowance recorded above, and the fresh run passed. The earlier failure remains unconfirmed transient/environmental behavior. Phase 4's exhausted allowance is separate.

Read-only cleanup verification confirmed all twelve personal/derived tables in the dedicated validation database are empty, including GenerationEvidence. Temporary auth/lock files are absent; the fake API, browser and web preview were stopped. PostgreSQL remains running. Saved keys were neither displayed nor changed; normal embedding configuration remains disabled.

No unresolved product/spec ambiguity, required Phase 5 follow-up or known implementation deviation remains. Operational limitations: large valid Chat messages can exceed retrieval bounds; source locating is capped at 20 pages; synthetic evaluation and the bounded live smoke do not establish broad real-world recall. Phase 5 is complete. Stop before Phase 6/global Search or any other new scope; await a new explicit gate.

## Completed Phase 4 — 2026-09-25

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
