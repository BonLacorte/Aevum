# Phase 9 / Set 24 implementation amendment

Status: approved by the user. Specification checkpoint verified: 65c867d5f8d1bef03466f6bed5f6c60cbbc2786f.

Phase 9 / Set 24 implementation is approved, subject to the clarifications below.
Before implementation:

1. Verify the committed Set 24 specification checkpoint is present in Git history.
2. Record these clarifications in specs/decisions/phase-9-set-24-implementation-amendment.md before changing implementation code.
3. Preserve all existing local uncommitted changes to package.json, pnpm-lock.yaml, and apps/web/next-env.d.ts. Do not stage, restore, rewrite, or make Set 24 depend on them.
   CSP and headers
   Approve the proposed nonce-based production CSP and required Next dynamic rendering. Do not add production unsafe-eval, wildcard script/connect origins, or broad exceptions merely to satisfy tooling.
   Authenticated/private HTML and personal-data responses should be no-store. Versioned static assets should retain appropriate immutable caching.
   HSTS remains the HTTPS-edge responsibility and must not be enabled for ordinary HTTP localhost.
   Readiness
   Approve public GET /api/v1/health/ready.
   Readiness may depend on validated configuration, PostgreSQL/schema compatibility, and initialized local resources. It must never call or require Google/OpenAI/embedding availability.
   During coordinated shutdown, readiness becomes 503 before business admission closes. Basic liveness may continue returning 200 until process termination.
   Readiness/startup must never apply migrations or perform personal-data backfills.
   Coordinated shutdown
   Approve the proposed coordinated shutdown architecture and default AEVUM_SHUTDOWN_MS=75000.
   Production configuration validation must ensure the configured total shutdown allowance is compatible with actual configured transaction, worker, stream, and drain bounds. Do not silently shorten a configured privacy transaction, worker deadline, or truthful persistence window merely to fit the overall timeout.
   If the configured values make truthful bounded shutdown impossible, fail production configuration validation with a sanitized error.
   Chat/export termination must remain truthful: no fabricated Chat completion/persistence result and no export completion record after truncation.
   HTTP/request bounds
   Approve the proposed request/slow-client/header/URL hardening in principle.
   Implement and document limits according to the actual Node/Nest HTTP-server semantics. Do not describe a server-wide total header-byte limit as a per-header limit if the underlying primitive does not behave that way.
   Test transport limits together so every otherwise-valid maximum Aevum domain request, including the maximum encoded Search query, remains accepted.
   Unsupported compressed/content-encoding paths must not create an unbounded decompression path.
   Bounded query/cleanup hardening
   Approve the proposed boundedness work for Conversation deletion, Memory source cleanup, Timeline, Sources selection, export/privacy queries, and other demonstrated hot paths.
   Preserve existing atomicity, ownership, provenance, deletion, correction, idempotency, and privacy semantics exactly.
   No asynchronous destructive fallback, weakened invariant, migration, schema change, or changed product behavior is authorized.
   If safe boundedness requires a schema change, stop that affected work and request approval.
   Production configuration
   Require explicit production Google authentication configuration because Google sign-in is part of V1.
   Preserve keyless OpenAI startup and the existing truthful unavailable/lexical-degradation behavior; OpenAI credentials remain optional at application startup.
   Require exact Boolean parsing for worker/feature flags rather than “anything except false”.
   Preserve existing approved retrieval/model thresholds and product defaults unless a demonstrated safety issue requires escalation.
   Backup/restore
   Approve the full PostgreSQL custom-format backup and disposable restore drill using the existing PostgreSQL 17 tools.
   Backups must include all PostgreSQL tables and derived state; do not silently omit SearchDocuments/vectors, Jobs, evidence, receipts, sessions, or migration history.
   The runbook must explicitly state that restoring an older backup can resurrect data the user later deleted, and production restore therefore requires isolation/privacy reconciliation before traffic is admitted.
   Never restore over the development or production database during validation.
   Reproducibility
   Validate the committed dependency graph and Set 24 release candidate from a separate safe worktree/checkout.
   Do not copy the user’s local package.json, pnpm-lock.yaml, apps/web/next-env.d.ts, .env, node_modules, .next, or other local generated/runtime state into that validation checkout.
   A frozen offline install should be attempted first. If the committed package cache is insufficient, a normal frozen registry install may be used and the network requirement documented.
   Set 24 implementation and release validation must not depend on @playwright/test.
   The Chromium acceptance harness may use an independently installed Chromium executable and built-in/CDP tooling as planned.
   Dependency audit
   Run production-only and complete dependency audits against the committed dependency graph.
   Do not run audit fix, automatic upgrades, broad dependency updates, or lockfile churn.
   If advisory infrastructure is unavailable, record the required audit as incomplete rather than treating it as clean.
   Any relevant unresolved high/critical vulnerability requiring an upgrade is a DEC-814 release blocker and requires targeted user approval before changing dependencies.
   Secrets/logging
   Keep all scans local. Never upload repository contents to a third-party scanning service.
   If a likely secret is found, report only sanitized file/location/category information; do not print the matched value.
   Do not log personal content, raw URLs/query strings, cookies, email addresses, user/domain entity IDs, provider payloads, evidence text, export content, SQL parameters, or environment dumps.
   Accessibility/browser claims
   Material WCAG 2.2 AA-oriented issues in core V1 flows block Set 24 completion.
   Chromium desktop/narrow-mobile is the formal browser acceptance gate. Do not claim Safari/Firefox certification unless they are separately tested.
   Remaining plan
   The remainder of the submitted Set 24 plan is approved, including:

- production fail-closed configuration;
- explicit HTTPS-edge/security boundary;
- cookie/OAuth/CSRF audit;
- liveness/readiness separation;
- metadata-only structured operational logging;
- safe Problem Details/request-ID behavior;
- startup/shutdown and worker race validation;
- query-plan/boundedness evidence without SLA claims;
- rendering safety;
- UI-state completeness;
- backup/restore documentation and drill;
- migration immutability/fresh/populated/repeat/drift gate;
- committed-tree frozen-lockfile reproducibility;
- dependency vulnerability review;
- built-asset and repository secret checks;
- V1 production/deployment/troubleshooting documentation;
- authoritative V1 acceptance matrix;
- full provider-free regression/browser validation.
  Set 24 is expected to use:
- zero schema migrations;
- zero new runtime dependencies;
- zero new development dependencies;
- zero dependency upgrades.
  If any of those expectations becomes false, stop the affected work and request approval.
  No real OpenAI, embedding, Google, or other provider calls are authorized.
  Do not deploy production, push externally, create a Git tag/release, change repository metadata to 1.0.0, begin V1.1, or implement Set 25/post-V1 functionality.
  Maintain CODEX_PROGRESS.md. When validation is complete, report either V1 release-ready or the exact DEC-814 release blockers, then stop.
