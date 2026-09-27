# Phase 6 / Set 20 implementation amendment

Status: Explicitly approved by the user, 2026-09-27. Applies to DEC-516–575 and supersedes conflicting planning details. The Set 20 specification commit `b41b3f3` was verified in Git history before implementation.

## Historical personal context and authority

Historical Goal/Project evidence qualifies at normalized lexical relevance >= 0.10 OR cosine similarity >= 0.65. These are server-configurable defaults, never client-controlled or automatically tuned by evaluation. Functioning lexical retrieval alone may qualify historical evidence when semantic retrieval is disabled or unavailable. Ordinary current evidence retains Phase 4 thresholds.

Retrieval and packing remain relevance-first. Do not hard-sort all current evidence ahead of historical evidence. Historical evidence receives only modest approved lifecycle/authority influence after qualification. DEC-535 is factual conflict-resolution authority, not an unconditional ranking tier: current USER > current Conversation USER context > current canonical Goal/Project > active USER_CREATED/CORRECTED Memory > other ACTIVE Memory > historical Goal/Project > historical USER Message > inference. Higher-authority current evidence governs conflicting historical evidence.

Use conversation-v3 and personal-context-v2; retain earlier executable prompt/serializer versions.

## Bounded unified Search

Page the qualified fused candidate window, not exhaustive matches. Defaults: 50 candidates/channel, configurable maximum 200/channel, page size 20/max 100, encrypted cursor expiry 15 minutes. When a channel reaches its ceiling, show only neutral wording such as “Showing top matches. Refine your search for more specific results.” Do not expose or imply exhaustive totals.

Pagination may recompute retrieval. Never persist Search sessions, candidates, queries or query vectors. Cursors bind owner, query digest, normalized filters, page size, ranking/configuration version, retrieval mode, fixed ranking-time anchor, continuation position and expiry. They contain no raw query, vectors, scores or diagnostics. A mode or ranking/configuration change rejects continuation and requires fresh Search. Concurrent canonical edits may affect subsequent pages; there is no frozen snapshot promise.

## Approved implementation and boundary

The remaining submitted plan is approved: typed Goal/Project SearchDocument and Job relationships; durable indexing/operator tooling; the existing compatible embedding space with embeddings disabled by default; canonical hydration; immutable version-fenced Goal/Project evidence; changed-since-response Sources; privacy deletion; unified Search; provider-free Today; limited truthful Timeline; one additive migration; complete fresh/upgrade/regression/evaluation/browser validation; no new dependencies.

No real provider/OpenAI calls are authorized. Automated and browser validation use deterministic fake providers. Do not add Search LLM rewriting/reranking, AI Goal/Project mutations, Tasks, reminders, Journal integration, Message embeddings, agents, automations or Set 21/later functionality.

Maintain CODEX_PROGRESS.md, correct its stale Set 19 uncommitted statement, and stop after Set 20 validation and its complete report.
