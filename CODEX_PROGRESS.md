# Aevum — Codex Progress

## Current State

Phase 1 — Identity & Core Persistence is complete. All 48 automated tests pass: 23 backend unit/API/security tests, 16 frontend component tests, and 9 PostgreSQL integration tests. Lint, formatting, typecheck, production builds, Prisma validation/generation, migration deployment/status/drift checks, and Compose health pass.

On 2026-09-22, the user confirmed successful manual Google sign-in: OAuth returned to Aevum correctly, the authenticated account/profile was accessible, profile edits saved and persisted after reload/refresh, and both sign-out and sign-out everywhere behaved correctly. Manual verification is complete.

Phase 0 and Phase 1 specifications were committed before implementation (40b8874 and b19fc6a). Phase 1 changes remain uncommitted. No Phase 2 implementation has begun.

## Active Phase and Next Step

Phase 1 — Identity & Core Persistence is complete under the approved 2026-09-21 implementation amendment. Stop after the completion record and git status report. Phase 2 has not started and requires a new explicit instruction and its specification gate.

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
