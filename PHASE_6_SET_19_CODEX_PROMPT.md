# Codex Planning Gate — Aevum Phase 6 / Set 19 Goals & Projects

You are working in the Aevum repository. Phase 5 is complete and committed. This prompt authorizes **planning only** for Phase 6 / Set 19. It does not authorize implementation.

## Required reading order

Read and obey, in repository precedence order:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-6-set-19-decisions.md`
5. `specs/domains/goals-projects.md`
6. `specs/architecture/goals-projects-lifecycle.md`
7. `specs/features/goals-projects-ui.md`
8. `specs/phases/06-goals-projects.md`
9. Relevant existing Phase 1–5 specs/ADRs/code for ownership, idempotency, resource versions, Problem Details, safe Markdown, Memory deletion/privacy orchestration, migrations, testing, and responsive UI conventions.

If any lower-precedence material conflicts with DEC-456–515, the approved Phase 6 Set 19 decisions win.

## Locked product rules

The most important non-negotiable rule is:

```text
Goal: 0..N Projects
Project: exactly 1 Goal
```

Therefore:

- `Project.goalId` is required/non-nullable;
- no standalone/orphan Project may exist;
- Project creation requires a valid same-owner Goal;
- Project reassignment is atomic between same-owner Goals;
- Goal deletion is blocked while Projects exist;
- never cascade-delete Projects from Goal deletion;
- never detach a Project by setting `goalId = null`;
- no automatic status propagation between Goal and Project.

Also preserve the explicit Set 19 exclusions: no SearchDocument/RAG integration, no Today/Timeline integration, no Tasks/Milestones/Subgoals, no AI Goal/Project mutation, no reminders/agents/automations, and no provider/OpenAI work.

## Planning task

Inspect the actual repository and produce a concrete implementation plan for Set 19. Do not edit implementation files, create migrations, install packages, run provider requests, or begin implementation.

The plan must cover:

- exact Prisma models/enums/relations/constraints/indexes;
- how same-owner Goal→Project and Memory relation integrity will be enforced in PostgreSQL/Prisma using patterns already established in Aevum;
- proposed additive migration(s) and fresh + populated Phase 5 upgrade validation;
- Goal and Project REST endpoints, DTOs, OpenAPI contracts, owner-safe lookup behavior, pagination/filter/sort contracts, and Problem Details codes;
- Idempotency-Key reuse for Goal/Project create and how receipts interact with permanent deletion under existing conventions;
- `X-Resource-Version` behavior for edit/status/reassignment/delete;
- exact Project reassignment transaction and race handling;
- exact Goal deletion transaction and race handling so a concurrent Project create/reassign cannot produce an invalid delete/orphan outcome;
- archived Project read-only behavior and the exact restore transition(s); if existing conventions do not determine this, identify it as a material ambiguity and stop that affected detail for approval;
- typed `MemoryGoalRelation` / `MemoryProjectRelation`, manual set-like endpoints, ownership, uniqueness, and deletion/privacy cleanup integration with existing Memory persistence;
- frontend routes/components/state/data-loading and responsive UX reusing established application patterns;
- test plan including unit, frontend, PostgreSQL integration, migration validation, concurrency/race tests, and Phase 1–5 regression impact;
- documentation/progress files that would be updated during implementation;
- expected changed/new files;
- confirmation that no new dependencies/infrastructure/provider calls are needed, or a material justification if repository inspection proves otherwise.

## Material ambiguity rule

You may make small implementation choices consistent with existing repository conventions. Do not silently make a new product/architecture decision.

For each material ambiguity, report:

1. the ambiguity;
2. why it matters;
3. the viable options and trade-offs;
4. your recommended option if useful;
5. which work must stop pending approval.

Do not implement around an unresolved material ambiguity.

## Required planning output

Return a structured plan with:

- repository baseline and relevant existing conventions discovered;
- schema/migration plan;
- API/concurrency/idempotency plan;
- lifecycle/deletion/reassignment plan;
- Memory relation/privacy plan;
- UI plan;
- validation/test plan;
- file-change map;
- risks/ambiguities;
- implementation order;
- explicit scope-stop statement.

Update `CODEX_PROGRESS.md` only if repository instructions explicitly require planning-only progress to be recorded; otherwise make no repository changes.

Stop after the plan. Wait for explicit approval before implementation.
