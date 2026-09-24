# AI Generation & Streaming Architecture

**Status:** Approved for Phase 2. The [implementation amendment](../decisions/phase-2-implementation-amendment.md) controls idempotency, deadlines, state reconciliation and ambiguous persistence outcomes.

## Generation Sequence

```text
persist USER Message
        ↓
request generation for existing userMessageId
        ↓
create GenerationAttempt = GENERATING
        ↓
select bounded current Conversation context
        ↓
build server-owned prompt
        ↓
OpenAIProvider stream
        ↓
NestJS normalizes events
        ↓
Aevum NDJSON stream to browser
        ↓
provider completes
        ↓
persist completed ASSISTANT Message + usage
        ↓
mark Attempt COMPLETED
        ↓
terminal completed event
```

Only completed Assistant output becomes a durable Message.

## Endpoint Separation

```text
POST /api/v1/conversations/:conversationId/messages
→ persist USER Message

POST /api/v1/conversations/:conversationId/generations
{ "userMessageId": "..." }
→ create Attempt and stream generation
```

The generation request is authenticated, owner-scoped, CSRF-protected, and subject to Conversation/concurrency rules.

## Streaming Format

Use Aevum-owned NDJSON over HTTP (`application/x-ndjson`).

Do not proxy raw OpenAI streaming payloads.

Conceptual events:

```json
{"type":"started","generationAttemptId":"..."}
{"type":"text_delta","text":"Hello"}
{"type":"text_delta","text":" there"}
{"type":"completed","generationAttemptId":"...","assistantMessageId":"..."}
```

Terminal failure/cancellation examples:

```json
{"type":"failed","code":"AI_GENERATION_FAILED","retryable":true}
{"type":"cancelled","generationAttemptId":"..."}
{"type":"generated_but_not_saved","code":"ASSISTANT_PERSIST_FAILED"}
{"type":"save_status_unconfirmed","code":"ASSISTANT_SAVE_STATUS_UNCONFIRMED"}
```

Provider-specific event types must not leak to the client.

## Completion Boundary

Do not emit terminal `completed` until:

1. provider generation completed;
2. final Assistant Message persisted;
3. Attempt completion state persisted.

## Provider Complete, Persistence Failure

If streamed text was shown and unsuccessful persistence is confirmed after bounded DB retries:

- do not emit `completed`;
- mark Attempt failed where safely possible;
- emit `generated_but_not_saved`;
- tell the UI that the visible answer was not stored.

If commit/state cannot be confirmed, emit `save_status_unconfirmed` instead and reconcile through the owner-scoped `GET /api/v1/conversations/:conversationId/generation-state`. Do not label an ambiguous outcome as definitely unsaved.

## Cancellation / Disconnect

On browser cancel/disconnect:

- abort provider work where possible;
- do not persist partial Assistant content;
- mark Attempt `CANCELLED` where possible;
- retain the User Message;
- allow Retry according to domain rules.

No separate cancel endpoint is required in Phase 2.

## Retry

Retry creates a new GenerationAttempt tied to the existing User Message.

Do not duplicate the User Message.

If that User Message already has a completed Assistant response, ordinary generation is rejected.

A dedicated Regenerate feature is outside Phase 2.

## One Active Generation

Only one `GENERATING` Attempt may exist per Conversation.

Enforce at the service/domain boundary and at the database-integrity layer where practical.

A reviewed PostgreSQL partial uniqueness mechanism may be used if proposed consistently with Prisma migration discipline.

Do not use an in-memory-only lock as the sole correctness boundary.

## New Sends During Generation

While a Conversation has an active generation:

- block another send/generation in that Conversation;
- show a clear UI state;
- do not queue it in Phase 2.

## Context Window

Use a configured input/context token budget.

Select recent current-thread Messages until the budget is reached.

If over budget, keep newer context and omit older context. Do not automatically summarize in Phase 2.

## Data Minimization

Generation input contains only:

- repository-owned conversation instructions;
- approved minimal profile context when present/relevant;
- bounded current Conversation Messages/current User Message.

Do not include Memory, Journal, Goals, Projects, SearchDocument, unrelated profile/account fields, or whole-database history.
