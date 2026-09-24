# Phase 2 implementation amendment

**Status:** Approved by the user on 2026-09-23, before implementation.

This amendment controls the narrower behavior of DEC-179–228 and the Phase 2
architecture/domain/feature specifications. Phase 1 behavior remains unchanged
except for the explicit generation interactions below.

## Dependencies and provider configuration

Approved direct dependencies: API `openai@7.23.0`, `js-tiktoken@1.0.21`; Web
`react-markdown@10.1.0`, `remark-gfm@4.0.1`, `rehype-sanitize@6.0.0`.
Verify exact versions in the configured registry before installing. Tokenizer
ranks are bundled locally; no runtime CDN fetch.

DEC-223 is amended: provider `max_output_tokens` defaults to **32768**, including
reasoning/non-visible output. This configurable safety ceiling is not a response
length target. `conversation-v1` encourages concise responses; approximately
4096 visible tokens is only a soft behavioral upper target for unusually detailed
normal responses. Incomplete provider output is never a durable Assistant Message.

The default model remains `gpt-5.6-terra`, reasoning effort `medium`, Responses API
with `store:false`, no tools, fallback, provider Conversation or previous_response_id.

## Context

Default input/context budget: 32768 tokens. Preserve application instructions,
required framing/minimal approved profile context and the triggering USER Message.
Select recent persisted current-Conversation history within the remaining budget,
omitting older history without summarization. Never truncate the triggering Message.
If mandatory context alone exceeds the budget, return `422 AI_CONTEXT_TOO_LARGE`;
the USER Message remains persisted. Use supported local tokenizers where available,
otherwise a conservative local estimate. Only provider usage is factual usage.

## Persistence and admission

Add GenerationAttempt as specified, with nullable unique `assistantMessageId` and
`deadlineAt`. `userMessageId` may become null only after deletion of its USER source.
Use restrictive owner/Conversation foreign keys and explicit transactional deletion.
Reviewed partial unique indexes enforce one GENERATING Attempt per Conversation
and one COMPLETED Attempt per surviving USER source. Deleting an Assistant does
not enable Regenerate.

Admission and finalization use short transactions and existing per-user PostgreSQL
locks. Provider work runs outside transactions. Assistant creation allocates a
Conversation sequence and updates lastActivityAt without changing metadata version
or updatedAt. Conditional terminal transitions prevent late persistence after
cancellation, expiration, archive, deletion, or another winning transition.

## API and idempotency

`POST /api/v1/conversations/:conversationId/generations` requires Session, allowed
Origin, CSRF, ownership, strict `{userMessageId}` validation and Idempotency-Key.
It does not require X-Resource-Version. Reuse IdempotencyRecord for Attempt IDs,
request fingerprints and terminal identification, never response text. Same-key
replay never invokes the provider. Active replay returns conflict/current state;
terminal replay identifies the existing result for history reconciliation. Explicit
Retry uses a fresh key and a fresh Attempt for the same eligible USER Message.

`GET /api/v1/conversations/:conversationId/generation-state` is authenticated and
owner-scoped. It exposes active/latest relevant terminal Attempt, associated
Assistant ID and retry eligibility, without generated text, prompt, reasoning or
raw provider metadata. No stream resumption or separate cancel endpoint.

Aevum NDJSON carries requestId and generationAttemptId and the events started,
text_delta, completed, failed, cancelled, generated_but_not_saved, and
save_status_unconfirmed. Errors before streaming use Problem Details.

## Cancellation, deadlines and retry

Browser abort/disconnect aborts provider work where possible and conditionally
marks CANCELLED. Retain USER and never persist partial Assistant text. A completion
that committed before cancellation remains authoritative. SDK automatic retries
are disabled. Retry clearly transient provider failures only before visible text.
Never automatically retry authentication, invalid model/input, refusal, incomplete
output or any failure after visible output. Unexpected EOF is failure.

Configurable defaults:

| Setting                                       | Default                              |
| --------------------------------------------- | ------------------------------------ |
| Input budget                                  | 32768 tokens                         |
| Provider output ceiling                       | 32768 tokens                         |
| First visible text timeout, including retries | 30 seconds                           |
| Overall provider timeout                      | 120 seconds                          |
| Pre-output retries                            | 2, at most 3 calls                   |
| Backoff                                       | 500 ms then 1 second, bounded jitter |
| Final persistence/reconciliation              | 10 seconds, at most 3 attempts       |
| Persisted deadline from admission             | 130 seconds                          |
| Concurrent generations per User               | 1                                    |
| Per Conversation concurrency                  | 1, fixed integrity rule              |
| Admission limits per User                     | 10/minute, 60/hour                   |
| Active-state reconciliation                   | 2 seconds while needed               |

Recover expired GENERATING Attempts opportunistically on startup/relevant requests.
No worker, queue or automatic generation resumption. Count admitted failed/cancelled
Attempts; internal provider retries stay in the same Attempt.

## Final persistence outcomes

1. Confirmed Assistant/Attempt commit: `completed`.
2. Confirmed unsuccessful persistence after bounded retries:
   `generated_but_not_saved`, code `ASSISTANT_PERSIST_FAILED`.
3. Indeterminate commit acknowledgement/state: `save_status_unconfirmed`, code
   `ASSISTANT_SAVE_STATUS_UNCONFIRMED`. Never describe this as definitely unsaved.

UI reconciles through generation-state. A subsequently confirmed durable Assistant
is authoritative. Confirmed non-commit derives retry eligibility from Attempt state.

## Conversation and deletion rules

- Only the latest Message, when it is an unanswered USER Message, is eligible for
  generation/Retry. Older sources return 409 once later Messages exist.
- USER deletion removes content and nulls Attempt source links; saved Assistants
  and minimal Attempt metadata survive unless separately/Conversation-deleted.
- ASSISTANT deletion removes content and clears its Attempt association; retain
  COMPLETED state to prevent implicit Regenerate.
- Archive invalidates active generation before archive completion. Archived
  Conversations reject generation until restored.
- Any Message deletion invalidates active generation first, since its context may
  contain that Message.
- Conversation deletion transactionally removes Attempts/Messages and retires
  relevant receipts; late provider output cannot recreate data.
- Rename remains allowed with existing optimistic concurrency.

Conversation deletion removes Attempt-based rate history. This is accepted basic
abuse/cost protection, not billing-grade/deletion-resistant quotas. No rate ledger;
revisit before broad public deployment if stronger enforcement is needed.

## UI, privacy and validation

Implement only the approved basic Chat/account surface, safe Markdown for user and
Assistant output, no automatic titles. Logs allow IDs/provider/model/latency/usage/
sanitized categories, never content/prompts/credentials/raw SDK errors. Missing key
permits startup/non-AI use and returns sanitized 503 AI_PROVIDER_UNAVAILABLE.

Use deterministic fake-provider tests and local OpenAI-shaped transport fixtures;
CI spends no API credits. Run the full Phase 2 validation suite and explicitly
authorized non-sensitive real OpenAI smoke test. Update CODEX_PROGRESS.md with
actual state/results and stop before Memory/RAG or other later-phase work.
