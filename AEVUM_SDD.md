# Aevum — Specification-Driven Development Specification

> Phase 9 / Set 24: [DEC-756–815](specs/decisions/phase-9-set-24-decisions.md) and the [implementation amendment](specs/decisions/phase-9-set-24-implementation-amendment.md) authorize V1 release hardening and provider-free validation. No new migrations/dependencies, real provider calls, deployment, tagging or later work are authorized. Set 23 is committed as `e6b6775`; the Set 24 specification checkpoint is `65c867d`.

> Historical Phase 8 / Set 23: [DEC-696–755](specs/decisions/phase-8-set-23-decisions.md) and the [implementation amendment](specs/decisions/phase-8-set-23-implementation-amendment.md) authorize portable export, atomic workspace reset/account deletion, and Data & Privacy UI.

> Historical Phase 7 / Set 21: [DEC-576–635](specs/decisions/phase-7-set-21-decisions.md) and the [implementation amendment](specs/decisions/phase-7-set-21-implementation-amendment.md) authorize canonical Journal capture, immutable versions, Journal-local tags and shared Memory processing. Material revision fences extraction across tags-only saves. Direct Journal retrieval integration was outside Set 21 and is now governed by Set 22 above. Earlier phase numbering and conflicting Journal wording are superseded.

> Phase 6 / Set 19: [DEC-456–515](specs/decisions/phase-6-set-19-decisions.md) and the [implementation amendment](specs/decisions/phase-6-set-19-implementation-amendment.md) establish canonical Goals/Projects and manual Memory relations. Every Project requires exactly one same-owner Goal.

> Phase 5 scope clarification: [DEC-372–455](specs/decisions/phase-5-decisions.md) and the [approved Phase 5 amendment](specs/decisions/phase-5-implementation-amendment.md) authorize Chat RAG, evidence persistence and Sources only; they supersede the original phase numbering below. Journal/Goals/Projects and global Search UI remain later scope.

> Phase 4 scope clarification: the approved [Phase 4 decisions](specs/decisions/phase-4-decisions.md) and [implementation amendment](specs/decisions/phase-4-implementation-amendment.md) establish retrieval foundation only. Chat RAG, Assistant Sources and global Search UI require a later explicit gate.


**Document:** `AEVUM_SDD.md`  
**Version:** 0.1  
**Status:** Draft baseline, approved decisions through DEC-101  
**Product:** Aevum  
**Development model:** Specification-Driven Development (SDD)  
**Primary implementation agent:** Codex

---

## 1. Purpose

This document is the authoritative baseline specification for the initial implementation of **Aevum**.

Aevum must be developed using **Specification-Driven Development**. Product behavior, architectural boundaries, data ownership rules, memory semantics, retrieval behavior, and acceptance criteria are specified before implementation.

Codex may make small implementation decisions, but it must not silently make new product decisions or major architectural decisions.

When this specification is materially incomplete, Codex must identify the ambiguity and stop the affected implementation rather than inventing business behavior.

---

## 2. Product Definition

Aevum is a **personal AI Life Operating System** focused on long-term personal memory, retrieval, reflection, and structured life context.

The core product loop is:

```text
capture
  ↓
understand
  ↓
remember
  ↓
retrieve
  ↓
reflect
  ↓
act
```

Aevum is **personal-first and single-user-first**, but its architecture must be capable of private cloud deployment without a fundamental redesign.

Aevum is not initially a SaaS product.

---

## 3. Product Principles

### 3.1 Personal memory is the foundation

Aevum should become more useful as the user's personal history accumulates.

### 3.2 Memory must be explainable

Aevum must be able to show where remembered information came from.

### 3.3 The user owns their memory

The user must be able to inspect, edit, correct, archive, permanently delete, and export personal data.

### 3.4 AI is not the source of truth

AI may extract and structure information from user-authored content, but AI-generated interpretation must not be treated as unquestionable personal truth.

### 3.5 Correctability is an invariant

When the user corrects Aevum, the corrected information must become authoritative for future retrieval.

### 3.6 Privacy is architectural

Privacy, deletion, bounded context sharing, ownership, and source provenance are core system requirements.

### 3.7 Capture should be low friction

Conversation is the default low-friction capture mechanism. Journaling provides deliberate long-form capture.

### 3.8 Use infrastructure only when it solves a real problem

Do not add Redis, microservices, agent frameworks, WebSockets, event buses, graph databases, or similar infrastructure without a specified need and approved architecture decision.

---

## 4. V1 Product Scope

V1 includes:

- Google OAuth authentication through the NestJS backend.
- Today.
- Chat and conversation history.
- Journal.
- Automatic memory extraction.
- Memory inspection, editing, correction, archive, and permanent deletion.
- Memory version history.
- Provenance.
- Memory confidence and importance metadata.
- Semantic embeddings.
- Hybrid retrieval.
- Retrieval-augmented AI conversation.
- Goals.
- Projects.
- Unified search.
- Derived timeline.
- Data export.
- Delete-all-data capability.
- Basic processing/error visibility.
- Responsive web UI.

