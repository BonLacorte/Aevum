# Evidence Lifecycle & Generation Fences

**Status:** Approved for Phase 5

## Preparation Flow

1. Create/admit GenerationAttempt under existing Phase 2 rules.
2. Run `PERSONAL_CONTEXT` retrieval.
3. Exclude current-thread Message hits.
4. Hydrate canonical source records.
5. Deterministically select/pack evidence.
6. Persist retrieval metadata + GenerationEvidence in a short DB transaction.
7. Release transaction.
8. Revalidate selected evidence immediately before provider generation.
9. Call provider outside DB transaction.

## Retrieval State

```text
retrievalStatus: COMPLETED | DEGRADED | UNAVAILABLE
retrievalMode: HYBRID | LEXICAL_ONLY | NONE
```

- successful zero hits → COMPLETED
- embeddings intentionally disabled + lexical success → COMPLETED + LEXICAL_ONLY
- unexpected semantic failure + lexical fallback → DEGRADED + LEXICAL_ONLY
- whole retrieval unavailable but Chat can proceed → UNAVAILABLE + NONE

A real retrieval/database failure is never represented as successful zero hits.

## Pre-Provider Fence

Before output begins, verify selected evidence still has:

- same owner;
- same canonical source/version;
- valid PERSONAL_CONTEXT lifecycle/role.

If stale, reprepare once within attempt deadline.

## Final Persistence Fence

Before durable Assistant commit, revalidate every selected long-term source.

Fence failures include:

- Memory activeVersion changed;
- Memory became ARCHIVED/SUPERSEDED;
- selected Message deleted;
- source ownership/identity invalidated.

Do not durably save a response as current when selected evidence became invalid during generation.

## Privacy Deletion

Source deletion:

- attempts best-effort cancellation of dependent in-flight Attempts;
- removes dependent GenerationEvidence before restrictive source deletion;
- relies on finalization fences against late output.

Later source deletion does not automatically delete already-completed Assistant text.

## Retry

Same Idempotency-Key replay reuses the Attempt/evidence state and performs no new retrieval/provider call.

Explicit Retry creates a fresh Attempt, performs fresh retrieval, and creates a fresh evidence set.

The approved [Phase 5 implementation amendment](../decisions/phase-5-implementation-amendment.md) controls exact evidence bytes/hash/serialization, storage bounds, preparation deadlines, original-manifest fences, privacy cleanup, retrieval states and validation/smoke limits.
