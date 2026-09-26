# Sources UI Specification

**Status:** Approved for Phase 5

Sources show only long-term personal evidence Aevum actually supplied to the model for a successfully persisted Assistant response.

Do not show:

- all retrieval candidates;
- current Conversation context;
- profile context;
- system instructions;
- provider request bodies;
- hidden reasoning;
- ranking internals.

Use the label `Sources`.

Helper text should communicate: “These are the personal Memory and conversation sources Aevum provided to the model for this response.”

Normal Chat UI exposes Sources only for completed Assistant Messages.

Assistant Message history DTOs may expose only a compact source count plus retrieval status/mode. Evidence remains lazy-loaded.

Preferred endpoint:

```text
GET /api/v1/messages/:assistantMessageId/sources
```

It must be authenticated, owner-scoped through owning Conversation/user, and preserve owner-safe 404 behavior.

Memory source items show the exact version-used evidence, Memory type/date metadata, historical-version indicator if applicable, and navigation to Memory/history.

Message source items show bounded user-authored text, Conversation context/title, timestamp, and navigation.

Do not ask the model to generate inline citations. Do not imply claim-level sentence attribution.

Retrieval state UI:

- COMPLETED + HYBRID → no warning needed
- COMPLETED + LEXICAL_ONLY due deliberate disablement → no repetitive warning
- DEGRADED + LEXICAL_ONLY → subtle limited-Memory indicator
- UNAVAILABLE + NONE → visible Memory unavailable indicator

Never expose deleted snapshots, foreign content, prompts, provider traces, embeddings, SearchDocument IDs, or raw ranking diagnostics.

The approved [Phase 5 implementation amendment](../decisions/phase-5-implementation-amendment.md) controls exact evidence bytes/hash/serialization, storage bounds, preparation deadlines, original-manifest fences, privacy cleanup, retrieval states and validation/smoke limits.