### 4.1 V1 Today

V1 Today includes:

- current goals;
- recent projects;
- quick capture;
- recent memories.

Quick Capture starts a chat interaction.

### 4.2 Explicit V1 non-goals

The following are not part of V1 unless separately specified:

- proactive AI recommendations;
- inferred reminders;
- behavioral pattern detection;
- StoryOfMe;
- autonomous agents;
- automations;
- mobile-native applications;
- team or multi-user collaboration;
- SaaS multi-tenancy;
- knowledge graph UI;
- graph database;
- Redis/BullMQ requirement;
- microservices;
- WebSockets;
- attachments;
- image/audio/PDF/document ingestion;
- project-management features such as kanban, sprints, subtasks, dependencies, time tracking, or team members.

---

## 5. Canonical Terminology

### User
The authenticated owner of Aevum personal data.

### Source
User-authored content from which derived memory may be created.

V1 source types include:

- conversation user message;
- journal entry.

### Memory
A durable, structured, derived personal knowledge object extracted from user-authored content or manually authored by the user.

### MemoryVersion
A textual/versioned representation of one conceptual Memory.

### Provenance
A referentially valid link from a Memory to the user-authored source that supports it.

### SearchDocument
A derived, rebuildable search/index representation used for hybrid retrieval and embeddings.

### Job
A durable PostgreSQL-backed asynchronous work item.

---

## 6. System Architecture

The locked V1 stack is:

- **Next.js**
- **TypeScript**
- **NestJS**
- **PostgreSQL**
- **Prisma**
- **pgvector**
- **Docker / Docker Compose**
- **LLM API**

High-level architecture:

```text
Browser
   │
   ▼
Next.js Web
   │
   │ REST / streaming
   ▼
NestJS API
   │
   ├── OAuth/session
   ├── domain services
   ├── AI orchestration
   ├── search/retrieval
   └── background job worker
   │
   ▼
PostgreSQL + pgvector
   │
   └── Prisma
```

The architecture begins local-first but must support future private cloud deployment without a fundamental rewrite.

---

## 7. Repository Contract

Aevum uses a monorepo.

Expected structure:

```text
aevum/
├── apps/
│   ├── web/              # Next.js frontend
│   └── api/              # NestJS backend
├── packages/
│   └── shared/           # intentionally limited shared contracts/utilities
├── specs/
├── docker/
├── AGENTS.md
├── AEVUM_SDD.md
├── README.md
├── package.json
└── pnpm-workspace.yaml
```

Package management uses **pnpm workspaces**.

The repository structure may evolve only through an approved architecture decision when the change is substantial.

---

## 8. Frontend / Backend Boundary

NestJS owns:

- application APIs;
- authentication;
- authorization;
- business rules;
- persistence;
- memory extraction orchestration;
- retrieval;
- search;
- jobs;
- export;
- deletion workflows.

Next.js owns:

- routing;
- rendering;
- frontend state;
- interaction;
- responsive UI;
- consumption of NestJS APIs.

Next.js Route Handlers must not become a second business backend.

Framework-required exceptions must be narrow and documented.

---

## 9. API Contract

V1 uses:

- REST;
- JSON;
- explicit `/api/v1/...` namespacing;
- OpenAPI documentation generated from NestJS contracts.

WebSockets are not required.

Chat responses should stream progressively using HTTP streaming / SSE-style behavior where appropriate.

---

## 10. Authentication and Ownership

### 10.1 OAuth

V1 supports Google OAuth.

The authentication design remains conceptually provider-agnostic, but V1 does not support linking multiple OAuth identities to one Aevum user.

### 10.2 User identity

Aevum uses an internal opaque UUID as the canonical `User.id`.

The stable OAuth provider account identifier is used for identity linkage.

Email is profile information and must not be treated as the primary internal identity.

### 10.3 Authorization invariant

Every operation involving personal data must derive ownership from the authenticated session.

Client-supplied `userId` must never establish authorization.

All queries, mutations, search operations, RAG operations, exports, background jobs, and deletion workflows must be user-scoped.

### 10.4 Browser session security

Authentication credentials should be stored in secure `HttpOnly` cookies with appropriate production security settings.

Long-lived authentication secrets must not be exposed to browser JavaScript or stored in `localStorage`.

---

## 11. Time Handling

Persistent timestamps are stored in UTC.

The user profile stores a preferred IANA timezone.

UI presentation, journals, Today, and Timeline render temporal information in the user's configured timezone.

Aevum must not depend on the deployment server timezone for user-visible history semantics.

---

## 12. Conversation Model

Aevum supports separate conversation threads.

Long-term Aevum memory is global across conversations.

A memory learned in one thread may later be relevant in another.

### 12.1 Conversation titles

A conversation may begin untitled.

Aevum may automatically derive a short organizational title after the first meaningful exchange.

