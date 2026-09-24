# Phase 2 Chat Feature Specification

**Status:** Approved

## Required UI

- Conversation list.
- New Conversation.
- Conversation view.
- Message history.
- Message composer.
- Streaming Assistant response.
- Generation/cancellation state.
- Retry after failed/cancelled generation where permitted.
- Rename Conversation.
- Archive/restore Conversation.
- Permanently delete Conversation.
- Permanently delete individual Message where existing domain rules permit.
- Sanitized error/retry states.

## Explicitly Not Included

Do not add Memory indicators, Memory extraction, Sources/evidence UI, RAG citations, Journal, Goals, Projects, Timeline intelligence, Today intelligence, model/provider selector, Regenerate, Message edit, generation queue, tools/function calls, or attachments.

## Conversation State

Archived Conversations remain readable and do not accept new User Messages until restored.

While a Conversation has an active GenerationAttempt:

- block new sends in that Conversation;
- allow explicit cancellation of the active stream;
- do not queue another generation.

## Send Flow

1. Persist User Message through existing idempotent Message API.
2. Request generation for that existing User Message.
3. Render NDJSON `text_delta` events into a transient Assistant bubble.
4. On completion, reconcile UI with durable Assistant Message.
5. On failure/cancellation, do not represent transient output as durable; retain User Message and expose Retry when permitted.
6. On `generated_but_not_saved`, explicitly tell the user the visible answer was not stored.
7. On `save_status_unconfirmed`, show uncertainty and reconcile with generation-state/history; never describe an indeterminate commit as definitely unsaved. Follow the [approved amendment](../decisions/phase-2-implementation-amendment.md).

## Markdown

Use the existing sanitized Markdown policy for transient and durable Assistant output.

## Missing Provider Configuration

If OpenAI is not configured, Chat history remains usable but generation shows the Aevum-owned provider-unavailable error.

## Responsive Boundary

Chat must remain usable on desktop, tablet, and phone within the responsive-web requirement.
