# conversation-v3 / personal-context-v2

Approved under DEC-516–575 and the Set 20 implementation amendment. This extends conversation-v2 without changing the Phase 2 provider request boundary: stateless Responses, `store:false`, server-owned model/reasoning/output limits, no tools or provider conversation state.

Executable instructions and serializer: `apps/api/src/generation/personal-context-v2.ts`. Previous conversation-v2/personal-context-v1 executable behavior remains in `personal-context-legacy.ts`; conversation-v1 remains in the original context builder.

## Trusted instructions

The model must distinguish relevance ranking from factual conflict authority. For conflicting personal facts, the order is: current USER; current Conversation USER context; current canonical Goal/Project; active user-created/corrected Memory; other ACTIVE Memory; historical Goal/Project; historical USER Message; inference. Unresolved conflicts require uncertainty, not fabricated reconciliation.

Goal/Project lifecycle is explicit user-owned state, not motivation, success/failure, urgency or psychological meaning. PAUSED Projects remain current but inactive work. Chat cannot mutate Goals, Projects, relationships or durable Memory truth. Existing no-fake-memory, weak-evidence, degraded-mode and no-inline-citation instructions continue to apply.

## Evidence serialization

`personal-context-v2` is a delimited JSON array in an untrusted user-data message, placed after bounded conversation history and before the current USER request. Trusted instructions/profile handling remain above it. Records contain contiguous labels, kind, source creation time, Memory metadata where applicable, and exact evidence text. Goal/Project records add a historical boolean. Their evidence text is fixed-key JSON containing exact title/Markdown description/status and, for Goals, the calendar targetDate or null.

Escape `<`, `>` and `&` losslessly in the wrapper JSON. Never promote source text into trusted instructions. Do not include database IDs, scores, vectors, diagnostics or parent/relationship expansion. Existing whole-item count/token/byte limits and relevance-first drop order apply. The retained Sources snapshots describe evidence actually supplied; subsequent canonical changes do not rewrite them.
