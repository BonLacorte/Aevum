# Phase 6 — Goals & Projects

## Set 19 objective

Establish canonical, user-controlled Goal and Project domains before any later retrieval/Today/Search integration depends on them.

## Included

- Goal persistence/API/UI;
- Project persistence/API/UI;
- mandatory Project-under-Goal hierarchy;
- Goal target date;
- explicit Goal/Project lifecycle;
- Project reassignment;
- Goal deletion conflict while Projects exist;
- optimistic concurrency;
- idempotent creation;
- manual typed Memory↔Goal and Memory↔Project relations;
- responsive browser flows;
- deterministic automated and PostgreSQL integration coverage.

## Excluded

- SearchDocument indexing for Goal/Project;
- Chat RAG evidence from Goal/Project;
- unified Search UI;
- Today/Timeline integration;
- Tasks/todos/milestones/subgoals;
- numeric progress/priority/health;
- reminders/proactive behavior;
- agents/automations;
- automatic Goal/Project creation or mutation from AI;
- provider/OpenAI calls for this set.

## Migration expectations

Plan for additive schema work only. Preserve historical migrations and existing Phase 1–5 data. The implementation plan must identify exact models, constraints, same-owner foreign keys, indexes, idempotency interaction, and deletion/reassignment transaction behavior before implementation is authorized.

No existing database may be reset to make Set 19 pass.

## Validation gate

Implementation is complete only when:

- unit/frontend/PostgreSQL integration suites pass;
- all Phase 1–5 regressions remain green;
- fresh migration and populated Phase 5 upgrade paths pass;
- Prisma validation/status/drift checks pass;
- owner isolation and same-owner Goal/Project integrity are covered;
- project creation cannot produce a standalone Project;
- Project reassignment is atomic;
- Goal deletion is blocked while Projects exist;
- manual Memory relation link/unlink and deletion cleanup are covered;
- archived Project read-only behavior is covered;
- responsive browser verification covers desktop and mobile flows;
- `git diff --check` passes.

No live OpenAI smoke is required or authorized because Set 19 adds no provider behavior.

## Stop boundary

Stop after Set 19 canonical domains and UI. Do not begin Search/RAG/Today/Timeline integration or other Phase 6 sets without a new approved SDD gate.
