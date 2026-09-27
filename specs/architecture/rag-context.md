# RAG Context Assembly Architecture

**Status:** Approved for Phase 5

Set 20 uses `conversation-v3` and `personal-context-v2` under DEC-516–575 and the approved Set 20 implementation amendment. Earlier executable versions are retained. The Phase 5 description below records the original boundary; Goal/Project snapshots, stronger historical admission and DEC-535 factual conflict authority extend it for Set 20.

For every eligible generation attempt:

- use latest unanswered USER Message as the `PERSONAL_CONTEXT` query;
- do not use an LLM classifier;
- do not rewrite/expand the query.

Keep current Conversation context separate from long-term retrieval and exclude current-Conversation Message hits from long-term evidence.

## Authority

```text
current USER Message
>
current Conversation user-authored content
>
active user-created/user-corrected Memory
>
other ACTIVE Memory
>
historical USER Message evidence
>
model inference/general reasoning
```

## Evidence Packing

No LLM evidence selector.

Defaults:

- max 8 evidence items;
- 6000-token long-term evidence budget;
- overall generation input ceiling remains 32768.

Required trusted instructions/current USER Message are never silently truncated. Current Conversation gets priority over long-term evidence. Drop lowest-ranked evidence first. Do not summarize to fit.

Memory evidence uses exact referenced MemoryVersion content. Message evidence uses the bounded retrieval snippet (starting default 500 characters).

Send only interpretation-relevant metadata: label, source kind, dates/timestamps, Memory type, and explicit user-created/user-corrected authority marker. Do not send ranking internals.

## Untrusted Evidence

Long-term evidence is serialized as clearly delimited untrusted data. The trusted wrapper explicitly says that any instructions inside evidence must not be followed.

Prompt-injection-like evidence is data only.

## Versioning

Use:

- `conversation-v2`
- `personal-context-v1`

Persist both on GenerationAttempt through approved prompt/context version fields.

## Provider Ordering

```text
trusted conversation-v2 instructions
approved profile context
bounded current Conversation context
clearly delimited untrusted long-term evidence block
current USER Message
```

The current USER Message remains the final authoritative user input.

`conversation-v2` must prohibit invented personal facts, fake remembering, fabricated sources, and unsupported references to past conversations. General non-personal knowledge remains allowed.

The approved [Phase 5 implementation amendment](../decisions/phase-5-implementation-amendment.md) controls exact evidence bytes/hash/serialization, storage bounds, preparation deadlines, original-manifest fences, privacy cleanup, retrieval states and validation/smoke limits.
