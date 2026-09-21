# Phase 0 — Repository Foundation

Status: implementation specification of the Phase 0 plan explicitly approved by the user on 2026-09-20.

Authority: AEVUM_SDD.md §6–10, §42, §47; AGENTS.md; CODEX_BOOTSTRAP_PROMPT.md. This document does not amend later product behavior.

## Scope and boundaries

- pnpm workspace containing Next.js web, NestJS API, and limited shared transport contracts.
- Apps run locally; Compose runs PostgreSQL with pgvector.
- NestJS owns the API, persistence integration and authentication boundary.
- Shared code must not expose Prisma entities or move business rules to Next.js.
- No Phase 1 domain records, OAuth flow, sessions, or other product features.

## Operational API contract

`GET /api/v1/health` is public and returns HTTP 200 with:

```json
{ "status": "ok", "service": "aevum-api" }
```

This means API liveness only. It performs no database query, returns no personal data or credentials, and remains available during database outages.

Non-production Swagger UI is at `/api/v1/docs`; generated OpenAPI JSON is at `/api/v1/openapi.json`. These are public development tooling and are not mounted in production.

## Authentication boundary skeleton

A global NestJS guard rejects every controller route unless it is explicitly marked public. Only health is marked public. Until Phase 1 supplies approved session verification, protected routes always return 401.

The guard does not accept a supplied user ID, cookie, bearer token, or request identity. Tests register a protected probe only in the test module; the running application exposes no probe endpoint.

This establishes a rejecting boundary without deciding OAuth callbacks, session storage, cookie lifetime, or personal ownership schema.

## Frontend connectivity

The page fetches health directly from NestJS using the public API base URL. It shows pending, reachable, and unavailable states, supports retry, validates the response shape, and cancels requests on unmount or after five seconds.

CORS allows the configured exact frontend origin. Local defaults are web `http://localhost:3000` and API `http://127.0.0.1:3001`. Next.js has no API route handlers.

## Database and migration

- PostgreSQL 17 with pgvector 0.8.6 in Compose; persistent named volume and localhost-only published port.
- UTC database/session environment.
- Prisma CLI configuration and generated client remain inside the backend.
- The only migration is `20260920000000_enable_vector`, which executes `CREATE EXTENSION IF NOT EXISTS vector`.
- No canonical/derived domain tables, personal ownership fields, cascades, embeddings, or search indexes are introduced. Thus this migration changes no personal-data semantics.
- Prisma's own migration bookkeeping is infrastructure metadata.
- Prisma uses the PostgreSQL adapter. Connections open lazily so liveness does not depend on database availability.

Apply only to the intended Aevum development database. Deployment to an existing unrelated database is outside Phase 0.

## Acceptance checks

- Install and frozen-lockfile installation succeed.
- Formatting, lint, typecheck, unit/API tests, and builds pass.
- Prisma validation and client generation pass without adding placeholder models.
- Compose validates; PostgreSQL becomes healthy.
- Migration applies and a repeated deployment reports no pending migrations.
- Integration test verifies Prisma connectivity and a vector distance query.
- API tests verify versioned liveness, rejecting authentication boundary, CORS, OpenAPI, and production docs exclusion.
- Frontend tests verify pending, success, failures, retry and cancellation.
- Live web/API check verifies reachable and unavailable states and responsive layout.

## Deferred decisions

All SDD §48 domain, AI, retrieval, jobs, authentication and production deployment specifications remain deferred. Successful Phase 0 completion does not authorize Phase 1.
