# GenerationEvidence Domain Specification

**Status:** Approved for Phase 5

`GenerationEvidence` records the exact long-term personal evidence supplied to one `GenerationAttempt`. It is response provenance, not canonical personal truth.

## Conceptual Model

```text
GenerationEvidence
- id
- userId
- generationAttemptId
- ordinal
- evidenceLabel
- memoryId?
- memoryVersionId?
- messageId?
- evidenceText
- evidenceHash
- retrievalChannels
- lexicalScore?
- semanticScore?
- fusedScore?
- fusedRank?
- sourceCreatedAt?
- createdAt
```

Exact field names/types may be refined during planning, but typed source ownership, ordinal uniqueness, bounded snapshot persistence, and deletion semantics are fixed.

Exactly one source shape is allowed:

- Memory: `memoryId` + `memoryVersionId`
- Message: `messageId`

Do not use SearchDocument IDs as user-visible provenance.

Evidence belongs to GenerationAttempt. Retry creates a new Attempt/evidence set. Prior Attempt evidence is immutable except privacy deletion cleanup.

Persist the exact bounded evidence text supplied to the provider and an integrity hash over exactly that text.

If the canonical source is permanently deleted, remove dependent GenerationEvidence including text/scores. Do not retain a tombstone containing deleted personal text.

If a referenced MemoryVersion still exists but is no longer active, retain it and show it as the version used at response time.

Permitted diagnostic fields must be bounded and typed. No arbitrary provider/retrieval JSON.

Future export should include this response-provenance metadata subject to privacy deletion rules.

The approved [Phase 5 implementation amendment](../decisions/phase-5-implementation-amendment.md) controls exact evidence bytes/hash/serialization, storage bounds, preparation deadlines, original-manifest fences, privacy cleanup, retrieval states and validation/smoke limits.