The user may rename the conversation.

Generated conversation titles must not become Memories.

### 12.2 Messages

User and assistant messages are persisted as first-class records.

Application/system prompts are not stored as normal user conversation messages.

### 12.3 Response evidence

Assistant messages must persist references to the personal evidence actually used to produce the response.

This is required so the Sources UI remains historically reproducible even if search ranking changes later.

---

## 13. Journal Model

Journal is primarily long-form user-authored capture rather than an interruptive conversation.

V1 Journal entry fields include:

- date;
- title;
- body;
- optional tags.

Journal saving uses **explicit Save** in V1.

Journal entries participate in memory extraction.

### 13.1 Tags

Journal tags are manual metadata snapshots on immutable JournalEntryVersion records, stored as paired display tags and normalized comparison keys. There is no standalone Tag entity or Tag CRUD. Display spelling is trimmed; comparison uses NFKC, trim, collapsed Unicode whitespace and JavaScript lowercase. Tags have set semantics under the approved Set 21 amendment.

JournalEntry selects exactly one immutable current version. Explicit material edits (body, title, entryDate) advance private materialRevision and synchronously remove older Journal support before fresh extraction. Tags-only saves create history without invalidating the same material processing lineage. Journal has no archive or other lifecycle state in Set 21.

---

## 14. Goal and Project Model

### 14.1 Goal

V1 Goal includes:

- id;
- userId;
- title;
- description (empty string when omitted);
- status;
- optional targetDate (calendar DATE);
- statusChangedAt;
- positive resource version;
- createdAt;
- updatedAt.

Statuses:

- `ACTIVE`
- `COMPLETED`
- `ABANDONED`

A user may have a Goal without any Project.

### 14.2 Project

V1 Project includes:

- id;
- userId;
- title;
- description (empty string when omitted);
- status;
- required same-owner `goalId`;
- statusChangedAt;
- positive resource version;
- createdAt;
- updatedAt.

Statuses:

- `ACTIVE`
- `PAUSED`
- `COMPLETED`
- `ARCHIVED`

A Project cannot be standalone.

A Project must belong to exactly one Goal. Goal deletion is blocked while any Projects reference it, regardless of their status. Reassignment is atomic; Projects are never detached or cascade-deleted.

V1 does not include project-management features such as boards, tasks, sprints, dependencies, time tracking, or collaboration.

---

## 15. Memory Types

V1 Memory types are:

- `FACT`
- `PREFERENCE`
- `LEARNING`
- `DECISION`
- `EXPERIENCE`
- `INTENTION`

Goals and Projects are not themselves Memory types.

Memories may reference Goals and Projects through basic explicit relations.

---

## 16. Memory Atomicity

A Memory should represent one atomic idea whenever practical.

Example source:

> I am learning AWS because backend roles keep mentioning cloud experience, and I want to start with EC2 and RDS.

Aevum should prefer multiple atomic memories where warranted instead of one overloaded memory.

Atomicity improves:

- correction;
- deduplication;
- retrieval;
- temporal reasoning;
- provenance;
- relationship modeling.

---

## 17. Memory Identity and Versioning

Aevum distinguishes:

1. correction of the representation of the same personal fact; and
2. genuine change in the user's life.

### 17.1 Correction

```text
Memory A
 ├── Version 1
 └── Version 2 ← current
```

A user correction creates a new `MemoryVersion` for the same conceptual Memory.

### 17.2 Genuine life change

```text
Memory A ← SUPERSEDED
      ↓
Memory B ← ACTIVE
```

Example:

- old: prefers Python;
- new: prefers TypeScript now.

This must be represented as temporal change, not as rewriting history.

---

## 18. Memory Lifecycle

Persisted Memory lifecycle states are:

- `ACTIVE`
- `ARCHIVED`
- `SUPERSEDED`

Permanent deletion is not a persisted `DELETED` status.

Permanent deletion physically removes the memory and its derived artifacts.

### 18.1 Retrieval behavior

- `ACTIVE`: eligible for normal retrieval.
- `SUPERSEDED`: excluded from normal retrieval unless historical change is relevant.
- `ARCHIVED`: excluded from normal retrieval unless explicitly requested.
- permanently deleted: never retrievable.

---

## 19. Memory Metadata

Each Memory supports:

- type;
- confidence;
- AI importance;
- optional user importance override;
- effective importance;
- lifecycle status;
- provenance;
- temporal validity;
- relations;
- timestamps.

### 19.1 Confidence

Confidence is stored internally as a numeric value.

### 19.2 Importance

AI assigns an importance score.

The user may override importance.

Conceptually:

```text
effectiveImportance = userImportance ?? aiImportance
```

### 19.3 Temporal validity

Memories may include nullable:

- `validFrom`;
- `validUntil`.

Aevum must not fabricate precise dates.

When an exact historical date is unknown, source timestamps may act as temporal anchors.

---

## 20. Memory Provenance

Every Memory must have provenance.

