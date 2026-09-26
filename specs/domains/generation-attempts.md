# GenerationAttempt Domain Specification

**Status:** Approved for Phase 2, refined by the [implementation amendment](../decisions/phase-2-implementation-amendment.md).

## Purpose

`GenerationAttempt` is a durable record of one attempt to produce an Assistant response for an existing User Message.

It is not a Job, Assistant Message, partial-text store, or reasoning record.

## Conceptual Model

```text
GenerationAttempt
- id: UUIDv7
- userId
- conversationId
- userMessageId
- assistantMessageId? (unique)
- status: GENERATING | COMPLETED | FAILED | CANCELLED
- provider
- model
- promptVersion
- providerResponseId?
- inputTokens?
- outputTokens?
- totalTokens?
- reasoningTokens?
- cachedInputTokens?
- failureCode?
- startedAt
- deadlineAt
- completedAt?
- createdAt
- updatedAt
```

Exact naming follows Aevum database conventions.

Do not persist raw provider payloads or partial generated text.

## Relationships

A User Message may have multiple Attempts due to failures/retries.

A completed Attempt creates at most one Assistant Message.

A successful Assistant Message must be traceably associated with the Attempt that generated it.

Ordinary generation is rejected if the User Message already has a completed Assistant response.

## State Semantics

```text
GENERATING → COMPLETED
GENERATING → FAILED
GENERATING → CANCELLED
```

Retry creates a new Attempt; do not reopen a terminal Attempt.

## Concurrency

Only one `GENERATING` Attempt may exist per Conversation.

Enforce persistence integrity where practical, not only in process memory.

## Rate Limiting

Attempt history is the Phase 2 persisted basis for configurable per-user request/rate/concurrency protection.

Exact thresholds remain configuration.

## Usage

Persist factual provider usage when reported.

Do not persist calculated dollar cost as canonical historical data.

## Deletion

GenerationAttempts are operational metadata tied to personal Conversation history and must not survive permanent deletion of their owning User/Conversation in a way that violates Aevum privacy rules.

Deleting a source USER clears `userMessageId`; its separately saved Assistant and minimal metadata survive. Deleting the Assistant clears its association but preserves COMPLETED, so deletion does not enable Regenerate. Archive/any Message deletion cancels active generation; Conversation deletion removes all Attempts and retires relevant receipts. Attempt-based rate history is intentionally deleted with its Conversation.

The approved [Phase 5 implementation amendment](../decisions/phase-5-implementation-amendment.md) controls exact evidence bytes/hash/serialization, storage bounds, preparation deadlines, original-manifest fences, privacy cleanup, retrieval states and validation/smoke limits.
