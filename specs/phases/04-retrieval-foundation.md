# Phase 4 — Retrieval Foundation

**Status:** Implemented and validated; see the [implementation amendment](../decisions/phase-4-implementation-amendment.md).

**Depends on:** Phase 3 complete, committed, clean working tree

## Read Before Implementation

- `AEVUM_SDD.md`
- `AGENTS.md`
- `CODEX_PROGRESS.md`
- `specs/decisions/phase-4-decisions.md`
- `specs/domains/search-documents.md`
- `specs/architecture/embedding-indexing.md`
- `specs/architecture/retrieval.md`
- `specs/evaluation/retrieval-evaluation.md`
- existing Job, Memory, Message, API, database, privacy specifications

## Objective

Build owner-scoped derived retrieval infrastructure without yet using retrieval to answer Chat.

Phase 4 establishes SearchDocument, lexical indexing, Memory embeddings, EmbeddingProvider, reindex/embedding Jobs, backfill/rebuild tooling, hybrid retrieval, degraded lexical-only operation, and deterministic retrieval evaluation.

## Schema Scope

Expected new conceptual model:

```text
SearchDocument
```

Existing Job logic extends with:

```text
REINDEX_SEARCH_DOCUMENT
GENERATE_EMBEDDING
```

Do not create chunk tables, query/search history, query embedding persistence, arbitrary metadata JSON, or RAG evidence snapshots.

## Source Scope

Index Memory and Message only. Do not index Journal/Goal/Project until those domains exist.

## Embeddings

Default:

```text
OpenAI text-embedding-3-large
1536 dimensions
memory-embedding-v1
cosine
vector(1536)
HNSW
```

Only Memory receives semantic embeddings. Messages are lexical-only.

## Indexing

Two-stage derived processing:

1. `REINDEX_SEARCH_DOCUMENT`
2. `GENERATE_EMBEDDING` for Memory when required

Canonical mutations should durably schedule required derived work. Provider calls remain outside DB transactions. Final vector writes use stale-write fences.

## Retrieval

Implement internal service purposes:

- `PERSONAL_CONTEXT`
- `USER_SEARCH`

PERSONAL_CONTEXT: ACTIVE Memory semantic+lexical primary, USER Message lexical secondary, ASSISTANT Message excluded as factual evidence.

USER_SEARCH: Memory and USER/ASSISTANT Messages subject to explicit filters.

Hybrid ranking uses separate lexical and semantic retrieval followed by rank fusion. No LLM reranker or query rewrite.

## Degraded Mode

Embedding/provider failure degrades to lexical-only retrieval and reports mode internally.

## Backfill / Rebuild

Provide idempotent repository/operator commands for existing-data indexing and full SearchDocument rebuild. Migration itself performs no external API calls. No public generic reindex API.

## Privacy

SearchDocument/vector is derived personal data: owner-scoped, deleted with source, not canonical evidence identity, not canonical export material, and not logged as raw text/vector.

## UI / Chat Boundary

No final global Search UI and no Chat RAG in Phase 4.

## Required Automated Coverage

Cover at minimum:

- typed SearchDocument source integrity and one-document-per-source uniqueness;
- Memory active-version tracking/stale rejection;
- Message Markdown-to-searchable-text derivation;
- source deletion and archived/superseded retention;
- reindex/embedding scheduling and idempotency;
- stale vector fencing and vector reuse;
- fake deterministic embedding provider;
- 1536-vector/config validation and mixed-space exclusion;
- Memory-only embedding / no Message vectors;
- PERSONAL_CONTEXT and USER_SEARCH eligibility;
- lexical candidates, semantic candidates, rank fusion, relevance gate, metadata boosts;
- lexical-only degraded mode;
- owner isolation and logging privacy;
- deterministic recall@k and MRR evaluation;
- no OpenAI calls in normal CI.

## Operator Validation

- fresh and Phase-3-upgrade migration validation;
- backfill synthetic/development-safe canonical records;
- verify SearchDocument creation;
- verify lexical retrieval with embedding provider absent;
- optionally run separately authorized bounded real embedding smoke;
- verify rebuild idempotency and source deletion cleanup;
- verify no Chat behavior changed.

## Completion Boundary

Before declaring Phase 4 complete, update `CODEX_PROGRESS.md` with migration/index configuration, embedding model/dimensions/version, Job extensions, backfill/rebuild commands, retrieval contract/defaults/evaluation results, validation, and known limits.

Stop before Chat RAG, Assistant Sources, or final global Search UI.