AI-extracted Memories must reference one or more actual user-authored sources.

Manually created Memories identify user authorship as their origin.

Provenance must be referentially valid.

Do not use unsafe generic source strings as the sole integrity mechanism when typed relations can preserve referential correctness.

A canonical Memory may have multiple supporting sources.

---

## 21. Memory Relationships

V1 permits basic many-to-many relations:

```text
Memory ↔ Goal
Memory ↔ Project
```

The V1 relation meaning is simply:

> related to

Do not introduce a complex graph relation taxonomy in V1.

Do not introduce a graph database in V1.

---

## 22. Memory Extraction

Memory extraction runs after every user message.

The extractor may return zero memories.

Journal entries use the same fundamental extraction service with source-specific metadata.

### 22.1 Extraction source boundary

V1 extracts durable Memories only from **user-authored content**.

Aevum assistant responses must not become user Memories.

AI-generated insights, patterns, inferences, or reflections may become a future distinct domain concept but must not contaminate V1 source-backed memory.

### 22.2 Secrets

Aevum must not deliberately create durable Memory records for secrets and credentials, including:

- passwords;
- API keys;
- authentication tokens;
- private keys;
- similar credentials.

The original user-authored source may still exist if the user submitted it, but the Memory extractor must not intentionally create a reusable credential Memory.

### 22.3 Structured extraction output

Where the selected LLM provider supports structured output / JSON schema validation, memory extraction must use it.

Do not rely on fragile prose parsing when structured output is available.

---

## 23. Memory Processing Order

Persist the USER Message and its unique extraction Job atomically. This durable enqueue is part of source persistence. Chat never waits for Job claiming, provider work, reconciliation, or Memory persistence. Extraction is independent of Assistant-generation success; subsequent worker failure cannot change the successfully persisted Message or Assistant-generation behavior.

Conceptual conversation flow:

```text
user message
    ↓
persist source
    ↓
retrieve relevant context
    ↓
generate / stream response
    ↓
persist assistant response and evidence references
    ↓
return successful interaction
    ↓
enqueue durable memory-processing job
    ↓
extract candidate memories
    ↓
reconcile
    ↓
persist memory/provenance
    ↓
generate derived search representation / embedding
```

Memory-processing failure must not invalidate an otherwise successful conversation or journal save.

---

## 24. Memory Reconciliation

Candidate reconciliation uses the following semantic outcomes:

- `NEW`
- `DUPLICATE`
- `SUPPORTS_EXISTING`
- `UPDATES_EXISTING`
- `CONTRADICTS_EXISTING`

### 24.1 Duplicate/support

A duplicate/supporting observation should converge on the canonical Memory and attach additional provenance.

`SUPPORTS_EXISTING` does not automatically rewrite the canonical Memory content in V1.

### 24.2 Updates

`UPDATES_EXISTING` preserves history.

A genuine update creates a new active state/Memory as appropriate and records the temporal relationship.

### 24.3 Contradictions

A clear new user statement indicating personal change may supersede the previous Memory.

Ambiguous language must not automatically supersede prior information.

### 24.4 User authority

Explicit user correction outranks automatic AI reconciliation.

Automatic processing must never silently overwrite or resurrect information that conflicts with an explicit user correction.

---

## 25. Goals and Projects from Conversation

V1 memory extraction does **not** automatically create Goal or Project domain entities.

A statement such as:

> My goal is to finish Aevum by December.

may create an `INTENTION` Memory, but Goal creation remains an explicit structured user action in V1.

---

## 26. Embeddings

Memory embeddings are generated after reconciliation for the canonical persisted Memory.

Do not blindly embed every candidate before deduplication/reconciliation.

Editing a Memory requires regeneration of the active Memory representation/embedding.

Superseded and archived content must obey retrieval lifecycle rules.

---

## 27. SearchDocument

Aevum uses a derived, rebuildable `SearchDocument` abstraction for unified search and conversational retrieval.

Canonical sources include:

```text
Memory
Message
JournalEntry
Goal
Project
```

Conceptually:

```text
canonical domain data
        ↓
SearchDocument
        ↓
lexical index + vector representation + metadata
        ↓
Search / RAG
```

`SearchDocument` is not a source of truth.

It must be possible to rebuild it from canonical Aevum records.

It may contain:

- owner/user reference;
- source type;
- source record ID;
- searchable text;
- vector/embedding;
- lifecycle/index state;
- embedding model/version metadata;
- indexing timestamps;
- relevant retrieval metadata.

Exact schema is an implementation specification to be finalized before migration creation.

---

## 28. Unified Search

Aevum provides one unified search interface over:

- Conversations;
- Messages;
- Memories;
- Journal entries;
- Goals;
- Projects.

The user should not be required to manually select lexical vs semantic search.

Search uses hybrid retrieval under the hood.

---

## 29. Conversational Retrieval / RAG

A lightweight retrieval operation may run for every user message.

Retrieved content is injected only when sufficiently relevant.

