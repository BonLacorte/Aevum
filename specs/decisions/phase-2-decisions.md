# Aevum SDD Decision Addendum — DEC-179 through DEC-228

**Status:** Approved  
**Applies after:** Phase 1 Identity & Core Persistence  
**Purpose:** Record the approved AI conversation decisions from SDD Question Sets 13–14.

This addendum does not replace `AEVUM_SDD.md`. If a statement here is more specific than the baseline SDD, this approved addendum controls that narrower behavior.

## AI Provider and Conversation Generation

- **DEC-179** — OpenAI is the only enabled V1 AI provider, behind an internal provider abstraction.
- **DEC-180** — Chat model selection is server-configured. Users do not select models in V1.
- **DEC-181** — Phase 2 uses one configured conversational model. No classifier/router/fallback model architecture is introduced yet.
- **DEC-182** — Aevum does not silently fall back to another model/provider when generation fails.
- **DEC-183** — Phase 2 prompt context is limited to repository-owned application instructions, bounded current-conversation context, the current User Message, and approved minimal profile context. No Memory/RAG context is included.
- **DEC-184** — Authoritative Aevum conversation instructions are server-owned and repository-versioned.
- **DEC-185** — Assistant responses record a prompt version identifier rather than complete raw prompt snapshots.
- **DEC-186** — Chat responses are natural Markdown text, not structured JSON.
- **DEC-187** — Phase 2 conversational AI has no tools/function calling.
- **DEC-188** — The User Message is persisted before AI generation begins; Assistant text streams progressively; only completed output becomes a durable Assistant Message.
- **DEC-189** — Partial/incomplete Assistant responses are not durable Messages.
- **DEC-190** — Browser cancellation/disconnect aborts provider generation where possible; partial Assistant output is not persisted.
- **DEC-191** — Retry uses the existing User Message. A completed Assistant response is not silently duplicated by ordinary retry.
- **DEC-192** — Generation state includes `GENERATING`, `COMPLETED`, `FAILED`, and `CANCELLED`.
- **DEC-193** — Automatic provider retry is allowed only before response output has been emitted. After streaming begins, Aevum does not invisibly restart generation.
- **DEC-194** — Provider/generation timeouts are configurable.
- **DEC-195** — Completed Assistant responses retain provider-reported token usage when available.
- **DEC-196** — Persist usage facts rather than fixed historical monetary cost. Cost may be derived separately.
- **DEC-197** — Server logs exclude full User Messages, Assistant responses, prompt context, API keys, provider tokens, and session secrets by default.
- **DEC-198** — Current-conversation context selection is token-budget-driven rather than a fixed message-count rule.
- **DEC-199** — When conversation context exceeds budget, older context is omitted. Automatic conversation summarization is not Phase 2.
- **DEC-200** — Minimal profile context may include display name, timezone, and locale. Email, avatar URL, IDs, OAuth data, and account status are excluded unless a later specification requires them.
- **DEC-201** — LLM requests follow strict data minimization.
- **DEC-202** — Only one Assistant generation may be active per Conversation in Phase 2. Additional sends are blocked, not queued.
- **DEC-203** — Phase 2 includes configurable per-user AI request/concurrency/output protections without billing/subscriptions.
- **DEC-204** — Provider-specific errors are translated into Aevum-owned client errors.
- **DEC-205** — OpenAI credentials exist only in the NestJS server environment.
- **DEC-206** — Phase 2 adds the basic Chat UI: conversation list/create/view, composer, streaming Assistant response, retry, archive/restore, rename, and delete.

## OpenAI Integration and Streaming

- **DEC-207** — Use the official `openai` Node/TypeScript SDK and the Responses API for Phase 2.
- **DEC-208** — The Phase 2 default chat model is `gpt-5.6-terra`, server-configurable.
- **DEC-209** — Default reasoning effort is `medium`, server-configurable.
- **DEC-210** — Aevum explicitly sends `store: false` for OpenAI Responses API requests.
- **DEC-211** — Aevum does not use provider-managed conversation state or `previous_response_id` as its source of conversation truth. Prompt context is reconstructed from Aevum-owned PostgreSQL records.
- **DEC-212** — The provider abstraction exposes normalized Aevum generation events; OpenAI-specific event types do not leak into Conversation domain services or the browser protocol.
- **DEC-213** — NestJS exposes an Aevum-owned NDJSON HTTP streaming protocol and does not proxy raw OpenAI streaming events to the browser.
- **DEC-214** — Phase 2 adds a durable `GenerationAttempt` domain object for attempt state, concurrency, retry history, diagnostics, and rate-limit accounting. It does not persist partial generated text or hidden reasoning.
- **DEC-215** — GenerationAttempt states are `GENERATING`, `COMPLETED`, `FAILED`, and `CANCELLED`. Retry creates a new Attempt tied to the same User Message.
- **DEC-216** — A completed GenerationAttempt creates at most one Assistant Message. The Assistant Message is traceably associated with the Attempt.
- **DEC-217** — One-active-generation-per-Conversation is enforced at the service layer and database-integrity layer where practical.
- **DEC-218** — User Message persistence and Assistant generation use separate endpoints: persist the User Message first, then request generation for that existing Message.
- **DEC-219** — If a User Message already has a completed Assistant response, ordinary generation retry is rejected. A separate Regenerate feature is not part of Phase 2.
- **DEC-220** — If the provider completes and streamed text was shown but the final Assistant Message cannot be persisted after bounded retries, the stream terminates with an explicit `generated_but_not_saved` outcome and must not claim completion.
- **DEC-221** — Explicit browser cancellation aborts the HTTP stream/request. NestJS aborts the OpenAI request where possible and marks the Attempt `CANCELLED`. No separate cancel endpoint is required in Phase 2.
- **DEC-222** — Persist normalized usage metadata when available: input, output, total, optional reasoning, and optional cached-input token counts, plus provider/model/provider-response ID. Do not persist arbitrary raw provider payloads.
- **DEC-223** — The default maximum Assistant output is 32,768 tokens. It is a server-configurable ceiling, not a response target or immutable product constant.
- **DEC-224** — Basic per-user AI limits use persisted GenerationAttempt records rather than an in-memory-only rate limiter. Exact thresholds remain configurable.
- **DEC-225** — Repository-owned `conversation-v1` instructions must not claim access to unprovided personal history, must preserve application/user authority separation, and must frame Aevum as an assistant rather than an authority over the user's life.
- **DEC-226** — Profile context is application-controlled and contains only approved minimal fields when present and relevant.
- **DEC-227** — Automated Phase 2 tests use a deterministic fake provider implementing the same AIProvider contract. CI/tests must not require a real OpenAI key or consume API credits.
- **DEC-228** — Missing/unconfigured OpenAI credentials do not prevent Aevum from starting. Non-AI features remain available; AI generation returns a sanitized `503 AI_PROVIDER_UNAVAILABLE`.

See [the approved Phase 2 implementation amendment](../decisions/phase-2-implementation-amendment.md) for refined defaults, lifecycle, deletion and persistence outcomes.
