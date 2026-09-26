# Goals & Projects Domain — Phase 6 / Set 19

## Purpose

Goals model user-authored desired outcomes or directions. Projects model organized bodies of work undertaken in service of exactly one Goal.

The domain is intentionally personal and user-controlled. It is canonical application truth, not AI-generated planning state.

## Canonical models

```text
Goal
- id: UUIDv7
- userId: UUIDv7
- title: string, 1..200 characters after trim
- description: string, 0..20000 characters
- status: ACTIVE | COMPLETED | ABANDONED
- targetDate: DATE | null
- statusChangedAt: timestamptz
- version: positive monotonic integer
- createdAt: timestamptz
- updatedAt: timestamptz

Project
- id: UUIDv7
- userId: UUIDv7
- goalId: UUIDv7, REQUIRED
- title: string, 1..200 characters after trim
- description: string, 0..20000 characters
- status: ACTIVE | PAUSED | COMPLETED | ARCHIVED
- statusChangedAt: timestamptz
- version: positive monotonic integer
- createdAt: timestamptz
- updatedAt: timestamptz
```

## Cardinality

```text
User 1 ─── 0..N Goal
Goal 1 ─── 0..N Project
Project N ─── exactly 1 Goal
```

A Goal can exist without Projects. A Project cannot exist without a Goal.

## Project reassignment

Project reassignment is an atomic canonical mutation from one same-owner Goal to another same-owner Goal. No intermediate detached state is permitted.

Reassignment:

- requires authenticated ownership of Project, current Goal, and destination Goal;
- requires current Project resource version;
- increments Project version and updates `updatedAt`;
- does not change status/statusChangedAt unless status is also explicitly changed by an allowed mutation contract;
- never mutates Goal status.

## Goal deletion rule

Permanent Goal deletion is allowed only when no Projects reference the Goal. If Projects exist, return a conflict with a stable application problem code such as `GOAL_HAS_PROJECTS`; the exact code must follow the repository's existing Problem Details naming conventions.

Aevum must not cascade-delete Projects and must not set `goalId` to null.

## Lifecycle

Goal lifecycle is explicit and user-controlled:

```text
ACTIVE <-> COMPLETED
ACTIVE <-> ABANDONED
COMPLETED <-> ABANDONED (explicit user action allowed)
```

No date/status automation exists.

Project lifecycle uses the approved statuses. ARCHIVED is organizational and makes the Project read-only except for permanent deletion and a status-only PATCH restoring it to ACTIVE, PAUSED or COMPLETED. No simultaneous title, description, reassignment or other edits are allowed. Restoration increments version exactly once and updates updatedAt and statusChangedAt, with no hidden previous status. See the [approved implementation amendment](../decisions/phase-6-set-19-implementation-amendment.md).

No lifecycle changes propagate across Goal/Project boundaries.

## Memory relations

```text
MemoryGoalRelation
- userId
- memoryId
- goalId
- createdAt

MemoryProjectRelation
- userId
- memoryId
- projectId
- createdAt
```

The relation means only “related to.” Composite ownership integrity and pair uniqueness are required.

Relations are manual user actions only. AI extraction/reconciliation does not create them.

PUT ensures membership and DELETE ensures absence. Both require ownership and CSRF; neither requires X-Resource-Version or Idempotency-Key or changes either resource's version, Memory revision/content/authority. Archived Projects reject manual link/unlink, but privacy cleanup remains permitted. Links remain attached to the conceptual Memory across correction and lifecycle changes.

## Deletion and privacy

- Memory deletion removes its relation rows.
- Project deletion removes its MemoryProjectRelation rows and preserves its Goal.
- Goal deletion removes its MemoryGoalRelation rows, but only after the no-Projects precondition succeeds.
- No deletion operation mutates unrelated Memory canonical content.

## Out of scope

No Tasks, todos, milestones, subgoals, nested Projects, progress percentages, priorities, reminders, agents, SearchDocument integration, RAG retrieval, Today/Timeline integration, or AI-owned mutations are part of this domain in Set 19.
