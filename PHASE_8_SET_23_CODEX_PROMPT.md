# Codex Planning Prompt — Aevum Phase 8 / Set 23 Export, Reset & Account Deletion

This is a **planning-only gate**.

Do not implement Set 23 yet. Do not edit repository files. Do not create migrations. Do not install dependencies. Do not call any real provider. Do not begin Set 24.

## Read order

Read `AEVUM_SDD.md`, `AGENTS.md`, `CODEX_PROGRESS.md`, then the Set 23 decision/architecture/domain/feature/phase specs, then relevant Phase 1–7 implementation, migrations, tests, privacy/deletion helpers, session/auth logic, streaming conventions, OpenAPI, idempotency, worker fences, and UI patterns.

Verify current HEAD, Set 22 spec/implementation commits, clean working tree, migration count, and latest test counts.

## Authority

Approved decisions DEC-696–755 are authoritative. Do not silently invent export persistence/jobs, import/restore, delayed deletion, provider deletion calls, tombstones, a new auth system, a schema migration, or a new dependency. If migration/dependency is materially necessary, stop affected work and request approval.

## Required planning report

### 1. Baseline

Report HEAD/working tree, Set 22 commits, migration count, test counts, all current Prisma models/tables, session/auth deletion behavior, per-user lock/UoW conventions, deletion helpers, GenerationAttempt/GenerationEvidence cleanup, Job/lease/finalization fences, idempotency behavior, HTTP streaming primitives, and stale docs.

### 2. Complete data inventory

Produce an exhaustive table for **every current Prisma model/table** with: model/table, owner relationship, canonical/derived/operational/auth classification, Export include/exclude, Workspace reset delete/preserve, Account deletion delete/preserve, dependency order, privacy notes. Derive this from current schema/migrations, not memory.

### 3. Export contract

Propose exact API method/endpoint and OpenAPI contract. Address CSRF/Origin, response headers, filename, content type, no-store, pre-stream vs post-stream errors, disconnect behavior, browser download UX. Define exact NDJSON record schemas for manifest, account/profile, identity metadata, Conversation, Message, JournalEntry, JournalEntryVersion, Goal, Project, Memory, MemoryVersion, MemoryProvenance, MemoryGoalRelation, MemoryProjectRelation, GenerationEvidence/Sources, completion marker.

### 4. Export ordering

Specify fixed record-type order and deterministic per-type ordering. Define UTC/date-only serialization and relationship references. No import assumptions.

### 5. Snapshot/streaming implementation

Design one PostgreSQL `REPEATABLE READ, READ ONLY` snapshot with bounded paging, backpressure, cancellation, pool impact, and transaction lifetime. If current Prisma/pg APIs make true streaming snapshot impractical, stop and present options rather than weakening the decision.

### 6. Export privacy/exclusions

List every sensitive field excluded: sessions/token hashes, CSRF/auth material, OAuth transient state, secrets, GenerationAttempt internals, Jobs, IdempotencyRecords, SearchDocument/vector state, prompts/raw provider metadata, logs, deleted content. Explain safe GenerationEvidence inclusion.

### 7. Workspace reset transaction

Propose exact delete order for every user-owned table under per-user lock in one transaction. Remove all IdempotencyRecords and Sessions. Preserve User/AuthIdentity/profile. No provider calls. Explain set-based deletion invariants.

### 8. Pre-commit zero verification

Define exact owner-scoped zero assertions for every reset-deletable table. Do not persist a deletion tombstone.

### 9. Account deletion transaction

Propose exact workspace cleanup → sessions → AuthIdentity → User/profile order in one transaction, satisfying restrictive FKs.

### 10. Session barrier and concurrent clients

Analyze reset/delete against multiple sessions, already-authenticated concurrent requests, session revalidation, and whether any mutation path fails to take the per-user lock. Escalate uncovered paths.

### 11. Worker/provider races

Analyze active Chat generation, extraction/reconciliation, reindex, embedding, lease recovery, final persistence, retries, and cancellation. No stale result may recreate data.

### 12. Destructive-action replay/idempotency

Inspect existing Idempotency-Key conventions. Decide whether reset/account deletion use Idempotency-Key without leaving forbidden tombstones. If not, explain safe network-retry semantics.

### 13. Reset UX

Plan Data & Privacy UI, export, reset phrase confirmation, sign-out, client-state clearing, stale/error handling, and re-login to the same empty account.

### 14. Account deletion UX

Plan typed phrase + verified-email confirmation, no pseudo-reauth claim, signed-out result, re-registration behavior, and no Google revocation.

### 15. Re-registration

Inspect first-login/AuthIdentity code and prove same verified Google subject can later create a new User UUID and empty workspace.

### 16. Testing

Specify deterministic unit/API/integration/frontend/browser tests for export coverage/exclusions/snapshot consistency/disconnect, reset table deletion/profile preservation/all-session revocation/rollback/races, account deletion/re-registration, CSRF/Origin, stale workers, and complete Phase 1–Set 22 regressions. Provider-free only.

### 17. Migration/dependency assessment

Explicitly state whether Set 23 requires zero migration and zero new dependency. If not, stop for approval.

### 18. Expected files

List expected changed/new files.

### 19. Material ambiguities

At minimum inspect: streaming snapshot feasibility, destructive-action idempotency without tombstones, all mutation paths locking/session revalidation, exact GenerationEvidence export projection, restrictive User/AuthIdentity deletion, IdempotencyRecord deletion vs in-flight commits, cookie clearing, exact zero-verification inventory, and browser download without persistent artifact.

### 20. Ordered implementation plan

Give implementation and validation order. End explicitly: implementation has not started; no real provider calls are authorized; no Set 24/later work is authorized. Stop after planning report.
