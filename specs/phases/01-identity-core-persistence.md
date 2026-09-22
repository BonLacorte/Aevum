# Phase 1 — Identity & Core Persistence

**Status:** Implementation approved, with the 2026-09-21 implementation amendment

**Depends on:** Phase 0 complete and clean

## Read Before Implementation

- `AEVUM_SDD.md`
- `AGENTS.md`
- `CODEX_PROGRESS.md`
- `specs/decisions/phase-1-decisions.md`
- `specs/architecture/authentication.md`
- `specs/architecture/database-conventions.md`
- `specs/architecture/api-conventions.md`
- `specs/domains/users.md`
- `specs/domains/conversations.md`

## Objective

Apply [the approved implementation amendment](../decisions/phase-1-implementation-amendment.md), including archive restoration, lastActivityAt, authoritative Message sequences, and retired idempotency keys.

Implement the authenticated ownership and core persistence foundation required before AI/Memory features.

Phase 1 establishes:

- User;
- AuthIdentity;
- Session;
- Google OIDC authentication;
- secure cookie session;
- CSRF;
- owner-scoped authorization;
- profile/timezone/locale;
- Conversation persistence;
- Message persistence;
- optimistic concurrency;
- idempotent durable creation;
- REST/OpenAPI conventions.

## Database Scope

Expected conceptual models:

```text
User
AuthIdentity
Session
Conversation
Message
IdempotencyRecord (or equivalent durable mechanism if required)
```

Narrow session/CSRF persistence may be introduced if it is an implementation detail consistent with approved auth architecture.

Do not create:

- Memory;
- MemoryVersion;
- SearchDocument;
- Journal;
- Goal;
- Project;
- Job;
- embeddings/vector domain records;
- agent/automation tables.

## User / Identity

Implement:

- UUIDv7 User identity;
- AuthIdentity with Google stable account ID;
- verified email;
- profile seeding rules;
- timezone;
- locale;
- ACTIVE/DISABLED status;
- version/revision;
- UTC timestamps.

## Sessions

Implement:

- opaque client token;
- persisted token hash only;
- multiple Sessions per User;
- sliding expiration;
- absolute max lifetime;
- revocation;
- token rotation;
- secure cookie behavior;
- configurable durations.

## Google OIDC

NestJS owns:

- login initiation;
- code + PKCE;
- state;
- nonce;
- callback validation;
- verified email;
- User/AuthIdentity creation/resolution;
- application Session creation.

No development bypass.

## CSRF

Implement session-bound CSRF protection plus Origin validation for state-changing authenticated requests.

## Authorization

Replace/extend the Phase 0 rejecting boundary with real session verification.

Requirements:

- current User derived from Session;
- never trust client userId;
- owner-scope personal operations;
- hidden ownership returns 404.

## Profile

Implement current-user read/update sufficient for:

- profile;
- timezone;
- locale.

Use strict validation and optimistic concurrency.

## Logout

Implement:

- current Session logout;
- logout all Sessions.

## Conversation Persistence

Implement:

- create Conversation;
- cursor-paginated list;
- get;
- rename/update;
- archive;
- permanent delete.

Conversation title may be null.

Do not implement AI title generation.

## Message Persistence

Implement:

- cursor-paginated Message list;
- USER Message creation with idempotency;
- permanent Message deletion.

Messages are immutable.

Do not expose public creation of arbitrary ASSISTANT Messages.

## Evidence

Do not implement the full assistant-evidence model until Memory/RAG domains are specified.

Do not design Message persistence in a way that prevents later evidence association.

## API Baseline

Implement:

- `/api/v1`;
- strict DTO validation;
- Problem Details errors;
- request IDs;
- cursor pagination;
- optimistic concurrency;
- Idempotency-Key;
- exact-origin CORS;
- generated OpenAPI.

## Development Host Change

Standardize browser-facing API URL to:

```text
http://localhost:3001
```

Update environment examples, CORS, frontend configuration, README, and tests.

## Recommended Phase 1 Endpoints

```text
GET    /api/v1/auth/google
GET    /api/v1/auth/google/callback
GET    /api/v1/auth/csrf
POST   /api/v1/auth/logout
POST   /api/v1/auth/logout-all

GET    /api/v1/users/me
PATCH  /api/v1/users/me

POST   /api/v1/conversations
GET    /api/v1/conversations
GET    /api/v1/conversations/:conversationId
PATCH  /api/v1/conversations/:conversationId
DELETE /api/v1/conversations/:conversationId

GET    /api/v1/conversations/:conversationId/messages
POST   /api/v1/conversations/:conversationId/messages
DELETE /api/v1/messages/:messageId
```

If an OAuth integration requires a materially different public route contract, Codex must raise it before implementation.

## Non-Goals

Do not implement:

- LLM provider;
- assistant generation;
- AI streaming;
- title generation;
- Memory;
- embeddings;
- semantic search;
- RAG;
- SearchDocument;
- Journal;
- Goals;
- Projects;
- Timeline;
- export;
- delete-all-data workflow;
- Job worker;
- Redis/BullMQ;
- WebSockets;
- attachments;
- StoryOfMe;
- agents/automations.

## Required Test Coverage

At minimum cover:

- verified Google identity creation/resolution;
- email change without duplicate User;
- unverified email rejection;
- state/nonce/PKCE failure;
- disabled-user behavior;
- raw session token not persisted;
- expiration/revocation/rotation;
- current logout and logout-all;
- multiple sessions;
- CSRF and Origin enforcement;
- owner isolation;
- 404 for hidden ownership;
- client userId cannot override session ownership;
- profile PATCH and stale-write 409;
- conversation CRUD/archive/delete;
- cursor pagination;
- message idempotency;
- deterministic Message ordering;
- immutable Message behavior;
- public client cannot create ASSISTANT role;
- Problem Details and requestId;
- strict DTO rejection;
- OpenAPI generation/contract behavior.

## Completion Validation

Run and report:

- install/frozen lockfile validation as appropriate;
- lint;
- format check;
- typecheck;
- unit tests;
- integration tests;
- build;
- Prisma validate/generate;
- migration create/review/deploy/status;
- database/Compose health;
- OpenAPI tests;
- auth/security tests;
- browser/API smoke tests where practical.

Before declaring Phase 1 complete:

- update `CODEX_PROGRESS.md`;
- report migrations/endpoints/tests;
- report actual validation results;
- identify approved deviations/blockers;
- stop without starting Phase 2.
