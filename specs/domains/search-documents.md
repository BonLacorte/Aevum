# SearchDocument Domain Specification

**Status:** Approved for Phase 4

`SearchDocument` is a derived, rebuildable projection used for indexing and retrieval. It is not canonical truth, independently editable, or user-visible evidence identity.

## Source Scope

Phase 4 indexes `Memory` and `Message` only.

## Conceptual Model

```text
SearchDocument
- id: UUIDv7
- userId
- memoryId?
- memoryVersionId?
- messageId?
- searchableText
- contentHash
- indexVersion
- embedding?                 // Memory only in Phase 4
- embeddingModel?
- embeddingDimensions?
- embeddingVersion?
- embeddedContentHash?
- embeddedAt?
- sourceCreatedAt
- createdAt
- updatedAt
```

Use typed source foreign keys and a database constraint enforcing one valid source shape. Do not use generic `(sourceType, sourceId)` strings.

## Memory Documents

A Memory SearchDocument identifies the conceptual Memory and exact indexed MemoryVersion. Normal retrieval only accepts it when:

```text
SearchDocument.memoryVersionId == Memory.activeVersionId
```

Historical MemoryVersions do not each receive their own SearchDocuments. One current document represents a conceptual Memory.

## Message Documents

Both USER and ASSISTANT Messages are indexed lexically. ASSISTANT Messages are searchable under USER_SEARCH but are not factual personal-history evidence under PERSONAL_CONTEXT.

## Text Derivation

Memory searchable text derives primarily from active canonical `MemoryVersion.content`.

Message searchable text derives safe plain searchable text from canonical Markdown without changing the original Message.

Do not add type, importance, provenance, profile data, or arbitrary metadata as artificial prose solely to influence embeddings.

## Embedding

Only Memory documents receive semantic embeddings in Phase 4. Embedding input is the canonical active Memory content only.

Do not embed provenance excerpts, raw source Messages, email/profile data, or generated instructions.

Persist vector-space identity: model, dimensions, and application embedding version.

## Lifecycle / Deletion

Keep derived documents for archived/superseded Memories; normal retrieval filters based on live canonical lifecycle.

Permanent source deletion removes its SearchDocument/vector. Pending jobs revalidate and become no-ops if source is gone.

SearchDocument and embeddings are derived implementation artifacts, not canonical export records.

## Approved implementation details

See the [Phase 4 implementation amendment](../decisions/phase-4-implementation-amendment.md). `indexVersion` identifies `search-document-v1`; numeric `revision` fences asynchronous projection writes. Memory text/hash uses exact canonical UTF-8 content. PostgreSQL uses owned composite FKs, source-shape checks, per-source uniqueness, a simple FTS expression index and Memory-only cosine HNSW.
