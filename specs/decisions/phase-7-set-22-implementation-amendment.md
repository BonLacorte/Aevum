# Phase 7 / Set 22 — Approved implementation amendment

Approved 2026-09-30. This amendment takes precedence over superseded Set 22 planning wording.

Phase 7 / Set 22 implementation plan is approved, subject to the clarifications below.
Before implementation, record these clarifications in specs/decisions/phase-7-set-22-implementation-amendment.md and reconcile the stale Set 21 committed-state / historical scope wording identified during planning.

1. Durable deterministic embedding skip
   Approve the proposed nullable SearchDocument fields:

- embeddingSkipReason
- embeddingSkipContentHash
- embeddingSkipConfigHash
  Initially the only approved Set 22 Journal skip reason is INPUT_TOO_LARGE.
  Enforce an all-null-or-all-populated database shape.
  embeddingSkipContentHash binds the exact Journal search projection.
  embeddingSkipConfigHash must deterministically bind model, dimensions, application embedding version, Journal projection version, embedding token ceiling, and token-counter policy/version, plus any other existing configuration input that can alter embedding eligibility.
  A matching deterministic oversize marker means expected lexical-only coverage. It is not a failed embedding state and does not by itself make retrieval DEGRADED.
  Do not enqueue an embedding Job when the current content/config pair has a valid INPUT_TOO_LARGE marker.
  --retry-failed and --regenerate-embeddings must not override a currently valid deterministic oversize marker.
  Changed title/body/configuration reevaluates eligibility. If content later fits, normal embedding scheduling resumes.
  entryDate-only material changes may reuse the valid marker when the exact projection/configuration are unchanged.

2. Journal recency
   Where the existing retrieval pipeline applies a weak recency signal to Journal, use canonical entryDate, not JournalEntry.updatedAt and not the immutable source-version save timestamp.
   Tags-only saves must not increase Journal retrieval recency.
   A backdated entry saved today must not receive present-day recency merely from save time.
   Recency remains modest and applies only after relevance qualification. entryDate is not proof that the Journal content remains current truth.
3. Deterministic Journal lexical anchor
   Approve the proposed conservative anchor algorithm:

- tokenize query and eligible original-body text into maximal Unicode letter/number/combining-mark runs;
- compare complete tokens after NFKC plus JavaScript locale-independent lowercase;
- no stemming, fuzzy matching, accent removal, substring matching, new language stopword list, or LLM selector;
- the first qualifying matching body span in original body order is the anchor;
- title-only matches cannot justify a body excerpt;
- one contiguous exact body slice only;
- semantic-only oversized Journal candidates with no valid body anchor are excluded from Chat evidence.
  Persisted journalBodyStart and journalBodyEnd must always be zero-based, end-exclusive Unicode code-point offsets into the exact original Journal body.
  JavaScript UTF-16 indices or parser offsets must never be persisted directly as evidence offsets.
  Markdown parser source positions may be used only when they can be safely mapped back to unambiguous exact original source spans. Entity/escape/transformation/discontinuity cases that cannot be mapped exactly are ineligible anchors; do not repair them heuristically.

4. Evidence item and total-budget behavior
   Prepare each Journal evidence item independently under:

- 3000 counted tokens maximum;
- 48 KiB UTF-8 persisted logical payload maximum;
- existing 64 KiB database hard item limit.
  Prefer the full exact Journal body when it fits.
  Use deterministic partial excerpting only when the full item exceeds its own cap.
  After per-item preparation, preserve existing relevance-first whole-item packing under the 8-item / 6000-total-evidence-token budget.
  Do not shorten an otherwise valid full Journal item merely to fit residual budget after higher-ranked evidence; drop the lower-ranked whole item instead.
  Approve the proposed fixed-key Journal JSON logical payload for personal-context-v3. Retain all previous executable evidence/context serializers unchanged for historical attempts.

5. GenerationEvidence Journal fields
   Approve:

- journalEntryId
- journalEntryVersionId
- journalMaterialRevision
- journalPartial
- journalBodyStart
- journalBodyEnd
  Full evidence uses journalPartial=false with null start/end and exact complete body.
  Partial evidence uses journalPartial=true, valid exact code-point bounds, and body equal to the exact source-version body slice at those bounds.
  The stored immutable Journal version must always be the actual version whose text was supplied. Never relabel evidence onto a later tags-only version.
  Finalization must validate the original in-memory manifest, including Journal source identity, material revision, partial flag/range, and evidence hash.

6. Material-edit active-generation behavior
   A title/body/entryDate edit that invalidates Journal evidence should invoke the existing best-effort invalid-context / active-attempt cancellation behavior where practical.
   This is only an optimization. The pre-dispatch and final source/materialRevision fences remain authoritative.
   If cancellation loses a race, stale output still cannot save.
   Tags-only saves do not invalidate or cancel active Journal evidence.
7. SearchDocument Journal identity
   Approve exactly one Journal SearchDocument per surviving JournalEntry.
   It retains:

- JournalEntry;
- exact immutable JournalEntryVersion that supplied the projection;
- materialRevision.
  Tags-only saves do not rewrite the SearchDocument merely to point at the newer version when title/body/date material is unchanged.
  Current tags are hydrated from canonical state at read time.
  Material changes reindex.
  entryDate-only material changes refresh source/document identity but may reuse the exact compatible vector or deterministic oversize marker when projection/configuration are unchanged.

8. Today
   Extend existing /today response with recentJournal, maximum 3, ordered entryDate DESC, updatedAt DESC, id DESC.
   Approve a 300-Unicode-code-point safe visible-text preview.
   No AI summary/sentiment/priority/insight.
   Write in Journal may navigate to /journal?new=1; navigation creates nothing until explicit Save.
9. Timeline
   Approve precision-discriminated Timeline events and timeline:v2.
   Timestamped Goal/Project events retain their real occurredAt.
   Journal events use DATE precision, occurredAt=null, and exact canonical entryDate.
   Order descending by owner-local calendar date; timestamp events before date-only Journal events within a date; Journal ties use updatedAt DESC then stable deterministic identity.
   updatedAt is only a tie-breaker and must never be displayed as Journal occurrence time.
   Timeline cursor binds owner, timezone, page size, and the complete v2 ordering position.
   Old timeline:v1 cursors and continuations after timezone changes require a fresh request.
10. Remaining implementation plan
    The remainder of the submitted plan is approved as written, including:

- one additive migration;
- typed Journal SearchDocument and GenerationEvidence foreign keys/checks;
- existing embedding space;
- HNSW Journal inclusion;
- Search configuration/ranking version bump;
- Journal Search/operator support;
- current-material-only PERSONAL_CONTEXT retrieval;
- no provenance expansion, boost, or suppression;
- conversation-v4;
- personal-context-v3;
- exact full/partial Sources;
- materialRevision-only changed-since-response;
- deletion privacy orchestration;
- provider-free Today;
- truthful date-precision Timeline;
- migration validation, retrieval evaluation, complete regressions, and responsive browser validation;
- no new dependency.
  Correct stale Set 21 committed-state wording during Set 22 documentation/progress updates.
  No real OpenAI/provider calls are authorized.
  Use deterministic fake providers for automated/evaluation/browser validation.
  Do not implement Journal chunking, historical Journal Search results, global Journal Search tag/date filters, LLM query rewriting/reranking/HyDE/multi-query, provenance graph expansion, AI Journal mutation, Journal-generated insights, Tasks, reminders, StoryOfMe, agents, automations, attachments/media, or Set 23/later functionality.
  Maintain CODEX_PROGRESS.md. Stop after complete Set 22 validation and provide the implementation/validation report.
