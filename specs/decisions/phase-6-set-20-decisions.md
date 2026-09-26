# Phase 6 / Set 20 Decisions — DEC-516–575

Status: **Approved**

Scope: Goal/Project Retrieval, Unified Search, Today and Timeline Integration.

## SearchDocument and indexing

**DEC-516** — Set 20 integrates canonical Goals and Projects into SearchDocument, Chat personal-context RAG/Sources, public unified Search, Today and a limited derived Timeline. Journal, Tasks, reminders, agents, automations and AI Goal/Project mutation remain out of scope.

**DEC-517** — SearchDocument supports exactly two additional canonical source kinds in Set 20: `GOAL` and `PROJECT`.

**DEC-518** — Maintain exactly one SearchDocument per surviving Goal and one per surviving Project. No chunking.

**DEC-519** — SearchDocument uses typed, same-owner Goal/Project foreign keys and database shape constraints. Do not use generic entity IDs or JSON metadata for canonical source identity.

**DEC-520** — Goal searchable body is deterministic `title + description`. Status and targetDate are canonical metadata, not embedded/search-body text.

**DEC-521** — Project searchable body is deterministic `title + description`. Do not embed parent Goal title/content, IDs, lifecycle labels, timestamps or relation lists.

**DEC-522** — Goal/Project Markdown descriptions use the existing safe Markdown-to-plain-text projection for lexical and embedding indexing. Canonical Markdown is unchanged.

**DEC-523** — Goal/Project semantic vectors use the existing embedding space: OpenAI `text-embedding-3-large`, 1536 dimensions, compatible with `memory-embedding-v1`. No second model/dimension.

**DEC-524** — Incompatible embedding identities are excluded; mixed vector spaces are never compared.

**DEC-525** — Embeddings remain disabled by default. Goal/Project lexical indexing, Search and RAG must work without embeddings enabled.

**DEC-526** — Goal/Project title or description changes schedule the existing durable reindex flow and, when embeddings are enabled, corresponding embedding work.

**DEC-527** — Goal metadata-only changes including status, targetDate and statusChangedAt do not regenerate vectors when searchable text is unchanged. Retrieval hydrates current canonical metadata.

**DEC-528** — Project metadata-only changes including status and Goal reassignment do not regenerate vectors when searchable text is unchanged.

**DEC-529** — Permanent Goal/Project deletion removes derived SearchDocument/vector state and pending derived indexing work as part of existing privacy/deletion orchestration.

**DEC-530** — Migration/startup performs no provider calls and no silent Goal/Project backfill. Existing operator backfill/rebuild tooling is extended for explicit Goal/Project projection and embedding scheduling.

## Personal-context retrieval and authority

**DEC-531** — ACTIVE Goals are eligible current PERSONAL_CONTEXT evidence.

**DEC-532** — ACTIVE and PAUSED Projects are eligible current PERSONAL_CONTEXT evidence. PAUSED remains current but inactive work.

**DEC-533** — COMPLETED and ABANDONED Goals may be retrieved when strongly relevant, are marked historical, and rank below current canonical Goal/Project state.

**DEC-534** — COMPLETED and ARCHIVED Projects may be retrieved when strongly relevant, are marked historical, and cannot override current Goal/Project state.

**DEC-535** — Personal factual authority order is: current USER statement > current Conversation user-authored context > current canonical Goal/Project state > ACTIVE USER_CREATED/CORRECTED Memory > other ACTIVE Memory > historical Goal/Project state > historical USER Message > inference/general knowledge.

**DEC-536** — Goal/Project lifecycle status must not be interpreted as motivation, success, failure, urgency or psychological significance beyond its documented lifecycle semantics.

**DEC-537** — Retrieval does not automatically relationship-expand. Retrieving a Goal does not pull all Projects/Memories; retrieving a Project does not pull its Goal/linked Memories. Each long-term evidence item must independently qualify by relevance.

**DEC-538** — MemoryGoalRelation and MemoryProjectRelation do not provide automatic retrieval score boosts in Set 20.

## RAG evidence and Sources

**DEC-539** — Selected Goal evidence persists the exact deterministic logical payload supplied to the model containing only approved fields such as title, description, status and nullable targetDate.

**DEC-540** — Selected Project evidence persists title, description and status. Parent Goal title/content is not automatically injected into the Project evidence payload.

**DEC-541** — GenerationEvidence gains typed Goal/Project source relationships and exact Goal/Project resource version used during context preparation.

**DEC-542** — Goal/Project evidence is stale if canonical source version, ownership or existence changes after preparation. Existing Phase 5 reprepare/final-fence rules apply.

**DEC-543** — At most one unsent reprepare is allowed. After first provider dispatch, evidence is frozen; provider retries reuse it. Explicit user Retry performs fresh retrieval.

**DEC-544** — Successful historical response provenance is immutable. Later Goal/Project edits do not rewrite old evidence snapshots while the canonical source survives.

