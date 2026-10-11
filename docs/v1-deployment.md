# V1 deployment and process lifecycle

This is an operator runbook, not authorization to deploy. See production configuration and the authoritative acceptance checklist before any release decision. Set 24 creates no release tag/version bump.

## Build and rollout

Use Node 24.13.1-compatible Node 24 and pnpm 10.30.0, the committed manifests and frozen lockfile. Do not copy local .env, node_modules, .next or uncommitted dependency experiments into a release checkout.

1. Verify a protected PostgreSQL backup and tested restore procedure.
2. Inject server and build-time public configuration from protected operator storage.
3. Run `pnpm install --frozen-lockfile`, `pnpm prisma:validate`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm test`, `pnpm build` serially where they regenerate shared artifacts.
4. Run `pnpm prisma:migrate:status`, then explicitly `pnpm prisma:migrate:deploy`, then status again. A pending migration before deploy is expected; a failed/divergent migration is not. Startup never migrates.
5. Run API with `NODE_ENV=production` and `pnpm --filter @aevum/api start`. Run web with `pnpm --filter @aevum/web start`. Current scripts bind web to localhost:3000; co-locate the edge or use an explicitly configured private bind through the Next CLI. Never use next dev for production.
6. Edge routes `/api/v1/*` to API, other paths to web. Strip spoofed forwarding headers, block direct public backend access, allow only configured hosts, disable buffering for Chat/export and align edge body/URL limits with the application.
7. Wait for `/api/v1/health/ready` 200 before admitting traffic. Verify safe core persistence behavior without a provider request.

No zero-downtime/HA/SLA claim is made. Deployment, rollback and supervision are operator responsibilities. Historical migrations remain immutable; fix database defects with separately approved forward migrations. Rolling application code back cannot reverse a committed privacy deletion.

## Health

`GET /api/v1/health`: 200 with `{"status":"ok","service":"aevum-api"}` means process liveness only.

`GET /api/v1/health/ready`: 200 `ready`, or 503 `not_ready`, with the same service field. Checks local PostgreSQL/extension/migration compatibility; no personal records/provider configuration are returned. Both are public, no-store and carry X-Request-Id. Google/OpenAI/embedding availability never controls readiness.

Invalid mandatory production configuration terminates startup with sanitized diagnostics. A database outage withdraws readiness without requiring provider access. Missing required migrations are fixed through the deployment step, never by the health endpoint.

## Shutdown

SIGINT/SIGTERM first withdraw readiness, then close business admission and stop worker claims. Chat/export cancellation must not fabricate completion. Existing bounded transactions can finish before database pools close. Default total allowance is 75 seconds; configure supervisor/edge drain grace to at least 90 seconds and increase it when application bounds increase.

Workers retain leases/final-write fences; interrupted work is recovered by existing durable Job policies. An interrupted Chat must reconcile generation state. An export without its final completion record is incomplete. A disconnected privacy request may have committed; clients must recover by checking session/account state rather than claiming rollback or replaying a durable receipt.

At the hard deadline remaining connections are closed and process exits unsuccessfully. Operational metadata distinguishes normal completion, failure and exceeded deadline. Windows validation dispatches the same signal handlers through a test-only IPC launcher because Windows process termination does not emulate POSIX signal delivery; the launcher is not shipped in the API build.

## Committed-tree reproduction

Set 24 baseline is 65c867d. Create a separate checkout, verify root manifests against that commit, attempt offline frozen install, then use a frozen registry install only if cache entries are missing. The recorded run required registry downloads. Baseline unit/frontend tests and build passed before applying the candidate.

`node scripts/sync-v1-validation.mjs <isolated-checkout>` copies only candidate changes and explicitly excludes package.json, pnpm-lock.yaml, next-env.d.ts and credentials/runtime state. The script asserts baseline identity and committed manifests. Candidate validation must identify its uncommitted patch accurately; it is not a committed release until the operator commits it. Windows core.autocrlf checkouts are normalized to committed LF text in that isolated directory before formatting checks. No @playwright/test import is used. If the machine cannot start Vitest parallel workers, run the complete frontend suite with `pnpm --filter @aevum/web exec vitest run --maxWorkers=1` and API suite with `pnpm --filter @aevum/api test`; no assertions are skipped.
