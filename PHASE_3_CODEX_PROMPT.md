# Codex Prompt — Aevum Phase 3 Planning Gate

Read these completely before changing code:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-3-decisions.md`
5. `specs/domains/memories.md`
6. `specs/domains/memory-provenance.md`
7. `specs/domains/jobs.md`
8. `specs/architecture/memory-processing.md`
9. `specs/prompts/memory-extraction-v1.md`
10. `specs/features/memories-phase-3.md`
11. `specs/phases/03-memory-foundation.md`
12. relevant existing Conversation/Message/API/database specs

Do not modify files, install dependencies, create migrations, or implement yet.

First produce a Phase 3 implementation plan covering:

- exact Prisma schema, relationships, constraints, indexes;
- activeVersion relationship/transaction ordering;
- typed provenance schema and checks;
- source deletion orchestration;
- correction and genuine-life-change transactions;
- supersession integrity;
- Job logical uniqueness/idempotency;
- PostgreSQL claim/lease/recovery algorithm;
- NestJS in-process worker lifecycle and graceful shutdown;
- extraction scheduling point after User Message persistence;
- dedicated Memory model configuration;
- exact structured extraction schema;
- `memory-extraction-v1` implementation boundary;
- bounded interpretation context;
- temporary candidate validation/lifetime;
- reconciliation matching without embeddings;
- reconciliation provider/service boundary;
- deterministic checks and semantic reconciliation;
- race handling/re-read before commit;
- relative-date resolution;
- processing status + retry API;
- proposed Memory REST endpoints;
- optimistic concurrency/idempotency rules;
- Memories UI;
- fake extraction/reconciliation provider strategy so automated tests spend no OpenAI credits;
- manual real-provider smoke plan;
- migration/fresh database/drift validation;
- every new dependency and the exact problem it solves;
- every material ambiguity requiring approval.

Do not add embeddings, vector/semantic retrieval, SearchDocument, RAG, Assistant Sources, Redis, BullMQ, separate worker deployment, Journal, automatic Goal/Project creation, generic tags, graph/entity infrastructure, agents, or automations.

After presenting the plan, stop and wait for explicit approval before changing the repository.
