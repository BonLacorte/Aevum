# Phase 2 — AI Conversation Layer

**Status:** Implementation approved under the linked amendment; actual validation/completion state is in CODEX_PROGRESS.md.

**Depends on:** Phase 1 complete, committed, and working tree clean

## Read Before Implementation

- `AEVUM_SDD.md`
- `AGENTS.md`
- `CODEX_PROGRESS.md`
- `specs/decisions/phase-2-decisions.md`
- `specs/architecture/ai-provider.md`
- `specs/architecture/generation-streaming.md`
- `specs/domains/generation-attempts.md`
- `specs/domains/conversations.md`
- `specs/architecture/api-conventions.md`
- `specs/architecture/database-conventions.md`
- `specs/prompts/conversation-v1.md`
- `specs/features/chat-phase-2.md`

## Objective

Implement reliable basic AI conversation using Aevum-owned Conversation state and OpenAI Responses API, without Memory/RAG.

## Required Outcomes

### Provider layer

- Aevum `AIProvider` abstraction.
- OpenAI adapter using official `openai` SDK.
- Responses API with `store:false`.
- default `gpt-5.6-terra`.
- default reasoning `medium`.
- default max output 32768 tokens.
- no tools/function calling.
- no provider-managed conversation state.
- sanitized error normalization.
- configurable timeouts/retry-before-output.

### Prompt/context layer

- repository-owned `conversation-v1`;
- persist prompt version with successful generation metadata;
- bounded current-thread context from PostgreSQL Messages;
- token-budget-driven selection;
- omit older context when budget exceeded;
- no automatic summarization;
- no Memory/RAG/Journal/Goal/Project input.

### GenerationAttempt

Add durable GenerationAttempt model/migration with approved lifecycle, ownership, usage metadata, retry history, one-active-generation integrity, rate-limit accounting, and privacy-compatible deletion.

### Generation API

Add authenticated/owner-scoped generation endpoint conceptually:

```text
POST /api/v1/conversations/:conversationId/generations
```

Request references an existing owned User Message and returns Aevum-owned NDJSON.

Keep Message persistence separate from provider generation.

### Stream semantics

Support:

- started;
- text_delta;
- completed;
- failed;
- cancelled;
- generated_but_not_saved.
- save_status_unconfirmed when durable save state is indeterminate.

Do not emit `completed` before durable Assistant + Attempt completion.

### Retry/cancel/concurrency

- retry existing User Message without duplication;
- reject ordinary generation after completed response;
- no Regenerate;
- browser cancellation aborts provider where possible;
- one active generation per Conversation;
- block additional send; no queue.

### Rate/cost protection

Use persisted Attempts for configurable owner-scoped AI rate/concurrency protection.

No billing/subscription system.

### Chat UI

Implement Conversation list/create/view, history, composer, streaming, cancel, retry, rename, archive/restore, delete, sanitized Markdown, responsive layout, and provider-unavailable state.

## Configuration

Document/configure at least:

- OpenAI API key;
- chat model;
- reasoning effort;
- max output tokens (default 32768);
- input/context token budget;
- first-token timeout;
- overall timeout;
- pre-output retry policy;
- per-user generation/rate thresholds.

Defaults not already approved that materially affect observable behavior/cost must be proposed in the Phase 2 plan before coding.

## Explicit Non-Goals

Do not implement Memory, MemoryVersion, memory extraction, SearchDocument, embeddings, semantic/hybrid retrieval, RAG, Sources UI, Journal, Goals, Projects, Timeline, Today intelligence, durable Job worker, Redis/BullMQ, WebSockets, agents, tools/function calling, provider fallback, model selector, Regenerate, conversation summarization, or attachments.

## Required Automated Coverage

Use deterministic fake AIProvider for normal tests.

At minimum cover:

- provider abstraction and OpenAI mapping isolation;
- missing API key 503 while non-AI routes continue;
- `store:false` request construction;
- configured model/reasoning/output limit;
- no tools;
- Attempt lifecycle;
- exactly one Assistant Message on success;
- no Assistant Message on failure/cancel;
- retry/new Attempt same User Message;
- completed-response duplicate generation rejection;
- one active Attempt per Conversation under concurrency;
- owner isolation/deletion cleanup;
- NDJSON happy path/failure/cancel/generated-not-saved;
- no silent restart after output;
- context token budget/truncation;
- no unrelated Conversation/Memory/RAG context;
- approved profile-field filtering;
- prompt version persistence;
- rate/concurrency controls;
- Chat UI send/stream/retry/cancel/archive/provider-unavailable/responsive behavior.

## Manual OpenAI Smoke Test

After automated validation and explicit development key configuration:

- use non-sensitive test content;
- verify streaming;
- verify Assistant persistence and usage metadata;
- verify refresh/history;
- verify cancel/retry;
- verify API key never reaches browser;
- remove key/restart and verify non-AI features continue while generation returns 503.

CI must not depend on this smoke test.

## Completion Validation

Run/report frozen install, lint, format check, typecheck, automated/integration tests, build, Prisma validate/generate, migration create/review/deploy/status/drift, DB health, OpenAPI/contract tests, fake-provider streaming tests, browser responsive Chat smoke tests, manual OpenAI smoke test when configured, and `git diff --check`.

Before declaring Phase 2 complete:

- update `CODEX_PROGRESS.md`;
- report migrations/dependencies/endpoints/config and actual validation results;
- identify deviations/blockers;
- stop before Memory/RAG work.

See [the approved Phase 2 implementation amendment](../decisions/phase-2-implementation-amendment.md) for refined defaults, lifecycle, deletion and persistence outcomes.
