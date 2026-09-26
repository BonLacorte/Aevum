# Phase 5 implementation amendment

Status: Approved by the user, 2026-09-26. This amendment takes precedence over earlier Phase 5 planning details and applies to DEC-372–455.

The Phase 5 implementation plan is approved with the following amendments and clarifications.
GENERATION EVIDENCE SCHEMA — APPROVED
Approve exactly one new conceptual model, GenerationEvidence, with the proposed typed owner-preserving GenerationAttempt, Memory/MemoryVersion and USER Message relationships; immutable evidence rows; ordinal/label uniqueness; duplicate-source prevention; bounded diagnostic fields; evidence hash; deletion indexes; and restrictive privacy relationships.
Approve the proposed hard storage safeguards with this clarification:

- normal selected-evidence default: 8;
- configurable operational range: 1–50;
- database hard maximum: 50;
- labels therefore remain E1–E50;
- hard text/storage ceilings remain 64 KiB per item and 1 MiB per Attempt.
  preparedEvidenceCount records the evidence count originally persisted for provider preparation. It is not the permanently current public Sources count. Privacy deletion may reduce surviving GenerationEvidence later without changing that historical preparation count.
  The public sourceCount is always computed from currently surviving evidence rows.
  EVIDENCE SNAPSHOT/HASH — CLARIFIED
  GenerationEvidence.evidenceText stores the exact logical evidence payload selected for the provider before deterministic JSON/transport escaping.
  evidenceHash is SHA-256 over the exact UTF-8 bytes of that logical evidenceText.
  Do not trim, normalize, lowercase, Markdown-transform or regenerate that text.
  personal-context-v1 is the deterministic lossless serializer that converts that logical evidence into the delimited provider evidence block. Sources renders the persisted logical evidence text, not JSON escape sequences.
  Memory evidence remains the exact referenced MemoryVersion content. Message evidence remains the exact bounded selected retrieval snippet.
  GENERATIONATTEMPT METADATA — APPROVED
  Approve nullable legacy-compatible:
- contextAssemblyVersion
- retrievalStatus
- retrievalMode
- bounded/sanitized retrievalReason
- contextPreparedAt
- preparedEvidenceCount
  Existing conversation-v1 Attempts remain null and receive no invented historical retrieval metadata.
  Approve conversation-v2 and personal-context-v1; preserve executable conversation-v1 unchanged.
  CONTEXT / PROMPT ASSEMBLY — APPROVED
  Preserve:

1. trusted conversation-v2 instructions/retrieval state;
2. approved profile context;
3. bounded current Conversation context;
4. delimited untrusted long-term evidence;
5. current USER Message as final authoritative user input.
   Long-term evidence is untrusted data and cannot change roles/instructions.
   No scores, confidence-as-truth, ranking mechanics, internal IDs, or generated citations are sent to the model.
   Approve deterministic packing, current-thread Message exclusion, canonical-source deduplication, stable ranking/tie-breaking, final contiguous labels, default 8 items, default 6000 evidence tokens, and dropping lowest-ranked whole evidence items first.
   Do not summarize or truncate Memory content merely to fit.
   OVERSIZED RETRIEVAL QUERY — APPROVED
   Retain the existing Phase 4 retrieval query bounds.
   If a valid current USER Message exceeds those retrieval limits:

- preserve the complete Message for normal Chat;
- do not truncate it for retrieval;
- do not rewrite/summarize/synthesize a retrieval query;
- do not reject normal Chat solely for this;
- persist UNAVAILABLE / NONE;
- use sanitized reason RETRIEVAL_QUERY_TOO_LARGE;
- continue generation without long-term evidence when otherwise safe.
  Document this as a Phase 5 retrieval limitation for potential later query-construction work.
  NO-COMPATIBLE-VECTOR SEMANTICS — APPROVED
  Add the bounded canonical existence distinction:
