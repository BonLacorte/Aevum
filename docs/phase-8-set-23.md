# Phase 8 / Set 23 — Data & Privacy

Authority: DEC-696–755 and `specs/decisions/phase-8-set-23-implementation-amendment.md`. Specification commit `be3ccc2` was verified before implementation, following Set 22 implementation `784f1c1`.

## API and export

- `POST /api/v1/privacy/export`: JSON `{}` plus header CSRF, or a native form containing exactly one `csrfToken` field. Both require exact allowed Origin and an authenticated Session. No query parameters. Response is a no-store UTF-8 JSONL attachment named `aevum-export-<UTC timestamp>.jsonl`.
- `POST /api/v1/privacy/reset-workspace`: `{ "confirmation": "DELETE ALL WORKSPACE DATA" }`.
- `POST /api/v1/privacy/delete-account`: `{ "confirmation": "DELETE MY ACCOUNT", "email": "<exact current verified email>" }`.

Destructive actions use header CSRF and return 204 only after commit. They do not require Idempotency-Key or X-Resource-Version and leave no receipt/tombstone. Invalid confirmation is 422; stale Session is 401. A connection failure around commit is an unknown outcome; never automatically replay or infer success from a subsequent 401. Sign in again to inspect state.

`packages/shared/src/privacy.ts` is the explicit export field allowlist and fixed type order. Each NDJSON line is `{ type, data }`; manifest identifies `aevum-export-v1`, snapshot time and semantics. Completion contains counts for all 14 data types and their sum, excluding manifest/completion. Missing completion means incomplete. UUID references are stable; there is no import-ID promise. Timestamps are UTC, calendar dates are YYYY-MM-DD, and Message sequences are decimal strings.

Includes surviving profile/non-secret identity, all Conversations/Messages, Journal entries and immutable versions, Goals/Projects, Memories/versions/provenance/manual relations, and exact saved Assistant Sources. Journal canonical records exclude materialRevision and tagKeys; Journal evidence retains its historical materialRevision and full/partial ranges. Sources join completed attempts to surviving saved Assistant Messages; prepared/failed evidence is excluded. Snapshot text is not reconstructed. Only the context serializer version is included, not prompts, attempts, scores, diagnostics or provider payloads.

Sessions/secrets, Jobs/leases, receipts, search documents/vectors/query state, normalization hashes, logs and previously deleted content are excluded. Exact stored Markdown/Unicode is retained, not rendered or summarized.

## Snapshot and bounds

A dedicated node-postgres pool uses the existing database and dependency. One checked-out connection runs `REPEATABLE READ, READ ONLY`; bounded keyset pages use that same snapshot. Writes wait for HTTP backpressure. Ordinary edits after snapshot establishment cannot produce mixed data. Fresh Session/account checks outside the snapshot occur before every page and immediately before completion; revocation aborts without completion. Already delivered bytes cannot be recalled.

Defaults in `apps/api/.env.example`: 25 rows/page (maximum 100), pool/concurrency 1 per process, acquisition 5s, statement 15s, stalled stream 30s, total export 5min. The extra pool adds one connection to the process database budget. Disconnect/timeouts discard the connection to roll back unfinished snapshots. Shutdown aborts active exports and closes the pool. No full buffering, server artifact, export Job, download token, archive or provider call exists.

## Deletion integrity

`apps/api/src/privacy/inventory.ts` enumerates all 19 Prisma tables. Reset deletes the 17 workspace/auth-session tables; User and AuthIdentity remain, including profile and the monotonic User.memoryRevision. Account deletion then removes AuthIdentity and User. Every relevant table is verified empty before commit.

The owner-locked transaction removes receipts, Jobs, evidence, attempts, SearchDocuments, manual Memory links and provenance; clears Memory active/supersession and Journal current-version pointers; then deletes versions/parents, Projects before Goals, Messages before Conversations, and every Session. Restrictive FKs and deferred integrity triggers stay enabled. No per-resource receipt retirement or cleanup Job runs. Defaults: 10s lock wait and 60s transaction timeout, with no async fallback.

Session revalidation fences waiting authenticated writes. Deleted Jobs/leases, canonical sources, attempts and documents fence late generation/extraction/reconciliation/index/embedding results. Operational heartbeat/recovery updates only affect existing rows. Prospective generation/worker logs omit entity IDs; historical log retention is not added.

The OAuth callback remembers an observed existing identity across transaction retries. Missing identity/User after its owner lock fails cleanly. A later fresh verified sign-in can create a new UUID; Google is unaffected.

## UI and validation

Account presents separate export/reset/account actions, exact phrase/email confirmation, a native keyboard-accessible dialog, safe initial Cancel focus, and responsive layouts. Successful deletion aborts personal fetches, unmounts personal state and sends an ephemeral same-origin cross-tab sign-out signal. Restored browser pages revalidate; no credentials or queries are persisted in browser storage.

`apps/api/test/manual/privacy-browser.ts` starts a disposable fake API on 3011 and a separate loopback-only synthetic sign-in helper on 3012. Use frontend port 3010 with `NEXT_PUBLIC_API_BASE_URL=http://localhost:3011/api/v1`. This helper is never part of AppModule or deployed routes. The fixture requires a separate `_test` database and uses no real provider. Write `output/playwright/set23-browser-stop` to clean its owned rows and stop both servers.

Validation commands: `pnpm test`, `pnpm test:integration`, `pnpm search:evaluate`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, `pnpm prisma:validate`, `pnpm prisma:generate`, `pnpm db:config`, `pnpm prisma:migrate:status`, `pnpm set22:validate-migrations`, and `git diff --check`. The existing migration harness checks fresh/populated upgrades and drift; Set 23 adds zero migrations and preserves all 12 existing files.

Actual final results and any limitations are recorded in CODEX_PROGRESS.md. No Set 24/later work or real provider calls are authorized.