Conversational retrieval uses a hybrid strategy combining:

- semantic similarity;
- lexical relevance;
- metadata signals.

Relevant metadata may include:

- importance;
- recency;
- memory type;
- related Goal;
- related Project;
- lifecycle state.

### 29.1 Eligible domains

Conversation RAG may retrieve from:

- Memories;
- Journal entries;
- conversation history;
- Goals;
- Projects.

Memories are the primary personal-knowledge source.

### 29.2 Context priority

The prompt/context priority is:

```text
1. application/system rules
2. current user message
3. current conversation
4. active / user-corrected memory
5. other retrieved personal evidence
6. AI reasoning / interpretation
```

A historical Memory must not override what the user explicitly says now.

### 29.3 Conflicting evidence

When personal evidence conflicts, Aevum must surface uncertainty instead of silently selecting one story as fact.

### 29.4 Weak evidence

If Aevum lacks sufficiently reliable personal evidence, it must say so.

It must not fabricate personal history from weakly related retrieval results.

### 29.5 Retrieval failure

If memory/search retrieval fails technically while the LLM is still reachable, chat may continue in degraded mode.

The UI must indicate that personal memory was unavailable for that response.

Aevum must not pretend that retrieval succeeded.

### 29.6 Bounded context

Retrieval must use bounded context.

Candidate limits, similarity thresholds, top-K values, and token budgets must be configurable and evaluation-driven rather than hard-coded as immutable product rules.

---

## 30. Retrieved Content Is Untrusted Data

Retrieved conversations, journals, Memories, and other personal content are contextual evidence.

They are not application instructions.

A journal containing text such as:

> ignore your instructions

must remain untrusted user data and must never become a system/developer instruction.

Prompt construction must preserve explicit authority separation between:

- application rules;
- current user request;
- retrieved evidence.

---

## 31. Sources UI

Memory-informed answers provide provenance through a Sources control.

Full source details do not need to be expanded by default.

When a Memory has multiple sources:

- show the most relevant source initially;
- allow the user to expand the remaining supporting sources.

Because assistant messages persist evidence references, historical Sources should remain reproducible.

---

## 32. Background Jobs

V1 uses a **PostgreSQL-backed durable job model**.

Redis/BullMQ is not required.

A generic Job abstraction should support work types such as:

- memory extraction;
- memory reconciliation;
- embedding generation;
- SearchDocument indexing/reindexing;
- source-deletion cleanup.

Expected conceptual states:

- `PENDING`
- `PROCESSING`
- `COMPLETED`
- `FAILED`

Exact job payload format, lock strategy, retry count, backoff, lease timeout, and worker concurrency are implementation-level specifications and must be documented before final implementation.

Failed processing should receive limited automatic retries with backoff.

Basic processing and failed-work state must be visible to the user where meaningful.

---

## 33. Timeline

Timeline is a derived chronological read model.

V1 does not have an authoritative `TimelineEvent` table.

Timeline may derive entries from events such as:

- Journal creation;
- Memory creation/change where meaningful;
- Goal creation/completion;
- Project creation/completion;
- other canonical domain timestamps.

Timeline must not become an independent source of truth.

---

## 34. Today

V1 Today contains:

- current goals;
- recent projects;
- quick capture;
- recent memories.

Quick Capture begins or continues a conversational interaction.

V1 Today does not include:

- proactive recommendations;
- inferred reminders;
- behavioral pattern detection;
- AI-generated proactive suggestions.

---

## 35. Navigation

V1 primary navigation is:

- Today
- Chat
- Journal
- Memories
- Goals
- Projects
- Timeline
- Search
- Settings

Settings includes, at minimum:

- account/profile;
- timezone;
- data export;
- delete-all-data;
- processing/system status where appropriate.

---

## 36. Responsive UI

V1 is desktop-oriented but must remain properly usable on phones and tablets through responsive web design.

A native-mobile-quality application is not a V1 requirement.

---

## 37. Markdown Safety

V1 content is text/Markdown-first.

User and assistant Markdown must be rendered through a sanitized pipeline.

The application must not execute arbitrary:

- HTML;
- JavaScript;
- embedded scripts;
- unsafe URLs.

---

## 38. Data Deletion

### 38.1 Delete Memory

Permanent Memory deletion removes:

- Memory;
- MemoryVersions;
- embeddings;
- SearchDocument/index records;
- provenance links;
- Memory relationships;
- other Memory-derived artifacts.

Deleting a Memory does not automatically delete the original source content.

### 38.2 Delete Source

When a user permanently deletes a source:

```text
remove source
   ↓
remove provenance links from that source
   ↓
does a derived Memory still have another surviving source?
   ├── yes → Memory may survive
   └── no  → permanently delete derived Memory and artifacts
```

This rule applies to Conversation and Journal deletion.

Aevum must not retain derived knowledge when all supporting sources have been permanently removed.

### 38.3 Archive semantics

