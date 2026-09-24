# AI Provider Architecture

**Status:** Approved for Phase 2  
**Relevant decisions:** DEC-179–228

## Provider Boundary

Conversation/domain services depend on an Aevum-owned interface, not directly on OpenAI SDK event/response types.

```text
AIProvider
└── streamConversation(request, abortSignal)
      → normalized Aevum generation events
```

V1 concrete provider:

```text
OpenAIProvider implements AIProvider
```

OpenAI-specific SDK types, events, errors, and provider IDs remain inside the adapter/infrastructure boundary.

## V1 OpenAI Integration

Use:

- official `openai` Node/TypeScript SDK;
- Responses API;
- `store: false`;
- one configured chat model;
- no provider-managed Conversation object;
- no `previous_response_id` as Aevum conversation state;
- no tools/function calling in Phase 2.

Defaults:

```text
model = gpt-5.6-terra
reasoning effort = medium
max output tokens = 32768
```

All are server-configurable where specified.

## Aevum Owns Conversation State

For every request, reconstruct bounded context from Aevum-owned PostgreSQL Messages and approved application context.

Do not delegate deletion, export, or conversation-history semantics to provider-managed state.

## Data Retention

Explicitly send:

```text
store: false
```

Do not intentionally persist provider-side application response state merely to simplify multi-turn chat.

## Credentials

`OPENAI_API_KEY` exists only in the NestJS server environment.

Never expose/log/commit it.

If OpenAI is not configured:

- the backend still starts;
- auth/profile/history remain usable;
- generation endpoints return sanitized `503 AI_PROVIDER_UNAVAILABLE`.

## Model Configuration

Model selection is not user-facing in V1.

Do not add:

- model router;
- classifier model;
- fallback model;
- automatic cross-provider fallback;
- per-user model selection.

## Provider Errors

Translate upstream failures into Aevum-owned categories.

Client responses must not expose raw provider errors.

Sanitized diagnostics may include IDs, provider/model, latency, usage, and error category, but not full prompt/message/response content by default.

## Retry / Timeout

Provider retries are permitted only for clearly transient failures before any response text has been emitted.

Once output begins, do not silently restart generation.

Support configurable first-token and overall generation timeouts.

## Usage

Persist normalized provider-reported usage when available:

- input tokens;
- output tokens;
- total tokens;
- reasoning tokens, if reported;
- cached-input tokens, if reported.

Persist provider/model/provider-response ID where available.

Do not persist arbitrary raw provider payloads or fixed historical dollar cost.

## Testing

Automated tests use a deterministic fake `AIProvider`.

CI must not require `OPENAI_API_KEY`, call the real OpenAI API, or spend API credits.

A real OpenAI smoke test remains explicit/manual.

See [the approved Phase 2 implementation amendment](../decisions/phase-2-implementation-amendment.md) for refined defaults, lifecycle, deletion and persistence outcomes.
