# Aevum — Codex Progress

## Current State

Phase 0 is complete and validated. The pnpm monorepo contains a responsive Next.js connectivity page, a NestJS API with public liveness and a rejecting authentication boundary, backend-only Prisma integration, and local PostgreSQL/pgvector configuration.

No Phase 1 or product-domain features were implemented. Changes are uncommitted. The three original specification/bootstrap documents remain unchanged.

## Active Phase

Phase 0 — Repository Foundation, completed after explicit user approval of the implementation plan. Phase 1 is not authorized.

## Completed Work

- Created `@aevum/web`, `@aevum/api`, and narrowly scoped `@aevum/shared` workspace packages.
- Added shared TypeScript configuration, ESLint 10, Prettier, baseline tests, root scripts and a frozen-lockfile-verifiable installation.
- Added local environment examples and a setup helper that preserves existing environment files.
- Added PostgreSQL 17 / pgvector 0.8.6 Compose service with an image digest, localhost-only port, UTC settings, persistent volume and health check.
- Added backend Prisma 7.10 configuration, generated client integration and extension-only migration.
- Added `/api/v1/health`, typed health response, development Swagger/OpenAPI, exact-origin CORS and environment validation.
- Added a global guard that rejects protected controller routes until approved session verification exists. Health is explicitly public.
- Added frontend pending/reachable/unavailable states, retry, five-second timeout and request cancellation.
- Added local startup instructions and `specs/phase-0-foundation.md`.
- Disabled Next.js automatic agent-instruction generation to preserve Aevum's existing instruction hierarchy.

## Recent Work

### 2026-09-20, completed approximately 23:38 Asia/Manila (15:38 UTC)

- Task: approved Phase 0 foundation implementation and validation.
- Material additions: `apps/web`, `apps/api`, `packages/shared`, `docker/compose.yaml`, `specs/phase-0-foundation.md`, `scripts/setup-env.mjs`, workspace/tooling configuration, `pnpm-lock.yaml`, `README.md`, and this record.
- Migration created and applied: `20260920000000_enable_vector`.
- Tests added: 8 backend unit/API tests, 9 frontend component tests, 1 database integration test; all 18 passed.
- Live checks: root development command launched both apps; health returned the expected JSON; browser displayed reachable, offline/unavailable, and successful retry recovery.
- Visual checks: desktop 1280×900 and mobile 390×844. Mobile content width equalled viewport width (390 px). Screenshots are local ignored artifacts under `output/playwright/`.
- Final typecheck and builds passed after the last runtime configuration change.
- Validation apps, isolated browser session and Compose service were stopped. The database volume and applied migration are retained.
- Result: Phase 0 complete; no specification deviations or unresolved Phase 0 ambiguities.

## Decisions Applied

- SDD §47 and CODEX_BOOTSTRAP_PROMPT.md Phase 0 scope.
- DEC-005, DEC-087–093, DEC-096, DEC-100–101: stack, pnpm workspace, NestJS boundary, REST/OpenAPI/versioned namespace, responsive web, local Docker database.
- User-approved Phase 0 interpretations: protected requests are rejected until session verification exists; health means API liveness; database readiness is tested separately; pgvector uses an extension-only migration.
- No new product or major architecture decision was introduced.

## Current Architecture Snapshot

- Web: Next.js 16.3.5 / React 19.3.0 with TypeScript; direct browser fetch to NestJS. No Next.js business API.
- API: NestJS 12.0.3, REST/JSON under `/api/v1`, public health, rejecting global authentication guard. No session verifier or OAuth flow.
- Development docs: `/api/v1/docs` and `/api/v1/openapi.json`; absent when API `NODE_ENV=production`.
- Shared: transport-only health response contract.
- Persistence: Prisma 7.10.0 with PostgreSQL adapter and lazy connections; pool closes on application shutdown.
- Local defaults: web `http://localhost:3000`, API `http://127.0.0.1:3001`, PostgreSQL `127.0.0.1:5432`.
- Tested tooling: Node 24.13.1, pnpm 10.30.0, TypeScript 5.9.3, ESLint 10.11.0, Prettier 3.9.8. Backend uses Node's test runner; frontend uses Vitest 5.0.1 and Testing Library.

