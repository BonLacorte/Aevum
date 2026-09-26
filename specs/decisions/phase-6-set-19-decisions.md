# Phase 6 / Set 19 Decisions — Goals & Projects Domain Architecture

Status: **Approved**

Authority: Aevum SDD. These decisions are **DEC-456–515**.

## Canonical domain and lifecycle

**DEC-456 — Set 19 boundary.** Set 19 implements canonical Goals, Projects, their relationship to each other, manual Memory relationships, CRUD APIs, and basic Goals/Projects UI. Search/RAG/Today/Timeline integration is deferred to a later Phase 6 decision set.

**DEC-457 — Goal meaning.** A Goal is a user-authored desired outcome or direction. It is not an AI-generated recommendation and is not merely a Project container.

**DEC-458 — Project meaning.** A Project is a user-authored organized body of work/action undertaken in service of exactly one Goal. A Project is not an independent top-level life object.

**DEC-459 — Ownership.** Every Goal and Project belongs to exactly one User. Ownership is derived from authenticated server context; client-supplied `userId` is never authoritative.

**DEC-460 — Goal canonical fields.** Goal contains: `id`, `userId`, `title`, `description`, `status`, optional `targetDate`, `statusChangedAt`, monotonic `version`, `createdAt`, and `updatedAt`.

**DEC-461 — Project canonical fields.** Project contains: `id`, `userId`, required non-null `goalId`, `title`, `description`, `status`, `statusChangedAt`, monotonic `version`, `createdAt`, and `updatedAt`.

**DEC-462 — Goal statuses.** Goal status is exactly `ACTIVE | COMPLETED | ABANDONED`.

**DEC-463 — Project statuses.** Project status is exactly `ACTIVE | PAUSED | COMPLETED | ARCHIVED`.

**DEC-464 — No hidden lifecycle states.** Set 19 does not add DRAFT, DELETED, CANCELLED, BLOCKED, ON_HOLD, or other hidden lifecycle states.

**DEC-465 — Goal target date.** `targetDate` is optional PostgreSQL `DATE`, not a timestamp. It expresses user-intended calendar-date precision only.

**DEC-466 — No Project target date.** Project has no target/due date in Set 19.

**DEC-467 — No automatic date behavior.** Reaching or passing a Goal target date never automatically mutates status, priority, reminders, or other state.

**DEC-468 — Explicit lifecycle changes.** Goal and Project status changes are explicit user actions. Goals may be reactivated from COMPLETED or ABANDONED. Projects may explicitly change among approved statuses subject to the ARCHIVED read-only rule in DEC-482.

**DEC-469 — Status timestamp.** `statusChangedAt` is server-controlled, initialized at creation, and updated only when status changes. Clients cannot set it directly.

**DEC-470 — No status-history tables.** Set 19 stores current status and the start time of that status only; it does not add GoalStatusHistory or ProjectStatusHistory.

## Mandatory Goal → Project hierarchy

**DEC-471 — Goal cardinality.** One Goal may have zero, one, or many Projects.

**DEC-472 — Project cardinality.** Every Project belongs to exactly one Goal.

**DEC-473 — No standalone Projects.** `Project.goalId` is required and non-nullable. Project creation without a valid same-owner Goal fails; no orphan/detached Project state is valid.

**DEC-474 — No status propagation.** Assigning/reassigning a Project does not synchronize Goal or Project statuses.

**DEC-475 — Goal completion does not complete Projects.** Completing or abandoning a Goal does not automatically complete, pause, archive, delete, or otherwise mutate its Projects.

**DEC-476 — Project completion does not complete Goal.** Completing all Projects under a Goal does not automatically complete the Goal.

**DEC-477 — Cross-status relationships are valid.** Projects may remain linked to COMPLETED or ABANDONED Goals. Aevum does not enforce artificial lifecycle consistency between parent and child.

**DEC-478 — Goal deletion is blocked while Projects exist.** A Goal with one or more Projects cannot be permanently deleted. The user must first reassign or permanently delete those Projects. Aevum must not cascade-delete Projects or detach them into invalid standalone state.

**DEC-479 — Project deletion preserves Goal.** Permanently deleting a Project never deletes or mutates its Goal except derived response counts.

**DEC-480 — Permanent deletion.** Goal and Project deletion is actual deletion, not a DELETED lifecycle value.

**DEC-481 — Goal has no archive state.** ABANDONED expresses user intent and is not an organizational archive mechanism.

**DEC-482 — Project ARCHIVED semantics.** ARCHIVED is organizational and reversible. An archived Project remains readable but is otherwise read-only until explicitly restored to a non-ARCHIVED status; permanent deletion remains allowed. If exact restore-transition UX is not already established by existing conventions, Codex must surface it in planning rather than invent hidden state.

## Memory relationships

**DEC-483 — Typed relation models.** Set 19 uses explicit `MemoryGoalRelation` and `MemoryProjectRelation` models, not generic polymorphic relation JSON/string tables.

**DEC-484 — One relation meaning.** The only Set 19 relation meaning is “related to.” No SUPPORTS, BLOCKS, CAUSED_BY, or other relation taxonomy is introduced.

**DEC-485 — Manual relations only.** Users explicitly link/unlink existing Memories to Goals and Projects. AI extraction/reconciliation does not create these rows in Set 19.

**DEC-486 — Relation integrity.** Relations are owner-scoped, typed, and unique for `(user, Memory, Goal)` or `(user, Memory, Project)`.