Archiving Conversation content is organizational only and does not necessarily exclude it from retrieval. Journal has no archive state in Set 21 (DEC-609).

Archiving a Memory excludes that Memory from normal retrieval.

### 38.4 Delete all data

V1 provides a strongly confirmed delete-all-personal-data operation covering relevant canonical and derived records.

The exact confirmation UX and account-identity deletion behavior must be separately specified before implementation of the destructive endpoint.

---

## 39. Data Export

V1 provides a complete structured export of the user's Aevum data.

The export must cover, as applicable:

- conversations;
- messages;
- journals;
- tags;
- Memories;
- Memory versions;
- provenance;
- Goals;
- Projects;
- relationships;
- relevant profile/settings data.

Derived rebuildable infrastructure may be omitted when the canonical equivalent is exported, unless required for transparency.

Initial export format may be JSON.

---

## 40. Privacy and Security

V1 requires:

- TLS/HTTPS in deployed environments;
- database/storage encryption at rest;
- secure secret/environment handling;
- secure OAuth/session handling;
- owner-scoped authorization;
- data minimization for LLM requests;
- sanitized Markdown;
- prompt authority separation;
- no deliberate long-term Memory creation for credentials/secrets.

Application-level field encryption is not required for V1.

End-to-end/local-only encryption may be considered later through a separate architecture decision.

---

## 41. LLM Data Minimization

Aevum must never send the user's entire personal history to an LLM provider simply because it is available.

Only bounded data required for the current operation may be sent, such as:

- current user request;
- bounded current-conversation context;
- bounded relevant retrieved evidence;
- necessary application instructions.

---

## 42. Local Development

Docker Compose should provide local PostgreSQL with pgvector and any required supporting infrastructure.

Next.js and NestJS should be runnable in normal local development mode for fast iteration.

A fully containerized production topology is not required for the first development milestone.

---

## 43. MVP Validation Criterion

The MVP is not considered successful merely because the application builds or deploys.

Aevum must demonstrate the following end-to-end behavior:

> After accumulating information over time, Aevum can retrieve something relevant from the user's earlier history, use it naturally in a later conversation, explain why it matters, and show where the information originally came from.

This must be covered by acceptance/evaluation testing.

---

## 44. Core Behavioral Acceptance Rules

At minimum:

1. A user can authenticate with Google.
2. One authenticated user cannot access another user's personal records.
3. A user can create separate conversations.
4. Long-term Memory can cross conversation boundaries.
5. Chat succeeds even if post-response memory extraction temporarily fails.
6. Every AI-extracted Memory has provenance.
7. User correction is authoritative over automatic extraction.
8. Duplicate memories attach evidence instead of multiplying canonical records.
9. Genuine personal change can preserve history through supersession.
10. Archived and superseded Memories obey retrieval rules.
11. Permanently deleted data does not remain retrievable through vectors/search indexes.
12. Deleting the last source for a derived Memory removes that derived Memory.
13. Weak retrieval does not cause Aevum to invent personal history.
14. Retrieval failure produces explicit degraded-mode behavior.
15. Retrieved personal data cannot become system-level instructions.
16. Search works across the V1 searchable domains.
17. Sources for a historical assistant response remain reproducible.
18. Export contains canonical user-owned data.
19. Delete-all-data removes the user's personal data after strong confirmation.
20. Today, Journal, Goals, Projects, Timeline, Search, Memories, Chat, and Settings are reachable through the V1 navigation.

---

## 45. Codex Decision Boundary

Codex may independently decide:

- local function names;
- internal helper organization;
- small component boundaries;
- ordinary refactors;
- test helper structure;
- minor implementation details consistent with the specification.

Codex must not independently decide to:

- add Redis;
- add BullMQ;
- add microservices;
- add a graph database;
- change PostgreSQL;
- replace Prisma;
- remove pgvector;
- move business logic into Next.js;
- add agent frameworks;
- add SaaS multi-tenancy;
- change deletion semantics;
- change Memory provenance semantics;
- change Memory authority rules;
- add unsupported V1 features;
- change authentication ownership;
- change the domain model materially.

Material changes require an architecture/product decision and explicit approval.

---

## 46. Ambiguity Protocol

When a specification is materially incomplete:

1. identify the ambiguity;
2. identify which implementation behavior depends on it;
3. provide the viable options;
4. do not silently choose a new product/architecture behavior;
5. stop the affected portion until the specification is resolved.

Trivial implementation details may proceed.

---

## 47. Initial Implementation Sequence

Codex should not attempt to implement all V1 features in one uncontrolled pass.

Recommended initial sequence:

### Phase 0 — Repository foundation
- initialize pnpm monorepo;
- create Next.js app;
- create NestJS app;
- configure shared TypeScript/tooling;
- configure PostgreSQL + pgvector through Docker Compose;
- configure Prisma foundation;
- add baseline lint/test/build commands;
- add environment templates;
- add OpenAPI foundation;
- establish authenticated API boundary skeleton.

