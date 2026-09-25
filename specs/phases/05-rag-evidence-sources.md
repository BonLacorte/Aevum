# Phase 5 — RAG, Evidence Persistence & Sources

**Status:** Ready for Codex implementation planning  
**Depends on:** Phase 4 complete and committed

## Objective

Connect Phase 4 `PERSONAL_CONTEXT` retrieval to Phase 2 Chat safely and reproducibly.

Deliver:
- `conversation-v2`;
- deterministic evidence packing;
- GenerationAttempt retrieval/context metadata;
- GenerationEvidence persistence;
- pre-provider/final evidence fences;
- degraded/unavailable retrieval behavior;
- Sources endpoint/UI;
- privacy deletion cleanup;
- authority/injection/race/provenance tests.

Expected new conceptual model: `GenerationEvidence`.

Do not add RetrievalRun/SearchHistory.

Each eligible Attempt retrieves on the current USER Message, excludes current-thread Message hits, selects at most 8 evidence items by default, and uses a 6000-token evidence budget by default.

Persist selected evidence before provider generation. Provider calls stay outside DB transactions.

Same-key replay reuses evidence. Explicit Retry re-retrieves.

Revalidate evidence before provider generation and before final Assistant persistence.

Preferred Sources endpoint:

```text
GET /api/v1/messages/:assistantMessageId/sources
```

Do not add model-generated inline citations or claim-level citation mapping.

Automated coverage must include authority ordering, conflicting evidence, insufficient personal context, prompt injection, current-thread exclusion, deterministic packing, idempotent replay, Retry fresh retrieval, Memory correction/archive/supersede races, Message deletion races, final fences, retrieval-state semantics, Sources authorization/UI, privacy deletion cleanup, historical MemoryVersion display, and Phase 1–4 regressions.

Automated tests use fake AI/embedding providers only.

Codex must propose an exact bounded non-sensitive real Chat/RAG smoke budget during planning. No real provider calls without explicit approval. Phase 4 embedding authorization is exhausted.

Phase exclusions:
- global Search UI;
- web search;
- Journal/Goal/Project retrieval;
- agents/automations;
- Message embeddings;
- query rewriting/HyDE/multi-query/LLM reranking;
- claim-level citation engine;
- Redis/BullMQ;
- another vector/search service.

Completion requires source-backed Chat context, reproducible evidence provenance, truthful degradation, trustworthy Sources, updated `CODEX_PROGRESS.md`, and a stop before the next phase.
