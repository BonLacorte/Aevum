# Codex Planning Prompt — Aevum Phase 7 / Set 21 Journal Domain & Capture Architecture

This is a **planning-only gate**.

Do **not** implement Set 21 yet.
Do **not** edit repository files.
Do **not** create a migration.
Do **not** install dependencies.
Do **not** make any real OpenAI/provider call.

## Read order

Read these repository materials in this order:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-7-set-21-decisions.md`
5. `specs/domains/journal.md`
6. `specs/architecture/journal-memory-provenance.md`
7. `specs/features/journal-ui.md`
8. `specs/phases/07-journal-domain-capture.md`
9. Relevant Phase 1–6 implementation, tests, migrations, and approved amendments.

Verify the Set 20 implementation commit and the Set 21 specification commit in Git history before proposing implementation work.

## Authority and ambiguity

Approved decisions DEC-576–635 are authoritative for Set 21.

Repository authority order remains:
approved amendment > root SDD > feature/domain spec > approved decision/ADR > AGENTS > existing code.

Do not silently resolve a material mismatch.

If implementation inspection reveals a material ambiguity:

1. state it;
2. explain impact;
3. give concrete options;
4. recommend one if useful;
5. stop only the affected work.

In particular, **do not invent**:

- the exact Unicode normalization algorithm for Journal-tag duplicate comparison if no repository convention already establishes it;
- a new Tag domain;
- new Journal lifecycle states;
- direct Journal Search/RAG integration;
- a second Job system;
- an alternate deletion/privacy policy;
- autosave or persistent local drafts.

## Required planning output

Produce a concrete implementation plan covering all of the following.

### 1. Repository baseline

Verify and report:

- current HEAD and working-tree state;
- Set 20 committed state;
- current migration count;
- current test counts from `CODEX_PROGRESS.md`;
- relevant existing Idempotency-Key, X-Resource-Version, cursor, UUID, owner-FK, UnitOfWork/user-lock, Problem Details, OpenAPI, Markdown, processing-status, Job-worker, and deletion conventions;
- any stale documentation that Set 21 would need to reconcile.

### 2. Exact Prisma/schema design

Propose the precise schema for:

- `JournalEntry`;
- `JournalEntryVersion`;
- exact current-version pointer/integrity strategy;
- user ownership;
- resource version;
- immutable version ordinal/identity;
- DATE handling;
- title/body storage;
- tag storage.

For tags, inspect whether PostgreSQL array, JSON, normalized child rows, or another existing repository-supported structure best satisfies:

- set semantics;
- preserved display spelling;
- normalized duplicate comparison;
- tag filtering;
- deletion;
- immutable version snapshots.

Do not choose merely for convenience. Explain database constraints, indexes, and Prisma limitations.

Propose exact CHECK constraints, unique constraints, restrictive/cascade behavior where approved, and same-owner composite FKs consistent with Aevum conventions.

### 3. Migration plan

Propose additive migration steps from the current Set 20 schema.

Address:

- fresh installs;
- populated Set 20 upgrade;
- current-version integrity;
- immutable-version constraints/triggers if needed;
- tag integrity/indexes;
- Job shape changes;
- MemoryProvenance source-shape changes;
- no provider/backfill activity;
- no historical migration rewrites.

State whether one additive migration is sufficient. If not, explain why that is required by existing repository behavior before implementation.

### 4. REST/OpenAPI contracts

Define exact endpoints and DTOs for:

- list/create/detail/update/delete;
- version history;
- historical version inspection if needed for the UI.

Address:

- Idempotency-Key;
- X-Resource-Version;
- strict unknown-field rejection;
- validation codes;
- owner-safe 404;
- list date-range filters;
- tag filters;
- cursor binding;
- response DTOs;
- processing state representation;
- no-op PATCH/Save semantics.

Verify actual repository pagination/default/max conventions rather than assuming.

### 5. Journal Save transaction semantics

Give step-by-step transaction plans for:

**Initial Save**

- entry + first version;
- idempotency receipt;
- Memory extraction Job scheduling.

**No-op edit Save**

- canonical comparison;
- no version/resource-version/Job mutation.

**Material edit**

- version creation/current swap;
- resource-version increment;
- older Journal provenance removal;
- orphaned Memory deletion using existing privacy-safe orchestration;
- stale Job handling;
- current-version extraction scheduling.

**Tags-only edit**

- new immutable Journal version;
- resource-version increment;
- no provenance removal;
- no extraction Job.

Explain lock ordering and race handling.

### 6. MemoryProvenance extension

Inspect the existing provenance model and propose exact typed Journal source fields/relationships.

Journal provenance must preserve:

- conceptual JournalEntry;
- exact JournalEntryVersion.

Address:

- same-owner integrity;
- uniqueness;
- source excerpts/evidence positions if existing provenance requires them;
- how Journal body offsets are interpreted;
- how title/date context may influence extraction without becoming false provenance;
- how last-source deletion checks include Journal provenance.

### 7. EXTRACT_MEMORIES Job extension

Inspect the current Job shape and worker.

Propose exact schema/checks/indexes and code changes so an extraction Job targets exactly one source:

- USER Message, or
- current JournalEntryVersion.

Address:

- pending coalescing;
- rapid consecutive edits;
- processing-source staleness;
- lease recovery;
- retries/manual Retry;
- attempt counters;
- cancellation/invalidation on edit/delete;
- source validation before provider call;
- source validation before commit;
- no real provider calls during automated tests.

### 8. Source correction and deletion races

Give explicit race analysis for:

- edit vs pending extraction;
- edit vs already-dispatched extraction;
- edit vs reconciliation persistence;
- delete vs pending extraction;
- delete vs already-dispatched extraction;
- material edit removing last support from a Memory;
- new Journal extraction recreating an equivalent Memory after old support was removed;
- multiple Memories supported by one old Journal version;
- a Memory supported by Journal plus Message;
- tags-only edit racing extraction.

No stale result may resurrect deleted/corrected source effects.

### 9. Frontend

Plan `/journal`:

- list;
- create;
- detail;
- edit;
- date input;
- manual tags;
- immutable history;
- permanent delete;
- processing state;
- Retry where allowed;
- dirty-navigation warning;
- stale-version handling;
- responsive/mobile behavior;
- safe Markdown.

Do not add server autosave or persistent local drafts.

### 10. Testing and migration validation

Specify unit/integration/frontend/browser tests for at least:

- owner isolation;
- strict validation;
- date/timezone default;
- multiple entries same date;
- optional title;
- body/tag Unicode bounds;
- tag normalization and duplicate behavior;
- Idempotency-Key;
- X-Resource-Version;
- no-op save;
- immutable versions;
- tags-only edit;
- material edit;
- provenance exact Journal version;
- stale-support cleanup;
- last-source Memory deletion;
- mixed Message+Journal support;
- rapid edit Job coalescing;
- stale provider result fencing;
- manual Retry;
- permanent deletion cleanup;
- no Journal SearchDocument/GenerationEvidence creation in Set 21;
- Phase 1–6 regressions;
- fresh install/populated Set 20 upgrade/repeat deploy/drift;
- desktop/mobile UI.

Use deterministic fake providers only.

### 11. Expected files/dependencies

List expected files/directories to change.

State whether any dependency is needed. Default expectation: **no new dependency**.

### 12. Material ambiguities

Call out all material ambiguities discovered during repository inspection.

At minimum verify whether these are fully determined by current code/specs:

- exact tag normalization algorithm;
- exact tag persistence representation;
- exact current Journal version integrity mechanism;
- whether version-history detail requires a dedicated endpoint;
- how existing MemoryProvenance evidence-offset fields generalize from Message to Journal body;
- whether stale pending Job rows should be terminally marked, coalesced, or physically removed under existing Job conventions.

Do not implement around unresolved material ambiguity.

### 13. Implementation order and stop boundary

Give an ordered implementation plan.

End by explicitly stating that implementation has not started and that no Set 22/later work is authorized.

## Hard boundaries

Set 21 must not add:

- Journal SearchDocument indexing;
- unified Search Journal results;
- Journal RAG/GenerationEvidence/Sources;
- Journal Today/Timeline integration;
- autosave;
- localStorage/IndexedDB persistent drafts;
- standalone Tag domain;
- AI-authored Journal entries;
- Journal templates/mood/streak/habit features;
- attachments/photos/files/voice/PDFs;
- Tasks;
- reminders;
- agents;
- automations;
- StoryOfMe;
- Redis/BullMQ/microservices/WebSockets;
- real provider calls.

Stop after the planning report and wait for explicit approval.
