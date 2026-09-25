# Phase 3 — Memory Foundation

**Status:** Ready for Codex implementation planning  
**Depends on:** Phase 2 complete, committed, clean working tree

## Read First

- `AEVUM_SDD.md`
- `AGENTS.md`
- `CODEX_PROGRESS.md`
- `specs/decisions/phase-3-decisions.md`
- `specs/domains/memories.md`
- `specs/domains/memory-provenance.md`
- `specs/domains/jobs.md`
- `specs/architecture/memory-processing.md`
- `specs/prompts/memory-extraction-v1.md`
- `specs/features/memories-phase-3.md`
- existing Conversation/Message/API/database specifications

## Objective

Implement durable provenance-backed personal Memory extraction and management without embeddings/RAG.

## New Domain Scope

Expected conceptual models:

```text
Memory
MemoryVersion
MemoryProvenance
Job
```

Additional narrow indexes/checks/join structures may be proposed only when required for integrity.

Do not create MemoryCandidate product tables, embeddings, SearchDocument, vector retrieval indexes, generic graph/entity infrastructure, Redis, BullMQ, Journal, or later-phase domains.

## Triggering

A persisted User Message durably schedules `EXTRACT_MEMORIES`.

Memory processing does not depend on Assistant-generation success and never blocks Chat.

Scheduling must be idempotent.

## Job System

Implement PostgreSQL-backed Jobs with safe claiming, leases, crash recovery, configurable polling, bounded retry/backoff, and three total attempts by default.

Only enabled Phase 3 Job type is `EXTRACT_MEMORIES`.

Worker runs inside NestJS in V1.

## Extraction / Reconciliation

Implement `memory-extraction-v1` structured output, bounded interpretation context, candidate validation, and approved reconciliation outcomes.

No embeddings/vector search dependency.

Provider calls outside DB transactions.

Canonical writes use short transactions with source/state revalidation.

## Source Deletion

Deleting a source removes provenance. If no valid source survives, delete derived Memory and artifacts.

Pending/processing extraction may not recreate Memory from deleted content.

## APIs

Codex must propose exact Phase 3 REST endpoints during planning for:

- Memory list/detail/history;
- Add;
- correction;
- importance;
- archive/restore;
- delete;
- source processing status;
- Retry Memory Processing.

Preserve existing owner scoping, strict validation, Problem Details, request IDs, cursor pagination, concurrency, CSRF, and idempotency rules as applicable.

## UI

Implement basic Memories surface only. No semantic Search/RAG.

## Required Test Coverage

Cover at minimum:

- atomic initial Memory/version/provenance creation;
- immutable versions;
- correction/type/temporal versioning;
- importance without semantic version;
- archive/restore;
- genuine-life supersession;
- repeated historical state creates new Memory;
- permanent delete;
- no version delete;
- all three provenance origins;
- no Assistant provenance;
- supporting-source addition;
- source deletion with/without surviving provenance;
- zero candidates success;
- structured schema validation;
- no assistant-derived Memory;
- no secret credential Memory;
- no Goal/Project creation;
- all five reconciliation outcomes;
- user-created/corrected authority;
- Job idempotency/claim/lease/recovery/retry/exhaustion;
- source deletion before/during processing;
- concurrent reconciliation revalidation;
- Memories UI flows and failed-processing retry.

## Manual Smoke

Using non-sensitive test data:

- send messages producing zero/one/multiple Memories;
- verify Chat is not blocked;
- verify asynchronous appearance;
- verify provenance;
- Add Memory;
- correct/history;
- importance;
- archive/restore/delete;
- failed-processing retry where practical;
- source-deletion cascade.

## Completion Boundary

Update `CODEX_PROGRESS.md` with migrations, Job behavior, extraction/reconciliation config/prompt, APIs/UI, validation, and known limits.

Stop before embeddings/Search/RAG.
