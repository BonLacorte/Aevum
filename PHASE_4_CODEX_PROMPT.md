# Codex Prompt — Aevum Phase 4 Planning Gate

Read these files completely before changing code:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-4-decisions.md`
5. `specs/domains/search-documents.md`
6. `specs/architecture/embedding-indexing.md`
7. `specs/architecture/retrieval.md`
8. `specs/evaluation/retrieval-evaluation.md`
9. `specs/phases/04-retrieval-foundation.md`
10. existing Job, Memory, Message, API, database and privacy specifications relevant to Phase 4

Do not modify files, install dependencies, create migrations, backfill data, or call OpenAI yet.

First produce a Phase 4 implementation plan covering:

- exact SearchDocument Prisma/database schema;
- typed source constraints and one-document-per-source uniqueness;
- Memory activeVersion staleness enforcement;
- searchable-text derivation for Memory and Markdown Message;
- PostgreSQL full-text representation/index;
- fixed `vector(1536)`, cosine, and HNSW migration/index details;
- `EmbeddingProvider` interface and OpenAI adapter;
- exact embedding request/configuration identity;
- SearchDocument indexVersion and `memory-embedding-v1` input construction;
- Job enum/schema changes for `REINDEX_SEARCH_DOCUMENT` and `GENERATE_EMBEDDING`;
- atomic scheduling points from Memory/Message mutations;
- two-stage reindex/embedding workflow;
- stale embedding write fencing;
- vector reuse rules;
- deletion/no-op behavior;
- archived/superseded handling;
- repository/operator backfill command;
- repository/operator rebuild command;
- PERSONAL_CONTEXT and USER_SEARCH service contracts;
- lexical candidate SQL and semantic candidate SQL;
- rank-fusion algorithm and proposed configurable defaults;
- relevance gates and metadata boosts;
- lexical-only degraded mode;
- mixed embedding-space filtering;
- query embedding privacy/lifecycle;
- RetrievalHit internal contract;
- deterministic fake EmbeddingProvider;
- synthetic evaluation dataset/harness with recall@k and MRR;
- migration/fresh/upgrade/drift validation;
- manual/operator validation;
- any proposed real OpenAI embedding smoke: exact bounded request budget requiring explicit approval;
- every proposed new dependency and exact need;
- every material ambiguity/conflict requiring approval.

Do not add Chat RAG, retrieval injection into Assistant generation, Assistant Sources/evidence UI, final global Search page, Search history, query persistence, Message embeddings, chunking, LLM reranker, query rewriting/HyDE/classifier/multi-query, pg_trgm/unaccent/external search engine, Redis/BullMQ, or Journal/Goal/Project indexing before those domains exist.

If later-phase functionality seems useful, document it as follow-up rather than implementing it.

After presenting the plan, stop and wait for explicit approval before changing the repository.
