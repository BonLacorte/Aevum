# Aevum Phase 9 / Set 24 — Approved Decisions

Status: Approved by the user.

Decision range: DEC-756–815.

These decisions define the V1 Release Hardening & Readiness gate.

## Scope and release definition

**DEC-756 — Set 24 scope.** Set 24 is exclusively V1 release hardening: production configuration, security posture, operational readiness, graceful lifecycle behavior, observability boundaries, backup/restore readiness, migration/deployment safety, accessibility/responsive polish, dependency/security hygiene, regression/performance verification, documentation, and a final V1 acceptance checklist.

**DEC-757 — Definition of V1-ready.** “V1 ready” means every approved Phase 0–8 capability is implemented, integrated, regression-tested, privacy-safe, operable under documented production assumptions, and passes the Set 24 acceptance gate. It does not mean enterprise HA/SLA certification.

**DEC-758 — No new product functionality.** Do not add Tasks, reminders, StoryOfMe, agents, automations, integrations, attachments, native mobile, sharing, collaboration, billing, import/restore, or other post-V1 functionality.

**DEC-759 — Provider-free Set 24.** No new real OpenAI, embedding, Google, or other provider calls are authorized. Preserve prior live-smoke evidence; automated/browser hardening uses deterministic fakes. If a change materially requires a fresh real-provider verification, stop and request separate authorization.

**DEC-760 — Preserve local Playwright edits.** The currently uncommitted `package.json` / `pnpm-lock.yaml` Playwright changes are user-owned local changes. Codex must not stage, revert, rewrite, or make Set 24 depend on them without explicit approval.

**DEC-761 — Migration/dependency posture.** Default expectation is zero new schema migrations, zero new runtime dependencies, and zero dependency upgrades. If any becomes materially necessary for release correctness/security, stop affected work and request approval.

## Production topology and configuration

**DEC-762 — Production topology.** V1 supports a stateless Next.js web process, NestJS API process, and PostgreSQL/pgvector database behind an operator-controlled HTTPS reverse proxy/load balancer. No Redis/BullMQ/microservice split is introduced.

**DEC-763 — TLS boundary.** Aevum does not implement TLS termination itself. Production requires HTTPS at the deployment edge/reverse proxy, while the app correctly enforces secure-cookie/origin semantics for that deployment.

**DEC-764 — Production configuration must fail closed.** In production mode, missing or unsafe mandatory security configuration must fail startup with a sanitized configuration error instead of silently falling back to development defaults.

**DEC-765 — Secret handling.** Secrets remain environment/configuration inputs only. Never print secret values at startup, in errors, diagnostics, browser bundles, health responses, or documentation examples.

**DEC-766 — Allowed origins.** Production CORS/Origin handling remains an explicit allowlist. No wildcard credentialed origin and no reflection of arbitrary request Origin.

**DEC-767 — Proxy trust.** Do not blindly trust all forwarded headers. If proxy trust is needed for HTTPS/client-address behavior, it must be explicit and narrowly configured for the documented deployment model.

## HTTP/security hardening

**DEC-768 — Security headers.** Set 24 must audit and establish an explicit production security-header policy covering at least `X-Content-Type-Options`, framing protection, referrer policy, permissions policy, CSP, and cache policy for authenticated/private responses.

**DEC-769 — CSP.** Production CSP should be as restrictive as the current Next.js/runtime architecture supports without unsafe broad exceptions. Do not add `unsafe-eval` or wildcard script/connect origins merely to silence development issues. If Next requires a materially weaker production CSP, Codex must document the exact constraint.

**DEC-770 — HSTS responsibility.** HSTS is required for the production HTTPS deployment, but may be emitted by the trusted TLS edge rather than duplicated in-app. Documentation must state the authoritative location and never enable HSTS for ordinary HTTP localhost development.

**DEC-771 — Cookie audit.** Revalidate production Session/OAuth cookies for HttpOnly, Secure, SameSite, Path, expiry, clearing semantics, and host/domain behavior. Do not loosen existing cookie protections.

**DEC-772 — OAuth production configuration.** Google redirect URI/client configuration remains exact allowlist configuration. No wildcard callback, dynamic arbitrary redirect target, or development auth bypass.

**DEC-773 — CSRF preservation.** Existing exact-Origin + session-bound CSRF protections remain authoritative, including Set 23’s narrowly scoped export form exception. Hardening must not widen that exception.

