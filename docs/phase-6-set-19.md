# Phase 6 / Set 19 — Goals and Projects

Set 19 adds canonical, user-controlled Goals and Projects at `/goals` and `/projects`. Every Project has exactly one same-owner Goal. Goals may have zero Projects. No AI/provider activity is involved.

## API contracts

All routes are under `/api/v1`, require an opaque authenticated session and derive ownership from it. Mutations require CSRF and an allowed Origin. Foreign/missing resources return owner-safe 404; client ownership and unknown fields are rejected. NestJS documents contracts at `/api/v1/docs` in development.

| Routes                                                     | Behavior                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /goals`, `GET /projects`                              | Cursor pages; configured default 20/max 100                                                 |
| `POST /goals`, `POST /projects`                            | Required Idempotency-Key; atomic canonical creation and receipt; 201                        |
| `GET /goals/:id`, `GET /projects/:id`                      | Canonical detail, derived relation counts; Project includes parent Goal summary             |
| `PATCH /goals/:id`, `PATCH /projects/:id`                  | Required X-Resource-Version; increment once; missing/invalid 422, stale 409 after ownership |
| `DELETE /goals/:id`, `DELETE /projects/:id`                | Required X-Resource-Version; permanent deletion; 204                                        |
| `GET /goals/:id/memories`, `GET /projects/:id/memories`    | All linked conceptual Memories using current activeVersion; linkedAt DESC, memoryId DESC    |
| `PUT /goals/:id/memories/:memoryId`, Project equivalent    | Ensure membership; empty body; 204                                                          |
| `DELETE /goals/:id/memories/:memoryId`, Project equivalent | Ensure absence; empty body; 204                                                             |

Titles are trimmed, 1–200 Unicode characters; descriptions are 0–20,000 characters, default empty. Goal targetDate is a nullable, strictly valid `YYYY-MM-DD` calendar date, with no timezone shift. Timestamps use UTC storage and profile timezone rendering.

Goal statuses: ACTIVE (default), COMPLETED, ABANDONED. Project statuses: ACTIVE (default), PAUSED, COMPLETED, ARCHIVED. Explicit create status is supported. Status changes update statusChangedAt; ordinary edits/reassignment do not. No status propagates to parent/children.

An archived Project accepts only permanent deletion or status-only restoration to ACTIVE, PAUSED or COMPLETED. Combined restoration/edit requests and manual relation changes fail with PROJECT_ARCHIVED. No previous-status field exists.

Goal list `status=active|completed|abandoned|all` defaults active, sorted targetDate ASC NULLS LAST, updatedAt DESC, id DESC. Project list `status=active-paused|active|paused|completed|archived|all` defaults active-paused, sorted updatedAt DESC, id DESC, with optional owned goalId filter. Cursors bind owner, collection and filters.

## Integrity and privacy

The additive `20260927000000_goals_projects` migration introduces Goal/Project enums and tables, typed Memory relation tables, same-owner composite restrictive foreign keys, pair uniqueness, text/version CHECKs, list indexes and Goal/Project references on creation receipts. Historical migrations are unchanged.

Mutations reuse the existing PostgreSQL user-lock transaction, session revalidation and bounded conflict retry. Ordered Goal row locks and restrictive foreign keys protect create/reassign/delete. Reassignment moves directly between owned non-null parents. GOAL_HAS_PROJECTS blocks Goal deletion while any Project references it, including archived Projects.

Project creation receipts retain both the created Project and original Goal. Reassignment never changes the receipt. Same-key/same-payload replay returns the original creation response while both references survive. Deleting either retires/scrubs the receipt, which returns 404 until its existing configured retention expires. Deleting an old Goal after reassignment has no effect on the surviving Project.

Memory relation sets need neither Idempotency-Key nor X-Resource-Version. They do not alter Goal/Project versions or Memory content, authority, version or reconciliation revision. Correction/archive/supersession preserve conceptual links. Manual or last-source Memory deletion removes links before Memory deletion, including links to archived Projects. Unsupported historical-version deletion preserves links to a surviving Memory. Goal/Project deletion removes only its own links and never deletes linked Memories.

## Validation

```text
pnpm prisma:validate
pnpm prisma:migrate:deploy
pnpm prisma:migrate:status
pnpm goals:validate-migrations
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm test:integration
pnpm search:evaluate
pnpm build
pnpm db:config
git diff --check
```

The migration harness creates uniquely named synthetic `_test` databases for fresh install and populated Phase 5 upgrade. It compares all original table columns/rows, including evidence, Messages, Memories, provenance, Jobs, indexes and receipts, then checks repeat deploy, drift, indexes and SQL constraints. It preserves existing databases and retains named validation databases for inspection.

Automated suites use fake providers. Browser validation uses a synthetic test account and disabled providers, covering desktop/mobile creation, dates, hierarchy, reassignment, lifecycle, links, deletion conflicts and confirmation. No new dependency or real-provider call is required.

## Scope boundary

No Goal/Project SearchDocument indexing, embeddings, Chat RAG/evidence, Today, Timeline, unified Search, Tasks, milestones, subgoals, AI mutation, reminders, agents or automations. No Set 20 work. Approved decisions: DEC-456–515 and [the implementation amendment](../specs/decisions/phase-6-set-19-implementation-amendment.md).
