# Embedding & Indexing Architecture

**Status:** Approved for Phase 4

## Provider Boundary

Introduce an Aevum-owned `EmbeddingProvider` abstraction. OpenAI is the only V1 implementation; retrieval/domain code must not import OpenAI SDK types.

## Default Configuration

```text
model: text-embedding-3-large
dimensions: 1536
embeddingVersion: memory-embedding-v1
distance: cosine
```

Model, dimensions, and embeddingVersion are server-controlled. `embeddingVersion` changes if deterministic embedding-input construction changes.

## Vector Storage

Use fixed PostgreSQL `vector(1536)` with pgvector HNSW cosine indexing. Start with normal HNSW construction defaults. Search-time tuning may be configurable/evaluation-driven.

Do not mix incompatible vector spaces silently.

## Job Types

Extend durable Jobs with:

```text
EXTRACT_MEMORIES
REINDEX_SEARCH_DOCUMENT
GENERATE_EMBEDDING
```

Do not add unrelated later-phase Job types.

## Scheduling

Canonical source mutations that require indexing should durably enqueue derived work in the same transaction where practical.

## Two-Stage Pipeline

```text
canonical source
    ↓
REINDEX_SEARCH_DOCUMENT
    ↓
lexical SearchDocument available
    ↓
GENERATE_EMBEDDING (Memory only)
    ↓
semantic vector available
```

Lexical retrieval remains useful if embeddings are delayed/unavailable.

## Reindex

Reindex work must revalidate source existence/ownership, derive searchable text, update content/index hashes and versions, and schedule embedding work only when needed.

Messages stop after lexical indexing.

## Stale-Write Fence

Embedding provider calls occur outside DB transactions. Before storing a returned vector, re-check source existence, owner, Memory activeVersionId, content hash, SearchDocument state, and embedding configuration. Do not attach obsolete vectors.

## Vector Reuse

If embedding input hash and embedding configuration are unchanged, an existing vector may be reused while source-version/index metadata is updated.

Metadata-only changes such as importance, provenance, archive/restore, or lifecycle do not trigger re-embedding when canonical content is unchanged.

## Keyless / Failure Behavior

Missing or failed embedding provider must not prevent application startup, canonical data use, lexical indexing, or lexical retrieval.

## Backfill / Rebuild

Migration performs no external provider calls.

Provide idempotent repository/operator commands to enqueue/index existing Memories and Messages and to rebuild SearchDocuments from canonical data.

Do not expose public generic reindex/job APIs.

## Approved activation and operator behavior

The [implementation amendment](../decisions/phase-4-implementation-amendment.md) defaults semantic embeddings off. The switch gates both document and query requests. Disabled/invalid configuration creates lexical documents but no new embedding Jobs; existing pending embedding Jobs spend no attempts. Explicit operator backfill/rebuild after enablement schedules missing embeddings. Regeneration invalidates and schedules durable work, never direct provider loops.