**DEC-774 — Request/input bounds.** Audit every externally reachable body/query/header/stream path for explicit practical bounds. Do not introduce globally unbounded request buffering or arbitrary-size JSON bodies.

## Health, startup, shutdown

**DEC-775 — Liveness.** Preserve a lightweight liveness endpoint that answers whether the API process is alive without requiring OpenAI/Google availability.

**DEC-776 — Readiness.** Add or formalize a distinct readiness check if current health semantics cannot truthfully represent whether Aevum can serve authenticated persistence traffic. Readiness may depend on PostgreSQL/configuration but must not require AI-provider reachability.

**DEC-777 — Startup behavior.** Startup validates production configuration and initializes local resources but does not call external AI providers or perform personal-data backfills.

**DEC-778 — Migrations remain an explicit deployment step.** API startup must not automatically run Prisma migrations. Deployment/runbook performs migration status/deploy explicitly before application rollout.

**DEC-779 — Graceful process shutdown.** SIGTERM/SIGINT handling must stop new work, stop worker claiming, terminate/drain bounded requests/streams appropriately, release PostgreSQL/export pools, and exit within a documented bounded window.

**DEC-780 — Streaming shutdown semantics.** Active Chat/export streams must fail truthfully on shutdown; no fake completion event, truncated export completion marker, or fabricated persistence confirmation.

**DEC-781 — Worker shutdown.** Memory/search workers stop claiming new Jobs first, preserve lease/final-write fences, and do not allow shutdown races to produce duplicate or stale durable state.

## Logging and errors

**DEC-782 — Structured operational logging.** Standardize useful metadata-oriented logs for startup/shutdown, requests, Jobs, provider availability classes, and privacy operations without introducing a hosted logging dependency.

**DEC-783 — Request IDs.** Every API error and relevant operational log remains correlatable through request IDs; generated IDs never expose account/content identifiers.

**DEC-784 — Personal-content logging prohibited.** Do not log Message bodies, Journal bodies, Memory text, Goals/Projects descriptions, evidence snapshots, search queries, exports, OAuth tokens, session values, or other user content.

**DEC-785 — Error sanitization.** Client errors expose stable Problem Details/error codes and actionable safe messages while stack traces, SQL details, provider internals, filesystem paths, and secrets remain server-only.

**DEC-786 — No new telemetry service.** Do not add Sentry, Datadog, OpenTelemetry collectors, analytics SDKs, or another external telemetry dependency in Set 24. Document future integration boundaries instead.

**DEC-787 — Safe startup diagnostics.** Startup may report non-secret facts such as environment, enabled/disabled optional subsystems, database connectivity state, and configuration validity, but never secret values or personal records.

## Backup and migration readiness

**DEC-788 — Backup runbook required.** V1 release documentation must contain a PostgreSQL backup procedure suitable for Aevum’s schema/pgvector data, but Set 24 does not build an automatic backup service.

**DEC-789 — Backup scope.** A backup must preserve canonical data, migrations/schema state, pgvector extension/data, derived data that PostgreSQL naturally contains, and database integrity. Operators may later choose to rebuild derived SearchDocuments/vectors, but backup procedures must not silently omit tables.

**DEC-790 — Restore drill.** Set 24 should perform a provider-free backup→restore validation into a disposable database, then verify migration status/schema integrity and selected representative data. Never restore over the development or production database.

**DEC-791 — Backup security outside app scope.** Encryption, off-site storage, retention schedules, and backup orchestration are deployment/operator responsibilities for V1 and must be documented rather than implemented as Aevum application infrastructure.

**DEC-792 — Migration release gate.** Release validation must cover fresh database deployment, populated upgrade from the latest prior milestone, repeated deploy, migration status, Prisma drift, and repository migration immutability.

**DEC-793 — Forward-fix migration policy.** Already committed/applied historical migrations are immutable. Production migration defects are corrected through a new forward migration, never by editing shipped history.

**DEC-794 — Production migration safety.** The release runbook recommends taking/verifying a database backup before applying production migrations and validating readiness before admitting traffic.

## Performance and boundedness

**DEC-795 — Query boundedness.** Release hardening must inspect hot owner-scoped queries for bounded pagination, useful indexes, absence of accidental unbounded materialization/N+1 explosions, and query plans where appropriate.

**DEC-796 — Performance claims.** Do not invent universal latency/SLA numbers from one developer machine. Set 24 performance validation is a regression/boundedness gate using fixed synthetic fixtures and recorded reference timings/query plans, not a public SLA.

