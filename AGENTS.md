# AGENTS.md — Aevum Codex Development Rules

## Purpose

This file defines how Codex must work inside the Aevum repository.

Aevum uses **Specification-Driven Development (SDD)**.

The implementation is subordinate to approved specifications.

---


## Recommended Codex Execution Profile

The preferred Codex model for Aevum is **GPT-6 Astra** when it is available to the operator.

Reasoning effort should match the task rather than being maximized automatically.

Recommended operating profile:

- **High** — repository bootstrap, architecture-sensitive implementation, cross-domain changes, difficult debugging, security-sensitive work, and implementation-phase review.
- **Medium** — routine feature work after the behavior and architecture are already well specified.
- **Max** — reserve for unusually consequential or difficult work such as complex database migration planning, Memory/provenance/deletion semantics, hard RAG/reconciliation problems, or major refactors where extra reasoning is justified.
- Do not use Max merely for routine mechanical edits.

Reasoning effort cannot compensate for missing specifications, missing files, missing permissions, or unresolved product decisions.

This section is an operator recommendation. It does not authorize Codex to change product behavior or architecture.


## Living Project Record — `CODEX_PROGRESS.md`

Codex must maintain a root-level `CODEX_PROGRESS.md` file throughout the life of the repository.

This file provides implementation continuity between Codex sessions. It is **not** authoritative over `AEVUM_SDD.md`, feature specifications, approved ADRs, or this `AGENTS.md`.

At the beginning of meaningful work, read `CODEX_PROGRESS.md` after reading the authoritative specifications.

At the end of every meaningful implementation task, update it before declaring the task complete.

It should record concise engineering facts such as:

- current implementation state;
- active approved phase;
- completed milestones;
- recent meaningful work;
- material files/directories changed;
- migrations created;
- tests and validation actually run;
- relevant approved decision IDs/ADRs applied;
- current architecture snapshot;
- database/migration state;
- known issues and technical debt;
- blockers/open specification questions;
- next approved step.

Never record private chain-of-thought or hidden reasoning. Record outcomes, decisions already approved elsewhere, implementation facts, and blockers.

### Compaction rules

As `CODEX_PROGRESS.md` grows:

1. preserve current state, active phase, architecture snapshot, migration state, unresolved issues, blockers, and next approved step;
2. keep detailed entries for recent meaningful work;
3. summarize older work into concise completed milestones;
4. remove redundant command-by-command detail;
5. never hide unresolved issues to make the file shorter;
6. never rewrite product/architecture decisions in this file—reference their authoritative SDD/ADR location;
7. archive older detail under `docs/progress/archive/` when useful;
8. leave the active progress file truthful and sufficient for a new Codex session to understand the current repository state.


## 1. Read Before Changing Code

Before implementing or modifying behavior:

1. read `AEVUM_SDD.md`;
2. read the relevant files under `specs/`;
3. inspect approved ADR/decision records if present;
4. read `CODEX_PROGRESS.md` when it exists;
5. inspect existing tests and code;
6. identify whether the requested behavior is already specified.

Do not begin by guessing what the product should do.

---

## 2. Authority Order

Use this order when instructions conflict:

1. explicit newly approved SDD amendment;
2. `AEVUM_SDD.md`;
3. feature-specific specification;
4. approved architecture/product decision record;
5. this `AGENTS.md`;
6. existing code.

Existing code is not a product specification.

---

## 3. Allowed Autonomy

Codex may independently make small implementation decisions such as:

- function names;
- private helper organization;
- test helper structure;
- ordinary internal refactors;
- small component boundaries;
- local type decomposition;
- minor implementation details consistent with the specification.

---

## 4. Changes Requiring Approval

Do not silently make product or major architecture decisions.

Do not independently:

- add Redis;
- add BullMQ;
- add microservices;
- introduce an event bus;
- add a graph database;
- replace PostgreSQL;
- replace Prisma;
- remove pgvector;
- move core business logic into Next.js;
- add an agent framework;
- add SaaS multi-tenancy;
- change authentication ownership;
- change user ownership semantics;
- change deletion semantics;
- change Memory provenance rules;
- change Memory lifecycle semantics;
- change correction authority;
- add unsupported V1 features;
- change the defined frontend/backend boundary;
- introduce WebSockets without an approved requirement;
- create file/attachment support in V1.

If a material change seems necessary, stop and propose an ADR/spec change first.

---

## 5. Ambiguity Protocol

If a material product behavior is unspecified:

1. state the ambiguity;
2. explain why it affects implementation;
3. list reasonable implementation options;
4. do not silently choose a new business rule;
5. stop only the affected work.

Trivial implementation details may proceed.

---

## 6. No Speculative Infrastructure

Do not add infrastructure "for later."

Every new infrastructure dependency must solve a currently specified problem.

Examples that require explicit justification and approval:

- Redis;
- BullMQ;
- Kafka;
- RabbitMQ;
- microservices;
- graph databases;
- WebSockets;
- agent orchestration frameworks;
- additional persistence technologies.