## Database / Migration State

- Migration: `apps/api/prisma/migrations/20260920000000_enable_vector/migration.sql`.
- SQL: `CREATE EXTENSION IF NOT EXISTS vector;`.
- Applied successfully; second deployment reported no pending migrations; migration status was up to date.
- Verified pgvector 0.8.6 and UTC database timezone.
- Verified that the public schema contains only `_prisma_migrations`; no domain tables, personal records, vector columns or search indexes exist.
- Compose volume `aevum_postgres_data` retains the initialized development database after shutdown.
- Generated Prisma files are ignored and rebuilt with `pnpm prisma:generate`.

## Validation Status

| Check / commands actually run                                        | Final result                                                                                             |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm install`; `pnpm install --frozen-lockfile`                     | Passed; exact dependency versions and lockfile present                                                   |
| `pnpm env:setup`                                                     | Passed; ignored local environment files created from examples                                            |
| `pnpm lint`                                                          | Passed                                                                                                   |
| `pnpm format`; `pnpm format:check`                                   | Passed; generated Next.js types and original specifications excluded                                     |
| `pnpm typecheck`                                                     | Passed for all packages, including final configuration                                                   |
| `pnpm test`                                                          | Passed: 8 backend + 9 frontend tests                                                                     |
| `pnpm test:integration`                                              | Passed: Prisma connection, vector extension and distance query                                           |
| `pnpm build`                                                         | Passed: shared package, API and Next.js production build                                                 |
| `pnpm prisma:validate`; `pnpm prisma:generate`                       | Passed with no domain models                                                                             |
| `pnpm db:config`                                                     | Passed                                                                                                   |
| `docker compose --env-file .env -f docker/compose.yaml up -d --wait` | Passed; service healthy                                                                                  |
| `pnpm prisma:migrate:deploy` (twice); `pnpm prisma:migrate:status`   | Passed; second deployment was a no-op                                                                    |
| Docker/psql inspection                                               | UTC, pgvector 0.8.6, only migration metadata table                                                       |
| `pnpm dev`; `Invoke-RestMethod http://127.0.0.1:3001/api/v1/health`  | Passed; both apps started and liveness returned expected JSON                                            |
| Playwright CLI live checks                                           | Passed: reachable, offline/unavailable, retry recovery, desktop/mobile visual checks, no mobile overflow |
| `git diff --check`; original specification diff check                | Passed; original documents unchanged                                                                     |
| `pnpm db:down`                                                       | Passed; volume retained                                                                                  |

Backend coverage verifies API versioning/liveness without database availability, rejection of supplied identities/credentials, CORS, OpenAPI, production docs exclusion, and configuration validation. Frontend coverage verifies pending, success, network failure/retry, invalid/error responses, unmount cancellation and timeout.

Sandbox restrictions initially blocked recursive compiler spawning; rerunning with approved permissions succeeded. Automatic approval review briefly hit a usage limit during browser validation; after the user instructed continuation, the retry succeeded. These are resolved environment events, not outstanding validation failures.

## Known Issues / Technical Debt

- No known functional Phase 0 defects.
- Installation reports deprecated transitive `whatwg-encoding@3.1.1` through the test DOM dependency and blocked optional `@scarf/scarf` installation telemetry. Installation and all checks pass; neither warning blocks Phase 0.
- Local Compose is development infrastructure. Production TLS, encrypted storage, production credentials and deployment topology are not implemented or validated.
- Authentication deliberately rejects protected routes until Phase 1; health is liveness, not database readiness.
- Browser console network errors during the deliberate offline test and HMR errors after stopping the dev server were expected.

## Open Questions / Blockers

No unresolved Phase 0 blockers or ambiguities. SDD §48 questions remain deferred to their relevant phases, including OAuth/session mechanics, domain schemas, LLM/embedding choices, jobs, retrieval, deletion confirmation and deployment.

## Next Approved Step

None. Phase 0 is complete. Await explicit instruction and the relevant implementation plan/specifications before beginning Phase 1.