**DEC-545** — Permanent Goal/Project deletion removes dependent GenerationEvidence/snapshots before restrictive source deletion. Completed Assistant prose survives.

**DEC-546** — Sources displays the exact Goal/Project snapshot supplied for the response plus navigation to the current canonical record.

**DEC-547** — If the current Goal/Project version differs from the response evidence version, Sources displays a neutral changed-since-response indicator and never substitutes current text for the historical supplied snapshot.

**DEC-548** — After canonical Goal/Project deletion and privacy cleanup, Sources exposes no deleted Goal/Project snapshot or tombstoned user text.

**DEC-549** — Goal/Project Sources remain response-level supplied context, not claim-level citations.

**DEC-550** — Existing RAG budget remains default max 8 selected evidence items and 6000 evidence tokens. Goal/Project evidence competes inside the same budget.

## Unified Search

**DEC-551** — Add authenticated user-facing unified Search backed by the existing retrieval/search foundation.

**DEC-552** — Add an owner-scoped public Search endpoint conceptually `GET /api/v1/search?q=...` with explicit filters and opaque pagination.

**DEC-553** — USER_SEARCH may return Memory, Goal, Project and Message. Explicit Search may include both USER and ASSISTANT Messages.

**DEC-554** — Explicit Search may discover surviving historical lifecycle states allowed by USER_SEARCH, with clear lifecycle labels.

**DEC-555** — Default Search spans all four source types and all surviving searchable lifecycle states rather than only current items.

**DEC-556** — V1 Search filters are limited to source type and relevant lifecycle/status filters. No tags DSL, saved searches, boolean query language or natural-language planning.

**DEC-557** — Memory, Goal and Project use semantic + lexical search when compatible embeddings exist; Messages remain lexical-only. Semantic failure falls back to lexical.

**DEC-558** — Unified Search is relevance-first. Source type alone does not dominate ranking. Weak lifecycle/recency adjustments may occur only after minimum relevance qualification.

**DEC-559** — No LLM layer is used for Search: no query rewriting, HyDE, classifier, reranker, multi-query generation, summarizer or provider-based search interpretation.

**DEC-560** — Search executes only on explicit submit/Enter and explicit pagination/filter actions. Do not spend semantic-query calls on every keystroke.

**DEC-561** — Explicit Search reuses bounded retrieval-query limits. Oversized Search queries return clear validation error; never silently truncate or convert to graceful Chat-style UNAVAILABLE.

**DEC-562** — Search result DTO exposes canonical identity/type, safe snippet, lifecycle/status, timestamps/dates and navigation metadata. It excludes vectors, RRF/cosine values, internal rank diagnostics, SearchDocument IDs and provider diagnostics.

**DEC-563** — Search pagination uses opaque query/filter-bound cursors with deterministic ordering and does not promise a frozen snapshot during concurrent edits.

**DEC-564** — Search queries, query embeddings, ranking candidates and search sessions are ephemeral and not persisted as personal data in Set 20.

**DEC-565** — Add responsive `/search` UI with one query field, result-type/status filters, mixed result cards, lifecycle labels and canonical navigation. Do not generate AI answers on the Search page.

## Today

**DEC-566** — Today is derived/read-only; no canonical Today database model.

**DEC-567** — Today shows ACTIVE Goals using existing Goal ordering: targetDate ASC NULLS LAST, updatedAt DESC, id DESC. Goals with zero Projects remain visible.

**DEC-568** — Today includes recent ACTIVE and PAUSED Projects ordered updatedAt DESC, id DESC; every Project shows/navigates to its mandatory parent Goal.

**DEC-569** — Today uses bounded configurable presentation limits; defaults are 5 Goals and 5 Projects, with navigation to full pages.

**DEC-570** — Today may derive neutral target-date labels such as Today, Upcoming or Past target date using profile timezone. Labels do not mutate status, generate reminders, assign urgency or trigger AI.

**DEC-571** — Today retains Quick Capture into Chat. Quick Capture does not automatically create Goal/Project or Memory relationships.

**DEC-572** — Rendering Today performs no provider call, AI prioritization/scoring/recommendation or generated daily plan.

## Timeline and completion boundary

**DEC-573** — Timeline V1 is derived and deliberately limited. It uses only facts truthfully available from current schema: Goal/Project creation and each record's current statusChangedAt lifecycle event. It must not imply a complete audit trail of prior statuses, edits or reassignments.

**DEC-574** — Add an owner-scoped Timeline API/view mixing Goal and Project lifecycle entries chronologically, clearly labeling object type/status and linking to canonical records. targetDate is not an event. Full audit/life-history Timeline requires a later immutable event model decision.

**DEC-575** — Set 20 completes only after Goal/Project indexing, RAG evidence/Sources, unified Search, Today and limited truthful Timeline pass owner-isolation, deletion/privacy, stale-evidence, lifecycle, migration-upgrade, Search/RAG regression and responsive-browser validation. No unapproved provider smoke, AI mutation authority or later-set work.
