# Memory Provenance Specification

> Set 21 authority: [the approved implementation amendment](../decisions/phase-7-set-21-implementation-amendment.md) extends extraction to typed Journal entry/version sources. Exact source versions remain immutable; eligibility follows private materialRevision across tags-only saves. Material edits remove stale Journal support synchronously. Message v1 behavior remains unchanged.

**Status:** Approved for Phase 3

Every durable MemoryVersion has provenance explaining why Aevum may claim it.

## Origins

```text
USER_MESSAGE
USER_CREATED
USER_CORRECTION
```

Use explicit typed foreign keys. Do not use generic polymorphic `(sourceType, sourceId)` strings.

Conceptually:

```text
MemoryProvenance
- id: UUIDv7
- memoryVersionId
- originKind
- messageId?                 // USER_MESSAGE only
- sourceExcerpt?
- sourceStart?
- sourceEnd?
- originalTemporalExpression?
- resolvedTemporalValue?
- createdAt
```

Database checks must enforce valid origin shapes.

Assistant Messages are never provenance.

Corrections get new correction provenance and do not automatically inherit old source provenance. `SUPPORTS_EXISTING` may attach a later User Message as additional provenance to the active version.

Deleting a source Message removes its provenance. Under [the approved Phase 3 amendment](../decisions/phase-3-implementation-amendment.md), an unsupported non-active historical version is removed without renumbering surviving versions. If the active version loses all valid provenance, delete the entire Memory and its remaining versions/provenance/artifacts; never reactivate an older representation. USER_CREATED and USER_CORRECTION provenance count as surviving provenance. This privacy cascade does not introduce a user-facing version-delete operation.
