# Codex Prompt — Aevum Phase 5 Planning Gate

Read completely before changing code:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-5-decisions.md`
5. `specs/domains/generation-evidence.md`
6. `specs/architecture/rag-context.md`
7. `specs/architecture/evidence-lifecycle.md`
8. `specs/features/sources-ui.md`
9. `specs/prompts/conversation-v2.md`
10. `specs/phases/05-rag-evidence-sources.md`
11. relevant Phase 2 generation, Phase 3 Memory, Phase 4 retrieval/indexing, API/privacy/idempotency specs and code

Do not modify files, install dependencies, create migrations, or call OpenAI yet.

First produce a Phase 5 implementation plan covering:

- exact GenerationEvidence Prisma/database schema;
- GenerationAttempt retrieval/context fields/enums;
- typed source ownership constraints;
- evidence ordinal/label uniqueness;
- snapshot/hash representation and limits;
- source deletion orchestration;
- historical MemoryVersion retention;
- conversation-v2 implementation/versioning;
- personal-context-v1 formatting/versioning;
- provider input ordering;
- evidence serialization/escaping/injection defenses;
- current-thread Message exclusion;
- deterministic evidence selection/max count/token budget/drop order;
- integration with existing Phase 2 conversation budget;
- retrieval status/mode mapping;
- zero-hit, deliberate lexical-only, degraded semantic, unavailable behavior;
- same-key replay;
- explicit Retry fresh retrieval;
- pre-provider revalidation/reprepare-once;
- final persistence evidence fences;
- Memory correction/archive/supersede races;
- Message deletion/in-flight cancellation;
- exact Creation/deletion points for GenerationEvidence;
- Assistant source-count/retrieval summary behavior;
- Sources endpoint contract/authorization/errors;
- Sources UI states/navigation;
- NDJSON retrieval/context event changes if needed;
- logging/privacy;
- automated fake-provider tests;
- Phase 1–4 regression validation;
- migration/fresh/upgrade/drift strategy;
- any new dependency and exact need;
- every material ambiguity/conflict;
- exact bounded non-sensitive real Chat/RAG smoke budget requiring explicit approval.

Do not add:

- global Search UI;
- web search;
- Journal/Goal/Project retrieval;
- agents/automations;
- Message embeddings;
- query rewriting/HyDE/multi-query/LLM reranking;
- claim-level citation engine;
- model-generated inline citations;
- Redis/BullMQ;
- another vector/search service;
- RetrievalRun/SearchHistory.

Do not use real OpenAI calls during planning.

After presenting the plan, stop and wait for explicit approval.
