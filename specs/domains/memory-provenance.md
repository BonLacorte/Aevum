# Memory Provenance Specification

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

Deleting a source Message removes its provenance. If no valid provenance remains, delete the derived Memory and dependent artifacts. USER_CREATED and USER_CORRECTION provenance count as surviving provenance.