- no eligible ACTIVE Memories → successful COMPLETED / LEXICAL_ONLY;
- eligible Memories exist but semantic coverage/configuration is unexpectedly unavailable → DEGRADED / LEXICAL_ONLY.
  Deliberately disabled embeddings remain the already-approved successful COMPLETED / LEXICAL_ONLY case.
  PREPARATION DEADLINE — AMENDED
  Approve a maximum 10-second RAG preparation allowance, including the one permitted pre-dispatch reprepare.
  However, do not consume/redefine the existing Phase 2 provider first-text timeout with retrieval time.
  The provider first-text timeout begins when the Chat provider request is dispatched, as in Phase 2.
  Retrieval/preparation time is bounded separately and remains subject to the overall GenerationAttempt/deadline lifecycle. Preserve the existing provider generation timeout semantics rather than shortening them by however long retrieval took.
  PREPARATION / IDEMPOTENCY / RETRY — APPROVED
  Approve:
  Admit
  → retrieve
  → canonical hydrate
  → deterministic pack
  → atomically persist retrieval metadata + GenerationEvidence
  → pre-provider source fence
  → provider generation outside transactions
  → final evidence/source fence
  → atomic Assistant persistence

If evidence becomes stale before the first provider dispatch, delete/replace the unsent prepared set and reprepare at most once within the preparation/Attempt deadline.
After the first provider request is dispatched, freeze that Attempt’s evidence set. Internal transient provider retries use the same evidence and revalidate it; if it becomes stale, require explicit Retry/new Attempt rather than silently replacing evidence.
Same Idempotency-Key replay performs no new retrieval/provider call and must never recreate privacy-deleted evidence.
Explicit Retry creates a fresh Attempt and fresh retrieval/evidence.
FINAL FENCE — APPROVED
Finalization must validate the original selected in-memory manifest—not merely query whatever GenerationEvidence rows happen to remain.
Validate:

- original row IDs;
- ordinal/label identity;
- hashes;
- prepared count;
- owner/source identity;
- Memory activeVersion/lifecycle;
- Message existence/USER role.
  Missing/deleted evidence must fail the fence.
  Approve AI_CONTEXT_CHANGED as the sanitized stale-context code.
  Before complete provider output, fail retryably.
  If complete output exists but the final fence fails, use the existing generated_but_not_saved family with AI_CONTEXT_CHANGED; streamed text must be visibly treated as unsaved and explicit Retry must re-retrieve.
  Importance-only changes and additional supporting provenance do not invalidate unchanged eligible Memory content.
  DELETION / PRIVACY — APPROVED
  Before deleting evidence rows, identify dependent active Attempts so best-effort cancellation can occur.
  Apply evidence cleanup/fencing to:
- Memory deletion;
- Message deletion;
- Conversation deletion;
- privacy pruning of unsupported historical MemoryVersions;
- last-source deletion that removes a Memory.
  Remove snapshots, hashes and diagnostic scores before restrictive source deletion.
  Source deletion does not automatically delete previously completed Assistant text.
  Supported old immutable MemoryVersions retain completed-response evidence and Sources must show the version actually used.
  If an Assistant Message itself is permanently deleted, remove its Attempt’s GenerationEvidence while retaining only the minimal completed Attempt metadata already required by Phase 2 no-Regenerate semantics.
  SOURCES API / DTO — APPROVED
  Approve:
  GET /api/v1/messages/:assistantMessageId/sources
  with:
- session ownership through the Assistant’s Conversation;
- owner-safe 404;
- 401 unauthenticated;
- 422 malformed identifier under existing conventions;
- sanitized 503 persistence failure;
- 200 empty for valid legacy/zero-source responses;
- Cache-Control: no-store.
  Keep evidence lazy-loaded.
  Assistant history DTOs expose only current source count plus nullable retrieval status/mode.
  Memory Sources use persisted evidence text/version identity. Message Sources use persisted evidence text plus current navigation metadata.
  No ranking diagnostics, hidden prompts, provider traces or claim-level citation semantics.
  NDJSON CONTEXT EVENT — APPROVED
  Add the proposed nonterminal context event before text streaming.
  It may carry retrieval status/mode and the prepared evidence count. Treat that count as preparation-time information, not as a permanent current Sources count.
  After persistence/reload, the durable Message/source summary is authoritative.
  Never stream evidence bodies or retrieval diagnostics in this event.
  SOURCES UI / NAVIGATION — APPROVED
  Implement the lazy expandable Sources control, helper text, degraded/unavailable indicators, accessibility states, safe rendering, and navigation to Memory/version or Conversation/Message using existing APIs.
  Implement bounded paginated locating/focus behavior where existing routes need it. Do not add a new global Search/lookup API.
  No localStorage evidence cache, no Sources for transient/unsaved responses, no ranking UI, and no claim-level attribution.
  MIGRATION / DEPENDENCIES — APPROVED
  Approve one additive Phase 5 migration containing the new enums, GenerationAttempt metadata, required composite key, GenerationEvidence table, constraints and indexes.
  Do not edit historical migrations or backfill old responses.
  Validate fresh installation, populated Phase 4 upgrade, repeat deploy, drift, and SQL-only database objects.
  Approve no new package dependencies.
  TESTING — APPROVED
  Execute the complete proposed fake-provider/unit/integration/browser coverage, including:
- authority ordering;
- exact provider input ordering;
- prompt injection and delimiter escaping;
- deterministic packing;
- current-thread exclusion;
- zero evidence;
- conflict instructions;
- lexical/degraded/unavailable states;
- same-key replay;
- fresh explicit Retry;
- pre-dispatch reprepare;
- provider retries;
- deletion/correction/archive/supersession races;
- original-manifest finalization;
- uncertain commit behavior;
- typed database constraints;
- Sources authorization/privacy/history;
- accessibility/navigation/mobile;
- all Phase 1–4 regressions;
- Phase 4 search evaluation.
  Normal automated validation must make no real OpenAI calls.
  REAL PROVIDER SMOKE — AUTHORIZED WITH OUTPUT-CEILING AMENDMENT
  After all automated tests/migrations/evaluation/browser gates pass, authorize a cumulative maximum of:
- 4 real Chat Responses HTTP requests;
- 5 real embedding HTTP requests;
- 9 total real HTTP requests maximum;
- failed/cancelled requests count toward the cap;
- maximum 1536 aggregate embedding input tokens;
- synthetic/non-sensitive data only;
- isolated test database;
- automatic retries disabled;
- cumulative budget ledger persisted before dispatch.
  The previous Phase 4 embedding authorization remains exhausted and contributes no allowance to this new Phase 5 budget.
  Do not override the normal Chat provider max_output_tokens to 4096 for this smoke.
  Use the normal approved Phase 2/Phase 5 Chat model, reasoning effort, and provider output ceiling. Reasoning tokens count against provider output budget, so an artificial 4096 hard ceiling can cause a smoke failure unrelated to RAG.
  Keep the real smoke bounded through the four-request hard cap, short synthetic prompts, concise-answer instructions, disabled retries, and recorded actual token usage.
  Therefore, do not claim 16,384 total Chat output tokens as a guaranteed hard smoke budget if normal provider output ceilings are used.
  The intended four Chat scenarios may remain:

1. cross-thread personal recall + Sources;
2. current USER statement overriding older evidence;
3. unsupported personal question → insufficient context;
4. retrieval unavailable → truthful model/UI behavior.
   Verify persistence/reload/historical-source display/privacy cleanup without additional provider calls.
   Stop immediately at the cumulative HTTP request cap. Any additional real call requires new authorization.
   PHASE BOUNDARY
   Record these approved clarifications in the Phase 5 implementation amendment/specifications before implementation.
   Then implement Phase 5 only.
   Do not add global Search UI, web search, Journal/Goal/Project retrieval, agents/automations, Message embeddings, query rewriting/HyDE/multi-query/LLM reranking, claim-level citation generation, Redis/BullMQ, another search/vector service, RetrievalRun, or SearchHistory.
   Run the complete validation plan, update CODEX_PROGRESS.md with actual results and limitations, and stop after Phase 5.
   If implementation reveals another genuinely material product/architecture conflict, stop the affected work and ask rather than inventing behavior.
