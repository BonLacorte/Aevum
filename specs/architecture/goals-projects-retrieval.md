# Goals & Projects Retrieval Architecture — Set 20

Authority: DEC-516–550 and DEC-575.

## Projection

Goals and Projects remain canonical operational records from Set 19. SearchDocument is derived and rebuildable.

Set 20 extends SearchDocument with typed GOAL and PROJECT source shapes. Exactly one document exists per surviving Goal/Project. Searchable body is title plus description, using the existing Markdown plain-text projection. Status, targetDate, parent Goal and relationship metadata remain canonical hydration data and are excluded from vector text.

Goal/Project vectors share the existing 1536-dimensional `text-embedding-3-large` compatible space. Embeddings remain disabled by default. Reindexing follows the existing durable job mechanism; provider work remains outside database transactions with stale-write fences.

## Retrieval eligibility

PERSONAL_CONTEXT current evidence:

- Goal: ACTIVE.
- Project: ACTIVE or PAUSED.

Historical evidence may be admitted only when strongly relevant:

- Goal: COMPLETED or ABANDONED.
- Project: COMPLETED or ARCHIVED.

Historical evidence is explicitly labeled and cannot override current Goal/Project state.

There is no automatic graph expansion. Goal↔Project hierarchy and Memory relations are not implicit retrieval joins or score boosts in Set 20.

## Authority

For user-specific factual context:

1. current USER statement;
2. current Conversation user-authored context;
3. current canonical Goal/Project state;
4. ACTIVE USER_CREATED/CORRECTED Memory;
5. other ACTIVE Memory;
6. historical Goal/Project state;
7. historical USER Message;
8. inference/general knowledge.

Lifecycle labels are not psychological or evaluative signals.

## Evidence snapshot

Goal logical evidence payload includes approved canonical fields only: title, description, status and nullable targetDate.

Project logical evidence payload includes title, description and status only. Parent Goal content is not automatically injected.

GenerationEvidence stores typed source identity and the exact resource version used. Existing exact-text/hash semantics, context assembly ordering, pre-dispatch reprepare limit, frozen post-dispatch manifest and final fence apply.

If the canonical record changes version, ownership or existence before dispatch/finalization, the selected evidence is stale. Successful historical response evidence does not rewrite after later edits.

Permanent source deletion removes dependent evidence snapshots before source deletion, while completed Assistant prose survives.

## Sources

Sources returns the exact supplied Goal/Project snapshot. It may additionally navigate to the current canonical record. If the current version differs, show a neutral changed-since-response indicator. Do not substitute current content for historical response evidence.

After source deletion/privacy cleanup, no deleted snapshot text or tombstone remains visible.
