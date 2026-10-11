# V1 Release Hardening Architecture — Phase 9 / Set 24

## Purpose

Set 24 hardens the completed V1 application for release readiness without adding a new product domain.

It must establish and validate:

- production configuration contracts;
- security headers/cookies/origin/proxy posture;
- truthful liveness/readiness;
- graceful startup/shutdown;
- metadata-only operational logging;
- backup/restore and migration runbooks;
- boundedness/performance evidence;
- accessibility/responsive acceptance;
- reproducible dependency/build verification;
- security/dependency review;
- authoritative V1 acceptance evidence.

## Working-tree constraint

The user currently has intentional uncommitted `package.json` and `pnpm-lock.yaml` changes adding local Playwright tooling.

These are user-owned local changes. Set 24 must not stage, revert, rewrite, or depend on them. Reproducibility validation must use the committed tree in a safe separate worktree/checkout.

## Production topology

Supported V1 topology:

- Next.js web;
- NestJS API;
- PostgreSQL + pgvector;
- trusted HTTPS reverse proxy/load balancer.

No Redis, BullMQ, new microservice split, hosted telemetry, or app-managed TLS termination.

## Configuration

Planning must derive the actual production environment/config inventory from code and classify:

- required/optional;
- secret/non-secret;
- dev/test/prod;
- default;
- validation;
- fail-open/fail-closed;
- browser/server exposure.

Production must fail closed for unsafe mandatory security configuration.

## HTTP/security

Audit both API and web runtime:

- Origin/CORS;
- cookie security;
- CSP;
- frame protection;
- referrer policy;
- permissions policy;
- no-sniff;
- authenticated/private cache behavior;
- HSTS ownership at the TLS edge;
- trusted proxy behavior;
- Set 23 export form-CSRF exception.

## Health

Liveness: process alive, no AI-provider dependency.

Readiness: production config valid, PostgreSQL usable, local resources initialized; no OpenAI/Google reachability dependency.

## Lifecycle

Startup:

- validate config;
- initialize local pools/workers;
- no migrations;
- no backfills;
- no provider calls.

Shutdown:

- stop accepting/claiming new work;
- terminate/drain bounded requests truthfully;
- stop workers;
- close DB/export pools;
- exit within documented bound.

Chat/export streams must never fabricate completion on shutdown.

## Logging

Metadata only. No user content/search text/evidence/export bytes/tokens/secrets.

Safe request IDs provide correlation.

No new external telemetry service.

## Backup/restore

No backup service.

Set 24 documents and executes a PostgreSQL backup→restore drill using disposable databases, preserving pgvector, migrations/schema, canonical data, and representative derived state.

## Performance/boundedness

No public SLA.

Inspect hot paths for:

- pagination/bounds;
- indexes;
- N+1/materialization risk;
- query plans where useful;
- stream/backpressure bounds.

## Accessibility/responsive

Formal automated browser gate: current Chromium desktop and narrow mobile viewport.

Target WCAG 2.2 AA principles on core V1 flows.

## Reproducibility

Validate committed HEAD with a frozen-lockfile install/build in a separate safe checkout/worktree. The user's local Playwright edits must not influence the result.

## Security hygiene

Use existing/local tools unless approval is requested:

- dependency audit;
- tracked-secret pattern checks;
- built-asset credential scan;
- rendering-safety checks.

Do not auto-upgrade dependencies.