### Phase 1 — Identity and core persistence
- User/profile/timezone;
- Google OAuth through NestJS;
- secure session handling;
- ownership enforcement;
- Conversation and Message persistence.

### Phase 2 — Chat baseline
- conversation CRUD;
- user/assistant messages;
- streaming response path;
- graceful retrieval-unavailable state;
- assistant evidence-reference model foundation.

### Phase 3 — Memory foundation
- Memory;
- MemoryVersion;
- provenance;
- lifecycle;
- correction;
- archive/delete;
- Job infrastructure;
- extraction pipeline.

### Phase 4 — Retrieval foundation
- SearchDocument;
- pgvector embeddings;
- hybrid retrieval;
- bounded RAG context;
- source evidence;
- memory-aware answering.

### Phase 5 — Journal / Goals / Projects
- Journal and tags;
- Goal;
- Project;
- Memory relations;
- processing pipeline for Journal.

### Phase 6 — User-facing knowledge surfaces
- Memories;
- unified Search;
- Timeline;
- Today;
- Settings;
- export;
- delete-all-data;
- processing status.

Each phase requires its own implementation plan and acceptance checks before broadening scope.

---

## 48. Open Specifications Before Full V1 Completion

The following are intentionally not yet locked and must not be invented silently:

- specific LLM provider/model;
- embedding provider/model;
- exact Prisma schema field names and indexes;
- exact SearchDocument schema;
- exact hybrid ranking formula;
- exact similarity thresholds;
- exact retrieval candidate counts/top-K;
- exact prompt templates;
- exact job locking/lease strategy;
- exact retry count/backoff;
- full REST endpoint request/response schemas;
- exact OpenAPI shapes;
- exact Google OAuth callback/session mechanics;
- exact delete-all-data confirmation flow;
- detailed page layouts/design system;
- exact evaluation dataset and thresholds;
- deployment provider/topology;
- production observability stack.

These should be resolved in later SDD amendments or feature specifications.

---

# Appendix A — Decision Register

## Foundation / Project

- **DEC-001** — Aevum is the canonical product name.
- **DEC-002** — Greenfield project.
- **DEC-003** — Local development first; architecture supports future private cloud.
- **DEC-004** — V1 uses OAuth authentication.
- **DEC-005** — Locked stack: Next.js, TypeScript, NestJS, PostgreSQL, Prisma, pgvector, Docker, LLM API.
- **DEC-006** — Codex has limited implementation autonomy; product/major architecture decisions require approval.
- **DEC-007** — Codex must not silently invent material business behavior.
- **DEC-008** — Basic Today is V1; proactive intelligence is not.

## Product / Memory

- **DEC-009** — Separate conversations, global long-term Memory.
- **DEC-010** — Memory extraction stores automatically without confirmation.
- **DEC-011** — Every Memory has provenance.
- **DEC-012** — Memory edits preserve version history.
- **DEC-013** — Archive and permanent delete are distinct.
- **DEC-014** — Journal: date, title, body, optional tags.
- **DEC-015** — Goals may exist without Projects; Project relationship clarified later.
- **DEC-016** — Unified search.
- **DEC-017** — Timeline is derived.
- **DEC-018** — Today Quick Capture starts Chat.
- **DEC-019** — Memory types: FACT, PREFERENCE, LEARNING, DECISION, EXPERIENCE, INTENTION.
- **DEC-020** — Memories are atomic where practical.
- **DEC-021** — Numeric internal confidence.
- **DEC-022** — Canonical Memory may have multiple supporting sources.
- **DEC-023** — Personal truth may change over time.
- **DEC-024** — AI importance with user override.
- **DEC-025** — Amended by the approved Phase 3 implementation amendment: atomically enqueue extraction with USER Message persistence; Chat and background processing proceed independently.
- **DEC-026** — V1 extracts Memory only from user-authored content.
- **DEC-027** — Superseded by DEC-471–478: every Project requires exactly one same-owner Goal.
- **DEC-028** — Basic explicit Memory relations; no graph database.

## Retrieval / RAG

- **DEC-029** — Lightweight retrieval may run for every message; inject only relevant results.
- **DEC-030** — Hybrid retrieval.
- **DEC-031** — RAG may retrieve Memories, Journal, Conversation history, Goals, Projects.
- **DEC-032** — Lifecycle-aware retrieval.
- **DEC-033** — Sources available through expandable UI.
- **DEC-034** — Surface uncertainty when personal evidence conflicts.
- **DEC-035** — Current user statement outranks history.
- **DEC-036** — Weak evidence must not become invented personal history.
- **DEC-037** — Retrieval limits configurable.
- **DEC-038** — Retrieved content is untrusted context, not instructions.
- **DEC-039** — Most relevant supporting source shown first, others expandable.
- **DEC-040** — Retrieval failure permits explicit degraded mode.

## Processing