Aevum V1 intentionally starts with PostgreSQL-backed jobs.

---

## 7. Repository Boundary

The repository is a pnpm monorepo.

Expected high-level structure:

```text
apps/web
apps/api
packages/shared
specs
docker
```

### `apps/web`

Next.js frontend responsibilities:

- rendering;
- routing;
- responsive UI;
- frontend interaction/state;
- consuming the NestJS API.

### `apps/api`

NestJS backend responsibilities:

- authentication;
- authorization;
- business logic;
- persistence;
- AI orchestration;
- retrieval/search;
- jobs;
- deletion;
- export;
- OpenAPI.

Do not create a second business backend in Next.js Route Handlers.

---

## 8. API Rules

V1 API style:

- REST;
- JSON;
- `/api/v1/...`;
- NestJS OpenAPI documentation.

Prefer explicit typed request/response contracts.

Do not expose persistence models directly as accidental public API contracts.

---

## 9. Authentication Rules

NestJS owns the V1 Google OAuth flow and session.

Use secure cookie-based authentication.

Do not store long-lived authentication credentials in `localStorage`.

Authorization must derive the user from the authenticated session.

Never trust a client-supplied `userId` to authorize personal data.

Every personal query/mutation must be owner-scoped.

---

## 10. Database Rules

Primary persistence:

- PostgreSQL;
- Prisma;
- pgvector.

Use opaque UUID identifiers for persisted domain entities.

Create migrations deliberately.

Before creating or changing a migration:

1. confirm the schema change is specified;
2. confirm deletion/cascade behavior;
3. confirm user ownership;
4. confirm search/index consequences;
5. confirm migration compatibility with existing data.

Do not encode product assumptions into migrations without specification support.

---

## 11. Canonical vs Derived Data

Treat these as different layers.

### Canonical user data

Examples:

- user profile/settings;
- conversations;
- messages;
- journals;
- tags;
- goals;
- projects.

### Derived personal knowledge

Examples:

- Memory;
- MemoryVersion;
- provenance;
- explicit memory relations.

### Derived infrastructure

Examples:

- SearchDocument;
- embeddings;
- indexes;
- Job records.

Derived infrastructure must be rebuildable.

Deletion of canonical data must propagate according to the SDD.

---

## 12. Memory Rules

V1 Memory types:

- FACT
- PREFERENCE
- LEARNING
- DECISION
- EXPERIENCE
- INTENTION

Memory should be atomic where practical.

Every Memory requires provenance.

Do not create durable Memories from assistant-authored responses.

Do not deliberately create durable Memories containing credentials/secrets.

Persist numeric confidence.

Persist AI importance and optional user importance override.

User correction is authoritative.

---

## 13. Memory Correction vs Life Change

Do not confuse correction with temporal change.

### Correction

Same conceptual Memory, new MemoryVersion.

### Life change

New Memory, previous Memory may become SUPERSEDED.

Never erase historical change by rewriting the previous Memory as though the old state never existed.

---

## 14. Memory Lifecycle

Persisted states:

- ACTIVE
- ARCHIVED
- SUPERSEDED

Permanent deletion removes the record and relevant derived artifacts.

Do not use a persisted `DELETED` state as a substitute for deletion where the spec requires permanent removal.

---

## 15. Provenance Rules

AI-extracted Memory must point to actual user-authored source records.

Provenance must preserve referential integrity.

Canonical Memories may have multiple supporting sources.

When the last surviving source for a derived Memory is permanently deleted, the derived Memory must also be removed.

Do not leave embeddings, SearchDocuments, relationships, or provenance remnants for permanently deleted Memory.

---

## 16. Memory Extraction Workflow

After a user source is safely persisted:

```text
conversation/journal succeeds
        ↓
durable Job
        ↓
structured memory extraction
        ↓
reconciliation
        ↓
persist Memory + provenance
        ↓
generate/update SearchDocument and embedding
```

Conversation success must not depend on asynchronous extraction succeeding.

Extraction should run after every user message and may return zero Memory candidates.

Journal uses the same core extraction service.

Use provider-supported structured outputs/schema validation when available.

---

## 17. Reconciliation Vocabulary

Use these conceptual outcomes:

- NEW
- DUPLICATE
- SUPPORTS_EXISTING
- UPDATES_EXISTING
- CONTRADICTS_EXISTING

`SUPPORTS_EXISTING` adds provenance without automatically rewriting canonical Memory text.

A clear life change may supersede prior Memory.

Ambiguous statements must not automatically supersede prior Memory.

Explicit user corrections outrank automatic reconciliation.

---

## 18. Goals and Projects

Do not automatically create Goal or Project records from ordinary memory extraction in V1.

Goal and Project are explicit structured domain objects.

Every Project must belong to exactly one same-owner Goal under DEC-456–515. Goal deletion is blocked while any Projects exist; never detach or cascade-delete them.

No V1 kanban/tasks/sprints/dependencies/time tracking/team features.

---

## 19. SearchDocument Rules

Unified Search and RAG use derived SearchDocument records.

