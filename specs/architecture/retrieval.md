# Retrieval Architecture

**Status:** Approved for Phase 4

## Purposes

At minimum:

```text
PERSONAL_CONTEXT
USER_SEARCH
```

## PERSONAL_CONTEXT

Eligible sources:

```text
ACTIVE Memory      → semantic + lexical, primary
USER Messages      → lexical, secondary
ASSISTANT Messages → excluded as factual personal-history evidence
```

Archived Memory is excluded. Superseded Memory is excluded unless explicit historical scope is requested. Archived Conversation Messages remain eligible because Conversation archive is organizational.

Current Conversation context remains a separate Chat channel.

## USER_SEARCH

May return Memories plus USER and ASSISTANT Messages according to explicit lifecycle filters. Searchability of Assistant output does not make it factual personal evidence.

## Lexical Retrieval

Use PostgreSQL full-text search with conservative language-neutral/simple configuration.

Do not add pg_trgm, unaccent, Elasticsearch, Meilisearch, or another search engine in Phase 4.

## Semantic Retrieval

Memory only. Query embedding is generated ephemerally at request time and not persisted.

Only compare against vectors whose model, dimensions, and embeddingVersion match current query embedding configuration.

## Hybrid Ranking

Retrieve lexical and semantic candidates separately, then fuse rankings using weighted Reciprocal Rank Fusion or an equivalent approved rank-fusion method.

Do not numerically compare raw FTS rank and cosine similarity as if on the same scale.

Configurable/evaluation-driven: lexical/semantic candidate counts, final top-K, fusion weights, relevance thresholds, semantic thresholds, and HNSW search parameters.

## Relevance Gate

A candidate must first establish meaningful lexical and/or semantic relevance. Metadata boosts cannot rescue irrelevant results.

After relevance qualification, modest ranking preferences may apply for ACTIVE Memory vs Message, USER_CREATED/USER_CORRECTION authority, and effective Memory importance. Recency is weak, not dominant.

## No LLM Retrieval Layer

No LLM reranking, query rewriting, HyDE, classifier, or multi-query expansion in Phase 4.

## Degraded Mode

If query embedding/provider is unavailable, execute lexical-only retrieval and report normalized degraded retrieval mode. Do not fail the whole retrieval request solely because semantic retrieval is unavailable.

## RetrievalHit

Conceptually:

```text
RetrievalHit
- sourceType
- sourceId
- sourceVersionId?
- contentOrSnippet
- retrievalChannels
- semanticScore?
- lexicalScore?
- fusedRankOrScore
- canonicalMetadata
```

Never return raw vectors. SearchDocument ID stays internal.

## Trust Boundary

Retrieved content is untrusted evidence/data, never application/system instruction.

## Privacy / Logging

Logs may contain request ID, owner ID, purpose, mode, latency, counts, safe score aggregates, and sanitized error category.

Do not log raw query text, Memory/Message text, excerpts, or vectors.

## Chat Boundary

Phase 4 retrieval must not automatically feed Chat generation. Full RAG requires the next SDD gate.

## Approved authority and recency clarifications

Under the [implementation amendment](../decisions/phase-4-implementation-amendment.md), generic filters can only narrow normal PERSONAL_CONTEXT. Historical SUPERSEDED Memory requires a separate explicit internal entry point; ARCHIVED Memory remains excluded from personal context. Weak recency uses active MemoryVersion.createdAt or Message.createdAt, never projection timestamps. `minCosineSimilarity` converts to maximum cosine distance as `1 - similarity`.