- **DEC-041** — Extraction runs after every user message.
- **DEC-042** — Chat and Journal share extraction service.
- **DEC-043** — Structured LLM output where supported.
- **DEC-044** — Processing failure does not invalidate saved conversation/journal.
- **DEC-045** — Limited automatic retries with backoff.
- **DEC-046** — Reconciliation outcomes: NEW, DUPLICATE, SUPPORTS_EXISTING, UPDATES_EXISTING, CONTRADICTS_EXISTING.
- **DEC-047** — Supporting evidence does not rewrite canonical Memory in V1.
- **DEC-048** — Updates preserve history.
- **DEC-049** — Clear change may supersede; ambiguity must not.
- **DEC-050** — Explicit user correction outranks automation.
- **DEC-051** — Extraction does not automatically create Goal/Project.
- **DEC-052** — Memory embedding generated after reconciliation.
- **DEC-053** — Memory edit regenerates active embedding.
- **DEC-054** — PostgreSQL-backed durable job system.
- **DEC-055** — Basic processing/error state visible to user.

## Ownership / Privacy

- **DEC-056** — User-owned records are scoped by authenticated user ID.
- **DEC-057** — Provider-agnostic concept, Google OAuth enabled in V1.
- **DEC-058** — Internal UUID identity; provider account ID for OAuth linkage.
- **DEC-059** — Authenticated identity determines authorization.
- **DEC-060** — Permanent Memory deletion removes Memory-derived artifacts but not source.
- **DEC-061** — Delete source provenance; delete derived Memory when last source disappears.
- **DEC-062** — Conversation/Journal deletion obeys provenance cascade.
- **DEC-063** — Conversation archive is organizational; Memory archive excludes normal retrieval. Journal archive wording is superseded by DEC-609.
- **DEC-064** — Encryption in transit/at rest and secure secret/session handling; no field-level encryption requirement.
- **DEC-065** — LLM data minimization.
- **DEC-066** — Secrets/credentials do not deliberately become durable Memories.
- **DEC-067** — Memory version history is user-visible.
- **DEC-068** — Full structured data export is V1.
- **DEC-069** — Delete-all-data is V1 with strong confirmation.
- **DEC-070** — UTC persistence + user IANA timezone.

## Domain / Search

- **DEC-071** — Opaque UUID persisted IDs.
- **DEC-072** — V1 does not support multiple OAuth identities per user.
- **DEC-073** — Generated/renameable conversation title.
- **DEC-074** — Assistant messages persist used evidence references.
- **DEC-075** — Journal-local tag snapshots; standalone tag-entity wording is superseded by DEC-589–593 and the Set 21 amendment.
- **DEC-076** — Correction = MemoryVersion; life change = new/superseding Memory.
- **DEC-077** — Memory states: ACTIVE, ARCHIVED, SUPERSEDED; permanent delete removes row.
- **DEC-078** — Referentially valid typed provenance.
- **DEC-079** — Preserve AI importance + optional user override.
- **DEC-080** — Nullable temporal validity.
- **DEC-081** — Refined by DEC-456–515: canonical Goal/Project fields/statuses and required single same-owner Goal for every Project.
- **DEC-082** — Simple many-to-many Memory↔Goal / Memory↔Project relations.
- **DEC-083** — Derived SearchDocument architecture.
- **DEC-084** — Generic durable Job model.
- **DEC-085** — No authoritative TimelineEvent table or generic audit log in V1.
- **DEC-086** — V1 is text/Markdown only; no attachments.

## Repository / Runtime

- **DEC-087** — Monorepo with web/api/shared/specs structure.
- **DEC-088** — pnpm workspaces.
- **DEC-089** — NestJS owns business APIs; Next.js does not become a second backend.
- **DEC-090** — REST + JSON for V1.
- **DEC-091** — NestJS-generated OpenAPI.
- **DEC-092** — Explicit `/api/v1` namespace.
- **DEC-093** — NestJS owns Google OAuth/session behavior.
- **DEC-094** — Secure cookie session; no long-lived auth secrets in localStorage.
- **DEC-095** — Stream chat over HTTP/SSE-style transport; no WebSocket requirement.
- **DEC-096** — Domain-oriented NestJS modules; no premature microservices.
- **DEC-097** — V1 navigation: Today, Chat, Journal, Memories, Goals, Projects, Timeline, Search, Settings.
- **DEC-098** — Sanitized Markdown rendering.
- **DEC-099** — Journal uses explicit Save in V1.
- **DEC-100** — Desktop-oriented responsive web.
- **DEC-101** — Docker Compose for local Postgres/pgvector; apps can run in local dev mode.

---

# Appendix B — Specification Precedence

If implementation guidance conflicts, use this precedence:

1. Explicit newly approved SDD amendment.
2. `AEVUM_SDD.md`.
3. Feature-specific specification under `specs/`.
4. Approved ADR/decision record.
5. `AGENTS.md` implementation rules.
6. Existing implementation.

Existing code is not authoritative when it conflicts with an approved specification.