**DEC-487 — Many-to-many Memory relations.** A Memory may relate to multiple Goals/Projects; a Goal/Project may relate to multiple Memories.

**DEC-488 — Lifecycle does not remove relations.** Completing/abandoning Goals, pausing/completing/archiving Projects, or archiving Memory does not automatically delete relation rows.

**DEC-489 — Memory deletion cleanup.** Permanent Memory deletion removes its Goal/Project relation rows as part of privacy cleanup.

**DEC-490 — Goal/Project deletion cleanup.** Permanent Goal/Project deletion removes only corresponding relation rows; Memory remains untouched. Goal deletion still obeys DEC-478.

**DEC-491 — Set-like relation endpoints.** Relation operations are idempotent set membership operations conceptually using `PUT` and `DELETE` on `/api/v1/goals/:goalId/memories/:memoryId` and `/api/v1/projects/:projectId/memories/:memoryId`.

## Mutation, API, and validation semantics

**DEC-492 — Mutable operational records.** Goals and Projects are mutable canonical operational records and do not use immutable semantic version-history rows like MemoryVersion.

**DEC-493 — Optimistic concurrency.** Goal and Project use monotonic `version` plus the existing `X-Resource-Version` convention for PATCH/status/reassignment/destructive mutations.

**DEC-494 — Idempotent creation.** `POST /api/v1/goals` and `POST /api/v1/projects` use the existing Idempotency-Key semantics so network retries cannot duplicate canonical records.

**DEC-495 — Strict PATCH.** Goal/Project mutation DTOs reject unknown fields. Clients cannot mutate ownership, IDs, timestamps, resource version, or derived counts.

**DEC-496 — Delete concurrency.** Permanent DELETE requires current `X-Resource-Version`; stale deletion uses existing conflict semantics instead of deleting a newer user edit.

**DEC-497 — Text semantics.** Title is plain text. Description is user-authored Markdown/text rendered through the existing safe Markdown pipeline.

**DEC-498 — Text limits.** Title is 1–200 Unicode characters after trim. Description is 0–20,000 characters. Aevum does not silently summarize or truncate canonical text.

**DEC-499 — Empty description allowed.** Description may be empty; title may not.

**DEC-500 — Duplicate titles allowed.** Goal and Project titles are not unique per user.

**DEC-501 — No slugs.** UUIDv7 is canonical identity; no title-derived slugs are introduced.

**DEC-502 — Collection contract.** Goal/Project collections use the existing cursor-pagination response shape and existing default/max page-size conventions.

**DEC-503 — Goal default listing.** `GET /api/v1/goals` defaults to ACTIVE Goals ordered `targetDate ASC NULLS LAST`, then `updatedAt DESC`, then `id DESC`, with explicit status filters available.

**DEC-504 — Project default listing.** `GET /api/v1/projects` defaults to ACTIVE + PAUSED Projects ordered `updatedAt DESC`, then `id DESC`, with explicit Goal/status filters available.

**DEC-505 — Derived counts.** Project/memory relation counts may be batched/calculated for responses, but no canonical counter columns are added absent a demonstrated performance requirement.

## UI and AI boundary

**DEC-506 — Basic Goals/Projects UI.** Set 19 provides responsive list/create/detail/edit/status/delete flows, Goal target date, required Goal assignment for Project creation, Project reassignment, and manual Memory linking/unlinking.

**DEC-507 — No AI Goal/Project mutation.** Chat/RAG cannot automatically create, edit, complete, abandon, pause, archive, delete, or reassign Goals/Projects in Set 19.

**DEC-508 — Memory extraction remains separate.** Existing extraction/reconciliation remains prohibited from automatically creating Goals or Projects even when user text describes a goal/project. It may continue producing appropriate Memory such as INTENTION.

**DEC-509 — No Tasks/Milestones/Subgoals.** Set 19 does not introduce Task, Todo, Milestone, Subgoal, nested Goal, nested Project, dependency, blocker, checklist, or workflow models.

**DEC-510 — No numeric progress/priority.** No percentage-complete, scoring, AI priority, urgency, effort, health, or confidence fields are added.

**DEC-511 — No reminders/proactivity.** Goals/Projects do not trigger notifications, reminders, proactive suggestions, deadlines, calendars, or agents in Set 19.

**DEC-512 — No SearchDocument/RAG indexing yet.** Goal/Project records are canonical but do not enter SearchDocument, semantic/lexical retrieval, or Chat RAG in Set 19.

**DEC-513 — No Today/Timeline integration yet.** Set 19 does not silently change Today or Timeline. A later Phase 6 decision set specifies those integrations.

## Completion gate

**DEC-514 — Required validation.** Automated validation must cover owner isolation, strict DTOs, idempotent concurrent create, resource-version conflicts, lifecycle transitions, required valid Goal ownership on Project creation, atomic same-owner Project reassignment, Goal deletion conflict while Projects exist, Project deletion preservation of Goal, archived Project read-only behavior, Memory relation ownership/uniqueness/cleanup, pagination/filter/sort behavior, and Phase 1–5 regressions. Browser validation covers the approved responsive user flows. Real OpenAI/provider requests are neither required nor authorized for Set 19 because this set introduces no provider behavior.

**DEC-515 — Set 19 completion boundary.** Completion means Aevum has trustworthy canonical Goal and Project domains with mandatory Project-under-Goal hierarchy, user-controlled Memory relationships, and basic UI. It does not include AI planning, RAG authority, Today intelligence, unified Search, reminders, Tasks, or automation.
