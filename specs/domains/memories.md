# Memory Domain Specification

**Status:** Approved for Phase 3

## Models

```text
Memory
- id: UUIDv7
- userId
- status: ACTIVE | ARCHIVED | SUPERSEDED
- activeVersionId
- userImportance?: 1..5
- supersededByMemoryId?
- version
- createdAt
- updatedAt

MemoryVersion
- id: UUIDv7
- memoryId
- version: positive integer
- type: FACT | PREFERENCE | LEARNING | DECISION | EXPERIENCE | INTENTION
- content
- aiImportance: 1..5
- confidence: 0.0..1.0
- validFrom?
- validUntil?
- authorKind: AI_EXTRACTION | USER_CORRECTION | USER_CREATED
- createdAt
```

`Memory` is stable conceptual identity/lifecycle. `MemoryVersion` is immutable semantic history. `(memoryId, version)` is unique and `activeVersionId` explicitly selects the current representation.

## Semantics

- One atomic idea per MemoryVersion where practical.
- Confidence measures extraction faithfulness, not objective truth.
- Effective importance = `Memory.userImportance ?? activeVersion.aiImportance`.
- Semantic content/type/temporal changes create a new version.
- Importance override and archive/restore are metadata changes and do not create semantic versions.
- No user-facing individual version deletion in V1. Source-deletion privacy cleanup may remove unsupported historical versions under [the approved Phase 3 amendment](../decisions/phase-3-implementation-amendment.md); surviving version numbers are never renumbered or reused.

## Lifecycle

```text
ACTIVE ↔ ARCHIVED
ACTIVE → SUPERSEDED
```

SUPERSEDED is historical, not Archive. If an old state later becomes true again, create a new Memory for the new period.

## Genuine Life Change

A real temporal change creates a new Memory and may set:

```text
old.status = SUPERSEDED
old.supersededByMemoryId = new.id
```

Only set `validFrom`/`validUntil` when source language supports them. Do not fabricate dates.

Supersession preserves all existing immutable versions unchanged. Do not mutate old date bounds or create an AI closing version. Date bounds use nullable PostgreSQL DATE values, with an inclusive `validUntil`; meaningful time-of-day remains in content when it cannot be represented faithfully.

## User Authority

Active `USER_CREATED` or `USER_CORRECTION` representations cannot be silently overwritten/reverted by AI. AI may add support, establish a clearly later life change, or leave ambiguity unresolved.

## Permanent Delete

Permanent Memory deletion removes Memory, all versions, provenance, relations, and later derived artifacts. There is no DELETED status.
