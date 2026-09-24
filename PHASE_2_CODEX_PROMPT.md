# Codex Prompt — Aevum Phase 2 Planning Gate

Read these files completely before changing code:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-2-decisions.md`
5. `specs/architecture/ai-provider.md`
6. `specs/architecture/generation-streaming.md`
7. `specs/domains/generation-attempts.md`
8. `specs/domains/conversations.md`
9. `specs/architecture/api-conventions.md`
10. `specs/architecture/database-conventions.md`
11. `specs/prompts/conversation-v1.md`
12. `specs/features/chat-phase-2.md`
13. `specs/phases/02-ai-conversation.md`

Do not modify files, install dependencies, create migrations, or begin implementation yet.

First produce a Phase 2 implementation plan covering:

- exact package/dependency changes and why each is required;
- `AIProvider` interface and OpenAI adapter boundary;
- Responses API request construction (`store:false`, model/reasoning/max output, no tools/provider conversation state);
- prompt/context builder and token-budget strategy;
- GenerationAttempt Prisma model/migration;
- database-level one-active-generation integrity strategy;
- Assistant Message ↔ GenerationAttempt association;
- NDJSON event contract;
- generation endpoint and security/CSRF behavior;
- cancellation/disconnect handling;
- provider retry-before-output and timeouts;
- generated-but-not-saved behavior;
- persisted rate-limit/concurrency strategy and proposed configurable defaults;
- missing-OpenAI-key behavior;
- logging/privacy controls;
- Chat UI implementation scope;
- deterministic fake-provider test architecture;
- manual OpenAI smoke-test plan;
- validation commands;
- every proposed dependency and the specified problem it solves;
- any ambiguity/conflict requiring approval.

Do not add Memory, embeddings, SearchDocument, RAG, Journal, Goals, Projects, Redis, BullMQ, WebSockets, tools/function calling, provider fallback, model selector, Regenerate, conversation summarization, or other later-phase functionality.

If you believe an additional schema model, endpoint, persistent state, or infrastructure dependency is necessary, identify it explicitly in the plan and explain why before implementation.

After presenting the plan, stop and wait for explicit approval before changing the repository.