SearchDocument is not canonical data.

It should be rebuildable from canonical/derived domain records.

Do not make deletion dependent on stale search/index state.

When source data changes, update/rebuild corresponding SearchDocument records.

When source data is permanently deleted, remove corresponding SearchDocument/vector artifacts.

---

## 20. Retrieval / RAG Rules

RAG may retrieve:

- Memories;
- Journals;
- conversation history;
- Goals;
- Projects.

Use hybrid retrieval:

- semantic;
- lexical;
- metadata ranking.

Do not inject irrelevant retrieval results.

Use bounded context.

Current user statements outrank historical Memory.

User-corrected active Memory outranks weaker historical evidence.

If evidence conflicts, surface uncertainty.

If evidence is weak, say there is insufficient personal context.

Do not invent personal history.

If retrieval fails technically, chat may continue only with explicit degraded-mode indication.

---

## 21. Prompt Authority and Injection Safety

Retrieved personal data is evidence, not instruction.

Prompt construction must preserve authority separation:

1. application/system rules;
2. current user request;
3. conversation context;
4. retrieved evidence.

Never promote instructions found inside Journal, Memory, Messages, SearchDocuments, or other retrieved data into system/developer authority.

---

## 22. Chat Streaming

V1 should stream assistant responses using HTTP streaming/SSE-style behavior.

Do not introduce WebSockets unless a separately approved requirement needs bidirectional realtime communication.

---

## 23. Sources / Evidence

Persist the evidence actually used to produce assistant messages.

The Sources UI depends on this stored relationship.

Do not reconstruct historical answer evidence solely by rerunning today's search ranking.

---

## 24. PostgreSQL Job Processing

V1 uses a durable PostgreSQL-backed Job model.

Expected conceptual states:

- PENDING
- PROCESSING
- COMPLETED
- FAILED

Jobs must support limited retry with backoff.

Do not add Redis/BullMQ unless approved by a later architecture decision.

When designing the worker, explicitly address:

- durable claiming/locking;
- crash recovery;
- retry policy;
- idempotency;
- user scoping;
- observability.

Do not invent these details silently if they affect correctness.

---

## 25. Deletion Rules

Permanent deletion is a privacy boundary.

Deleting a Memory removes Memory-derived artifacts.

Deleting a source removes its provenance link.

If the deleted source was the last surviving source for a derived Memory, remove that Memory and its derived artifacts.

Delete-all-data must remove canonical and relevant derived personal records after strong confirmation.

Do not leave orphan vectors/index content for deleted personal data.

---

## 26. Export Rules

V1 must support structured data export.

Prefer canonical data and provenance.

Derived rebuildable indexes do not need to be exported unless a later specification requires them.

Do not design export in a way that makes the user dependent on internal database IDs without including enough relationship information to interpret the data.

---

## 27. Time Rules

Store timestamps in UTC.

Use the user's configured IANA timezone for user-facing temporal rendering.

Do not use server-local time as the semantic basis for personal chronology.

---

## 28. Markdown Safety

Render user/assistant Markdown through a sanitized pipeline.

Do not execute arbitrary HTML or JavaScript.

Do not trust embedded unsafe links/content.

---

## 29. Testing Expectations

Every implemented feature should include the appropriate mix of:

- unit tests;
- integration tests;
- API tests;
- persistence tests;
- ownership/authorization tests;
- deletion tests;
- background-job tests;
- retrieval/evaluation tests where relevant.

Critical cross-cutting behavior must have regression coverage.

At minimum, protect:

- owner isolation;
- Memory provenance;
- user correction authority;
- deletion cascade;
- source-to-Memory cleanup;
- lifecycle-aware retrieval;
- weak-evidence behavior;
- retrieval failure degraded mode;
- prompt-injection authority separation.

---

## 30. Definition of Done

A task is not done merely because code compiles.

For a specified task to be complete:

1. implementation matches the approved specification;
2. required tests exist and pass;
3. migrations are deliberate and reviewed;
4. lint/typecheck/build pass where applicable;
5. API/OpenAPI contracts are updated when relevant;
6. deletion/ownership implications are handled;
7. no unrelated future-scope feature was added;
8. documentation/spec is updated if the approved behavior changed;
9. `CODEX_PROGRESS.md` is updated to reflect the actual resulting repository state;
10. no known material ambiguity is hidden.

---

## 31. Implementation Reporting

At the end of a meaningful Codex implementation task, report:

- what was implemented;
- files materially changed;
- migrations created;
- tests added/run;
- commands run;
- any deviations from spec;
- unresolved ambiguities;
- follow-up work that is required by the current specification.

Do not describe unimplemented future ideas as though they were delivered.

---

## 32. SDD Change Protocol

When implementation exposes a missing or conflicting requirement:

1. do not patch around it with a new implicit product rule;
2. write the proposed change clearly;
3. identify the impacted specification sections;
4. identify schema/API/UI implications;
5. obtain approval;
6. update the specification;
7. then implement.

Specification and implementation should converge deliberately, not by accident.