**DEC-797 — Memory/stream bounds.** Chat, export, Search, Timeline, Journal, Sources, and list APIs must retain existing bounded buffering/pagination/backpressure behavior. Large datasets must not cause intentional whole-workspace application-memory loading.

## Accessibility, responsive, rendering

**DEC-798 — Accessibility target.** Core V1 flows target WCAG 2.2 AA principles: semantic controls, labels, focus visibility, keyboard operation, sensible headings, status/error announcements, contrast, and non-pointer-only operation.

**DEC-799 — Destructive/dialog focus behavior.** Revalidate focus trapping/return, safe initial focus, Escape behavior, keyboard submission prevention where dangerous, and confirmation errors for all destructive flows.

**DEC-800 — Responsive acceptance.** Core V1 surfaces must be verified at desktop and narrow mobile viewports with no unintended horizontal scrolling, clipped controls, inaccessible dialogs, or overlapping navigation.

**DEC-801 — Browser support claim.** V1 is implemented using standards intended for current evergreen browsers. Chromium desktop/mobile viewport behavior is the formally automated browser gate for Set 24; do not claim certified Safari/Firefox behavior without actually testing them.

**DEC-802 — Rendering safety.** Revalidate all user/AI Markdown surfaces, links, code/tables, Sources, snippets, previews, and exported/downloaded content boundaries against raw HTML/script/unsafe URL injection.

**DEC-803 — UI state completeness.** Every core V1 surface should have truthful loading, empty, validation, unauthorized/session-expired, stale/conflict where applicable, server-error, and retry/recovery behavior rather than silent failure.

**DEC-804 — No offline/PWA scope.** Do not add service workers, offline caches, PWA installability, background sync, or client-side durable personal-data caches in Set 24.

## Dependency/security hygiene

**DEC-805 — Reproducible dependency validation.** Release readiness must prove the committed dependency graph installs/builds with the frozen lockfile in a clean environment/worktree. The user’s uncommitted Playwright changes must not contaminate this check.

**DEC-806 — Dependency vulnerability review.** Run an available package-manager vulnerability audit against the committed dependency graph and classify findings by direct/transitive, production/dev, severity, exploitability, and relevance. Audit findings are reviewed, not blindly auto-fixed.

**DEC-807 — Security update gate.** If a high/critical relevant vulnerability requires a package upgrade, stop and request approval for a targeted update rather than running broad `audit fix`, major upgrades, or lockfile churn automatically.

**DEC-808 — Built-asset secret scan.** Repeat browser/server build-output checks for known credential patterns and ensure saved provider/auth secrets are absent from browser assets and public responses.

**DEC-809 — Repository secret hygiene.** Perform a local non-uploading scan/check for obvious accidentally tracked credentials/private keys/tokens using existing tools/patterns. Do not transmit repository contents to a third-party scanner.

## Documentation and completion

**DEC-810 — Release documentation.** Set 24 must produce/update production configuration, deployment/startup, migrations, health/readiness, backup/restore, shutdown, privacy/data-control, troubleshooting, and security-boundary documentation.

**DEC-811 — V1 acceptance checklist.** Create one authoritative V1 release checklist mapping every user-facing V1 capability and cross-cutting property to its implementation and validation evidence.

**DEC-812 — No release tag yet.** Set 24 may conclude that V1 is release-ready, but it must not create a Git tag, GitHub release, deploy production, push externally, or call the release `1.0.0` in repository metadata without a final explicit user action after review.

**DEC-813 — Final validation matrix.** Completion requires the full automated suites, PostgreSQL integrations, retrieval evaluation, production builds, lint/format/typecheck, schema/migration/drift validation, provider-free browser acceptance, security/config checks, backup/restore drill, reproducible clean-install/build check, secret checks, and documented dependency-audit result.

**DEC-814 — Release-blocker handling.** Any unresolved privacy/security/data-integrity defect, migration drift, failing regression, reproducibility failure, material accessibility blocker, high/critical relevant dependency vulnerability, or undocumented destructive-data risk blocks Set 24 completion. Cosmetic/non-material issues may be recorded explicitly as post-V1 follow-up.

**DEC-815 — Stop boundary.** When Set 24 passes, stop and report V1 release readiness. Do not begin V1.1, StoryOfMe, Tasks/reminders, agents, automations, integrations, deployment, tagging, or another product phase without a new explicit gate.
