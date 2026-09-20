# Codex Bootstrap Prompt — Aevum v0.1

You are starting the **Aevum** codebase from a greenfield repository.

Aevum uses **Specification-Driven Development (SDD)**.

Before making any code changes:

1. Read `AEVUM_SDD.md` completely.
2. Read `AGENTS.md` completely.
3. Treat those documents as authoritative.
4. Do not implement the entire product in one pass.
5. Do not silently make missing product or major architecture decisions.



## Recommended operator setup for this run

If available in your Codex environment, use:

```text
Model: GPT-6 Astra
Reasoning: High
```

Use higher effort only when the task genuinely requires it. Do not assume higher reasoning can replace missing requirements or permissions.

For routine future implementation after the relevant specification is settled, Medium may be sufficient. Reserve Max for unusually difficult or consequential architecture, migration, security, Memory/retrieval, or cross-domain work.


## Living implementation record

During Phase 0, create a root-level file named:

```text
CODEX_PROGRESS.md
```

This file is a **living implementation record** for Aevum. It is not a replacement for `AEVUM_SDD.md`, `AGENTS.md`, approved ADRs, Git history, or feature specifications. Its purpose is to preserve concise operational context about what Codex has actually done so that future Codex sessions can quickly understand the current implementation state.

Codex must create and maintain this file from the beginning of the project.

### Required structure

Initialize `CODEX_PROGRESS.md` with sections similar to:

```text
# Aevum — Codex Progress

## Current State
A concise description of what currently exists and what phase is active.

## Active Phase
The currently approved SDD implementation phase and its objective.

## Completed Work
A concise cumulative record of completed milestones/features.

## Recent Work
A chronological record of the most recent meaningful implementation sessions.

For each meaningful session include:
- date/time when available;
- task/phase;
- what was implemented;
- important files/directories changed;
- migrations created;
- tests/validation performed;
- result/status.

## Decisions Applied
References to relevant SDD decision IDs / ADRs that materially shaped the implementation.

Do not invent new decisions here.

## Current Architecture Snapshot
A short implementation-level description of the repository as it actually exists now.

## Database / Migration State
Current Prisma/migration state and any important schema notes.

## Validation Status
Most recent known status of:
- install;
- lint;
- typecheck;
- tests;
- build;
- Prisma validation/migrations;
- Docker/required services.

Never report a check as passing unless it was actually run successfully.

## Known Issues / Technical Debt
Known defects, temporary compromises, incomplete work, or intentionally deferred cleanup.

## Open Questions / Blockers
Unresolved specification or implementation questions.

## Next Approved Step
The next task/phase Codex is allowed to work on.
```

### Update rules

At the end of every meaningful implementation task, Codex must update `CODEX_PROGRESS.md` before declaring the task complete.

The file should describe **what actually happened**, not a speculative plan.

Do not copy full terminal logs, full diffs, or large code snippets into it.

Do not use it as hidden reasoning or a chain-of-thought record. Record concise engineering facts, actions, results, decisions already approved elsewhere, and unresolved blockers.

### Compaction / truncation rules

`CODEX_PROGRESS.md` is intended to remain useful as the project grows.

When it becomes long:

1. preserve `Current State`, `Active Phase`, `Decisions Applied`, `Current Architecture Snapshot`, `Database / Migration State`, `Known Issues`, `Open Questions`, and `Next Approved Step`;
2. keep detailed entries for the most recent meaningful work;
3. compress older implementation entries into concise milestone summaries under `Completed Work`;
4. remove redundant command-by-command details that no longer help future work;
5. never remove unresolved issues merely to shorten the file;
6. never remove or rewrite an approved product/architecture decision—reference the authoritative SDD/ADR instead;
7. never treat this progress file as the only record of schema migrations or architectural decisions;
8. never truncate in a way that makes the current repository state misleading.

If historical detail is still valuable but no longer belongs in the active progress file, move it into an archive such as:

```text
docs/progress/archive/
```

and leave a short reference in `CODEX_PROGRESS.md`.

### Startup rule for future Codex sessions

Future Codex work should read the following before implementation:

1. `AEVUM_SDD.md`;
2. `AGENTS.md`;
3. relevant files under `specs/`;
4. relevant ADRs;
5. `CODEX_PROGRESS.md`.

`CODEX_PROGRESS.md` provides implementation continuity, but specifications remain authoritative. Its ongoing maintenance is also required by `AGENTS.md`.


## Your first assignment

Implement **Phase 0 — Repository Foundation only**.

The goal of Phase 0 is to establish a clean, testable development foundation without prematurely implementing product features.

### Required Phase 0 outcomes

Create a pnpm monorepo with the intended high-level structure:

```text
apps/
  web/        # Next.js + TypeScript
  api/        # NestJS + TypeScript
packages/
  shared/
specs/
docker/
```

Set up:

- pnpm workspaces;
- Next.js web application;
- NestJS API application;
- shared TypeScript configuration where appropriate;
- consistent linting/formatting/typechecking scripts;
- baseline test commands;
- PostgreSQL + pgvector in Docker Compose;
- Prisma in the NestJS/backend side;
- environment example files with no real secrets;
- `/api/v1` API prefix;
- NestJS OpenAPI/Swagger foundation;
- a simple backend health endpoint;
- a simple frontend page that can confirm the API is reachable;
- root scripts for common development commands;
- a README section explaining local startup;
- a root-level `CODEX_PROGRESS.md` initialized and updated according to the living implementation record rules above.

### Constraints

Do not yet implement:

- full Google OAuth;
- conversations;
- memory extraction;
- LLM provider integration;
- RAG;
- SearchDocument indexing;
- Jobs processing;
- Journal;
- Goals;
- Projects;
- Timeline;
- export;
- deletion workflows;
- proactive AI;
- Redis;
- BullMQ;
- WebSockets;
- microservices;
- graph database;
- attachments.

You may create minimal placeholders/interfaces only when required to establish repository boundaries, but do not invent product behavior.

### Architecture rules

- NestJS is the authoritative business backend.
- Next.js must not become a second business backend.
- PostgreSQL is the primary persistence layer.
- Prisma is the ORM.
- pgvector must be available in the local database.
- REST + JSON is the V1 API style.
- API paths are versioned under `/api/v1`.
- Do not introduce additional infrastructure without an approved specification.

### Before coding

Produce a concise implementation plan covering:

1. repository structure;
2. packages to create;
3. Docker/PostgreSQL/pgvector setup;
4. Prisma setup;
5. API/OpenAPI setup;
6. frontend/API connectivity check;
7. root scripts;
8. validation commands.

If any material requirement is ambiguous, stop and ask before implementing that part.

### Approval gate

After presenting the Phase 0 implementation plan, **stop and wait for explicit developer approval before changing repository files or installing dependencies**.

Do not interpret the initial bootstrap request as approval to immediately implement the plan.

After approval, implement Phase 0 only. Do not proceed to Phase 1 unless explicitly instructed.

### Completion checks

Before declaring Phase 0 complete, run the relevant commands and report whether each passes:

- dependency install;
- lint;
- typecheck;
- unit tests;
- build;
- Prisma validation;
- Docker Compose configuration validation;
- API health check where practical.

Your final report must include:

- files/folders created;
- packages/dependencies added;
- commands run;
- validation results;
- any spec deviations;
- unresolved issues;
- exact commands the developer should run to start Aevum locally;
- confirmation that `CODEX_PROGRESS.md` was updated to reflect the actual completed state.

Do not proceed to Phase 1 unless explicitly instructed.
