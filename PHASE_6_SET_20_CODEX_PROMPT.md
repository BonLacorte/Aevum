# Codex Planning Gate — Aevum Phase 6 / Set 20

You are planning **only**. Do not implement anything yet.

## Read first

Read and obey, in precedence order:

1. approved amendments/decision documents;
2. `AEVUM_SDD.md`;
3. Set 20 specs below;
4. relevant architecture/domain/feature specs;
5. `AGENTS.md`;
6. current implementation.

Required Set 20 files:

- `specs/decisions/phase-6-set-20-decisions.md`
- `specs/architecture/goals-projects-retrieval.md`
- `specs/domains/unified-search.md`
- `specs/features/today.md`
- `specs/features/timeline.md`
- `specs/phases/06-set-20-retrieval-search-today-timeline.md`

Also inspect the committed Set 19 implementation and all Phase 4/5 retrieval/evidence code before planning.

## Baseline

The expected baseline is the committed Set 19 implementation after `32c1ad4`, with every Project belonging to exactly one same-owner Goal. Verify repository state rather than assuming it.

## Planning objective

Return a concrete implementation plan for DEC-516–575 covering:

- exact SearchDocument schema changes for GOAL/PROJECT, including typed same-owner constraints and source-shape CHECKs;
- exact GenerationEvidence extension for Goal/Project provenance and resource-version fencing;
- reindex/embedding scheduling from Goal/Project mutation paths without provider work inside transactions;
- explicit backfill/rebuild behavior for existing Goals/Projects, with embeddings still disabled by default;
- retrieval eligibility/ranking/historical labeling and authority interaction with Memory/Message;
- evidence serialization, exact-text/hash semantics, staleness/reprepare/final-fence behavior and source deletion privacy;
- Sources API/UI changes including changed-since-response behavior;
- unified Search endpoint, DTO/filter/cursor design, result ranking/degradation/privacy and responsive UI;
- Today API/UI composition, ordering, target-date labels and no-provider guarantee;
- Timeline API/UI derivation and how duplicate creation/current-status entries are handled truthfully;
- migrations, OpenAPI/shared contracts, tests, migration harnesses and expected file changes;
- explicit confirmation that no Search LLM layer, AI mutations, Tasks, reminders, agents, automations or later-set work are added.

## Constraints

- Do not install dependencies.
- Do not modify repository files during planning.
- Do not run migrations/tests/provider calls unless strictly needed for read-only planning inspection; prefer no execution.
- Do not make any real OpenAI/provider calls. None are authorized.
- Do not begin implementation.
- Do not invent material product/architecture decisions. If DEC-516–575 leave a material ambiguity, identify it with impact/options and stop the affected plan portion pending approval.
- Preserve existing Phase 4/5 privacy, source deletion, evidence immutability, query-privacy and provider-boundary guarantees.
- Keep Goal/Project canonical state user-owned. Retrieval/RAG/Search/Today/Timeline are read/derived integrations only.

## Required plan sections

1. Repository baseline and existing patterns.
2. Exact schema/migration plan.
3. SearchDocument indexing/backfill plan.
4. PERSONAL_CONTEXT retrieval/ranking/authority plan.
5. GenerationEvidence/Sources persistence/privacy plan.
6. Unified Search API/ranking/pagination/privacy/UI plan.
7. Today composition/API/UI plan.
8. Timeline derivation/API/UI plan.
9. Concurrency, stale-write and deletion-race handling.
10. Validation/regression/migration-upgrade/browser plan.
11. Expected file changes and dependency statement.
12. Material ambiguities requiring approval, if any.
13. Implementation order and stop boundary.

End with a clear statement that planning is complete and implementation has not started.
