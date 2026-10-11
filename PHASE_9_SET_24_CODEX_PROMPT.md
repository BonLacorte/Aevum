# Codex Planning Prompt — Aevum Phase 9 / Set 24 V1 Release Hardening & Readiness

This is a **planning-only gate**.

Do not implement Set 24 yet.
Do not edit repository files.
Do not install, remove, or upgrade dependencies.
Do not create or modify migrations.
Do not make real provider calls.
Do not stage/revert/rewrite the user's local Playwright changes.
Do not deploy, tag, push, or begin post-V1 work.

## Critical working-tree constraint

The user currently has intentional uncommitted changes to:

- `package.json`
- `pnpm-lock.yaml`

These add local Playwright tooling and are not part of the committed product baseline.

You MUST preserve them exactly and must not make Set 24 depend on them. Reproducibility must be validated from committed HEAD in a safe separate worktree/checkout.

## Read order

Read:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-9-set-24-decisions.md`
5. `specs/architecture/v1-release-hardening.md`
6. `specs/operations/v1-operations-readiness.md`
7. `specs/features/v1-release-acceptance.md`
8. `specs/phases/09-set-24-v1-release-hardening.md`
9. Relevant production config/auth/http/bootstrap/shutdown/worker/health/privacy/search/export/UI/test/build scripts and prior phase docs.

Verify current HEAD, Set 23 spec/implementation commits, working tree, migration count, recorded test counts, and that Set 24 implementation has not started.

## Authority

Approved DEC-756–815 are authoritative.

## Required planning report

### 1. Baseline

Report HEAD, recent commits, working-tree state, user-owned files to preserve, migration count, tests, dependency/runtime versions, current health endpoints, bootstrap/shutdown, worker lifecycle, logging/errors/request IDs, config validation, security headers/cookies/CORS/origin/proxy, backup/migration docs, build/secret scans, and stale docs.

### 2. Production configuration inventory

Derive every env/config setting from code. Table: name, component, required/optional, secret/non-secret, environment, default, current validation, proposed validation, fail-closed behavior, browser exposure. Identify unsafe fallbacks. Never print actual secrets.

### 3. Production topology/proxy assumptions

Inspect HTTPS edge, forwarded headers, host/origin, secure-cookie determination, and trusted-proxy behavior. Do not trust all proxies.

### 4. Security-header audit

Inventory web/API/private/stream/download headers. Propose exact CSP, no-sniff, frame protection, Referrer-Policy, Permissions-Policy, cache-control, HSTS authority. Identify any Next CSP nonce/hash constraints.

### 5. Cookie/OAuth/CSRF audit

Verify HttpOnly/Secure/SameSite/Path/Domain/expiry/clearing, OAuth callback exactness, allowed origins, and that Set 23 export form-CSRF remains isolated.

### 6. Input/request bounds

Inspect all externally reachable routes/global parser settings. Produce a boundedness table for bodies, queries, pagination, headers, streams, uploads.

### 7. Liveness/readiness

Inspect current health implementation. Recommend exact endpoint/status/response/cache semantics. Readiness may depend on DB/config, never AI-provider reachability.

### 8. Startup/shutdown lifecycle

Map bootstrap/Nest lifecycle. Plan production config validation, no auto migrations/backfills, worker start, signal handling, stopping new work, Chat/export stream behavior, worker shutdown, pools, bounded timeout.

### 9. Worker/finalization shutdown races

Analyze Chat, Memory extraction/reconciliation, search reindex, embeddings, export, privacy reset/delete. Identify existing fences and actual gaps.

### 10. Logging/request IDs/errors

Inventory current logging and error conversion. Propose metadata-only structured fields and prohibited fields. Verify request-ID correlation and sanitized client errors. No hosted telemetry.

### 11. Backup runbook

Design exact provider-free PostgreSQL backup procedure using installed/local tooling. Preserve pgvector/all tables/schema. Do not build a backup service.

### 12. Restore drill

Design synthetic source DB → backup → fresh disposable restore DB → verify migrations/schema/extension/representative canonical+derived rows → cleanup/retain explicitly. Never touch dev/prod DB.

### 13. Migration release gate

Plan fresh deployment, populated Set 23 baseline, repeat deploy, status, drift, migration-directory immutability. Set 24 expects no migration.

### 14. Query/performance boundedness

Inspect hot Chat/Memory/Journal/Goals/Projects/Search/Today/Timeline/Sources/export/privacy paths for bounds, indexes, N+1/materialization risks, and useful query-plan checks. No SLA claims.

### 15. Accessibility/responsive plan

Inventory core V1 surfaces. Plan WCAG 2.2 AA-oriented keyboard/focus/labels/headings/status/error/contrast/destructive-dialog checks. Chromium desktop + narrow mobile only as formal gate.

### 16. Rendering/input safety

Audit Markdown, Sources, snippets/previews, Search, export boundary, links/URLs, raw HTML handling. Plan unsafe scheme/script/HTML tests.

### 17. UI state completeness

For each core surface map loading, empty, validation, unauthorized/session expiry, stale/conflict, server error, retry/recovery. Identify silent-failure gaps.

### 18. Reproducible committed-tree verification

MANDATORY. Design a safe separate worktree/checkout based on committed HEAD. Prove committed manifests, frozen lockfile install, typecheck/build/tests as appropriate, and no reliance on local Playwright changes. Do not alter/install into the user's main working tree. State any network requirement.

### 19. Dependency vulnerability audit

Plan available package-manager audit against committed dependency graph. Classify direct/transitive, prod/dev, severity, vulnerable range/current version, exploitability/relevance, action. No broad auto-fix. High/critical relevant upgrade need requires approval.

### 20. Secret hygiene

Plan local-only checks for tracked tokens/private keys, `.env` tracking, built browser/server assets, public health/API responses, source maps if relevant. Do not upload repo contents. Redact any secret immediately.

### 21. Release documentation plan

List exact docs for production config, deployment, migrations, health, shutdown, backup/restore, security boundary, privacy controls, troubleshooting, V1 acceptance.

### 22. V1 acceptance matrix

Propose exact matrix for all V1 capabilities and cross-cutting evidence, including Set 23. Define objective DEC-814 release blockers.

### 23. Test/validation plan

Specify final commands for full tests, integration, retrieval eval, lint/format/typecheck/build, Prisma/status/drift, migration harness, provider-free browser acceptance, security/config, startup/shutdown, backup/restore drill, committed-tree reproducibility, dependency audit, secret scans, git diff checks.

### 24. Dependency/migration assessment

Explicitly answer whether Set 24 can be completed with zero migration, zero runtime dependency, zero dependency upgrades. If not, identify blocker and stop.

### 25. Expected files

List exact likely additions/changes. Do not include user-owned `package.json`/`pnpm-lock.yaml` unless separately approved.

### 26. Material ambiguities

At minimum resolve/escalate health/readiness semantics, CSP under current Next, proxy trust/HTTPS awareness, graceful shutdown for Chat/export/workers, committed-tree reproducibility, audit feasibility, backup/restore tooling availability, secret scanning without new dependency, route input-bound gaps, and accessibility blockers.

### 27. Ordered implementation plan

Provide implementation/validation sequence.

End explicitly:

- implementation has not started;
- user Playwright changes were not touched;
- no real provider calls are authorized;
- no deployment/tag/release is authorized;
- no Set 25/V1.1 work is authorized.

Stop after planning report.
