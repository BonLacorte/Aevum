# Phase 6 / Set 20 — Retrieval, Search, Today and Timeline

Authority: DEC-516–575.

## Objective

Make canonical Goals and Projects discoverable across Aevum while preserving user ownership and authority. Add their derived SearchDocument projections, Chat RAG/Sources participation, unified Search, Today composition and a limited truthful Timeline.

## In scope

- GOAL/PROJECT SearchDocument source kinds with typed integrity.
- Goal/Project lexical and compatible semantic indexing.
- PERSONAL_CONTEXT eligibility and historical relevance rules.
- GenerationEvidence/Sources support for Goal/Project snapshots and resource-version fencing.
- Public owner-scoped unified Search over Memory/Goal/Project/Message.
- Derived Today with Active Goals, recent Projects and Quick Capture.
- Derived limited Timeline over creation/current lifecycle facts.
- Backfill/rebuild tooling extensions, migration validation, regression coverage and responsive browser verification.

## Out of scope

- Journal.
- Tasks, milestones, subgoals or checklists.
- AI mutation of Goal/Project state.
- Reminders, notifications, proactive suggestions, daily AI plans.
- Agents or automations.
- Search query LLM rewrite/reranking/summarization.
- Relationship-expanded retrieval or relation score boosts.
- Claim-level citations.
- Immutable full audit/event history.
- Any Set 21/later scope.

## Data/migration constraints

Prefer the smallest additive migration(s) needed to extend SearchDocument and GenerationEvidence with typed Goal/Project source relationships/constraints. Historical migrations must remain unchanged. Startup/migration must make no provider calls and perform no provider backfill.

## Validation boundary

At completion:

- all Phase 1–6/Set 19 regressions pass;
- owner isolation and same-owner constraints pass;
- Goal/Project indexing and stale-write fences pass;
- deletion removes derived index/evidence state without deleting completed Assistant prose;
- historical/current retrieval authority is tested;
- unified Search filters/pagination/privacy/degradation pass;
- Today ordering/date labels are deterministic and provider-free;
- Timeline never claims unsupported history;
- migration fresh-install and populated-upgrade validation pass;
- responsive desktop/mobile verification passes;
- no unapproved live provider smoke occurs.
