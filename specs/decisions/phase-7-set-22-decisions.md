# Aevum Phase 7 / Set 22 — Approved Decisions

Status: Approved by the user.

Decision range: DEC-636–695.

**DEC-636 — Set 22 boundary.** Integrate Journal directly into SearchDocument, unified Search, Chat personal-context RAG/GenerationEvidence/Sources, Today, and the existing derived Timeline. Do not add Tasks, reminders, StoryOfMe, agents, automations, attachments, or AI-authored Journal mutations.

**DEC-637 — Journal remains canonical user evidence.** Retrieval may read Journal content. AI may not create, edit, delete, retag, or otherwise mutate Journal entries.

**DEC-638 — One derived document per JournalEntry.** Maintain exactly one SearchDocument per surviving JournalEntry, representing its currently applicable material revision. No per-history-version documents.

**DEC-639 — Index source traceability.** The Journal SearchDocument identifies the JournalEntry, exact immutable JournalEntryVersion used for projection, and that version's materialRevision.

**DEC-640 — Tags-only saves preserve the index.** A newer tags-only JournalEntryVersion may become current while the existing SearchDocument continues to reference the earlier immutable version whose title/body/date material revision remains current.

**DEC-641 — Material edits invalidate the index.** A title/body/entryDate change schedules durable Journal SearchDocument reindexing in the same canonical save transaction as the edit's existing processing work.

**DEC-642 — Initial creation schedules both derived workflows.** Initial Journal Save atomically schedules Memory extraction and Journal search reindex work. No provider call occurs inside that transaction.

**DEC-643 — Journal searchable text.** Indexed Journal text is optional title plus body with deterministic separators.

**DEC-644 — Markdown projection.** Journal body indexing uses the existing safe Markdown-to-visible-plain-text projection. Canonical Journal Markdown is not rewritten.

**DEC-645 — Tags are metadata, not search body.** Current tags may be hydrated/displayed but are not appended to lexical or embedding content and do not independently boost relevance in Set 22.

**DEC-646 — entryDate is metadata.** entryDate is not embedded into semantic text and is not treated as content. It is hydrated as canonical temporal metadata.

**DEC-647 — No Journal chunking.** Set 22 uses one Journal SearchDocument per JournalEntry and adds no chunk table or multiple per-entry vector records.

**DEC-648 — Existing embedding space.** Journal uses text-embedding-3-large, 1536 dimensions, and the existing memory-embedding-v1-compatible space. No second model or vector dimension.

**DEC-649 — Embedding input.** Journal embeddings use the same optional-title + visible-body projection used by SearchDocument. Tags and entryDate are excluded.

**DEC-650 — Oversized embedding input.** If Journal projection exceeds the existing embedding input ceiling, lexical indexing still succeeds. This is expected lexical-only coverage, not a retrieval failure, and repeated failed embedding attempts must not be spent on the same deterministic oversize condition.

**DEC-651 — Expected oversize is not degradation.** An intentionally lexical-only oversized Journal does not by itself make Chat retrieval DEGRADED.

**DEC-652 — Vector reuse for metadata-only material edits.** entryDate-only material changes reindex source metadata/identity but reuse an exact compatible vector when title/body projection and embedding configuration are unchanged.

**DEC-653 — Permanent deletion cleanup.** Permanent Journal deletion removes its SearchDocument, vector, pending/processing search-index Jobs, and direct GenerationEvidence before restrictive source deletion, while retaining Set 21 Memory-provenance privacy cleanup.

**DEC-654 — Operator tooling.** Extend existing search backfill/rebuild tooling for Journal. Migration/startup never silently backfills existing Journal entries or calls the embedding provider.

**DEC-655 — Journal is a Search source type.** `/api/v1/search` may return current Journal entries alongside Memory, Goal, Project, and Message results.

**DEC-656 — Search returns current Journal state only.** Historical JournalEntryVersions are never independent unified Search results. Version history remains a Journal-detail concern.

**DEC-657 — Journal hybrid retrieval.** Journal uses semantic + lexical channels when compatible embeddings exist; lexical-only otherwise. Messages remain lexical-only.

**DEC-658 — Search canonical hydration.** Every Journal Search result is final-hydrated against the current JournalEntry/material revision before return. Stale SearchDocument hits are discarded.

**DEC-659 — Journal Search result DTO.** Expose canonical Journal identity, optional title, safe relevant snippet, entryDate, current tags, updated timestamp, and navigation metadata. Do not expose materialRevision, vectors, scores, SearchDocument IDs, or ranking diagnostics.

**DEC-660 — No new cross-domain Journal filter DSL.** Unified Search does not gain global Journal tag/date filters in Set 22. Dedicated Journal date/tag filtering remains on `/journal`. Unified Search only gains Journal as a source type within the existing filter model.

**DEC-661 — Existing Search pagination remains.** Keep bounded fused candidate windows, encrypted cursors, no exhaustive totals, and no SearchSession persistence.

**DEC-662 — No LLM Search layer.** No query rewrite, HyDE, reranker, classifier, multi-query generation, or AI-generated Search answer.

**DEC-663 — Current Journal material only.** Only the current saved Journal material revision is eligible for direct PERSONAL_CONTEXT retrieval. Historical superseded Journal versions are not normal personal-context candidates.

**DEC-664 — Journal is dated evidence.** The model receives entryDate explicitly and must interpret the Journal as something the user wrote about/for that date, not automatically as a statement of the user's present state.

**DEC-665 — Conflict authority order.** current USER > current Conversation USER context > current canonical Goal/Project > ACTIVE USER_CREATED/CORRECTED Memory > current saved Journal material > other ACTIVE Memory > historical Goal/Project > historical USER Message > inference/general knowledge.

**DEC-666 — Temporal applicability precedes static tiering.** Clearly newer explicit user-authored evidence about a changing fact may govern an older dated Journal statement. Explicit correction and temporal applicability are considered before static authority tier.

**DEC-667 — Journal is not inherently current truth.** entryDate, save date, or recency must not be used to infer that a reflection, feeling, plan, relationship, location, preference, or circumstance remains current without supporting evidence.

**DEC-668 — No provenance expansion.** Retrieving a Journal does not automatically inject Memories derived from it, and retrieving a Memory does not automatically inject its Journal source. Each evidence item must independently qualify.

**DEC-669 — No provenance-based retrieval boost/dedup.** Set 22 adds no graph-style score boosts, relation expansion, or cross-type provenance suppression between direct Journal evidence and Journal-derived Memory.

**DEC-670 — Journal evidence payload fields.** Direct Journal evidence may contain only source kind=Journal, entryDate, optional title, exact body or approved bounded exact body excerpt, and a partial/full indicator. Tags are not supplied to the model.

**DEC-671 — Whole body when bounded.** If the exact evidence payload fits the evidence-token allowance and safe persisted evidence-byte limits, use the whole Journal body.

**DEC-672 — Per-Journal evidence cap.** At most 3000 evidence tokens and 48 KiB UTF-8 of persisted evidence payload, leaving headroom under the existing 64 KiB GenerationEvidence item hard bound.

**DEC-673 — Oversized deterministic excerpt.** If full Journal exceeds those limits, select a deterministic query-centered excerpt around the first validated lexical overlap with the current user query, shrinking on Unicode code-point/token boundaries as needed. No LLM summarizer or selector.

**DEC-674 — Oversized semantic-only exclusion.** If an oversized Journal candidate lacks a defensible lexical anchor for a relevant excerpt, exclude it from Chat evidence for that attempt.

**DEC-675 — Exact excerpt persistence.** Persist exact text copied from the immutable Journal body, never rewritten or summarized. If partial, persist metadata showing it is partial and the exact body code-point range.

**DEC-676 — Existing overall RAG budget.** Keep default maximum 8 selected evidence items and 6000 total evidence tokens. Journal competes within that budget.

**DEC-677 — Typed Journal GenerationEvidence.** Extend GenerationEvidence with typed same-owner JournalEntry + exact JournalEntryVersion relationships and the evidence source materialRevision.

**DEC-678 — Exact evidence source version.** Persist the exact immutable Journal version whose full body/excerpt was supplied, even if a later tags-only save becomes current.

**DEC-679 — Tags-only saves do not stale prepared evidence.** Pre-dispatch and final fences remain valid across tags-only saves when current materialRevision is unchanged.

**DEC-680 — Material edit invalidates prepared evidence.** title/body/entryDate changes invalidate prepared Journal evidence under the existing unsent-reprepare-once and frozen-after-first-provider-dispatch rules.

**DEC-681 — Final Journal evidence fence.** Before saving Assistant output, verify Journal ownership/existence, exact evidence-version existence, evidence-version materialRevision, and current JournalEntry materialRevision.

**DEC-682 — Sources shows the exact supplied Journal snapshot.** Assistant Sources displays the exact full/partial Journal evidence snapshot actually supplied, not reconstructed current Journal text.

**DEC-683 — Journal source navigation.** Sources may navigate to the canonical Journal entry and, when useful, its exact immutable saved version.

**DEC-684 — Changed-since-response semantics.** Mark changed only when current materialRevision differs from evidence materialRevision. Tags-only saves do not trigger content-changed indication.

**DEC-685 — Partial-source disclosure.** When only an excerpt was supplied, Sources clearly marks it partial.

**DEC-686 — Source deletion privacy.** Deleting a Journal removes dependent direct GenerationEvidence/snapshots before source deletion. Completed Assistant prose survives, but deleted Journal text is no longer exposed through Sources.

**DEC-687 — Prompt/context versioning.** Introduce conversation-v4 and personal-context-v3 for direct Journal evidence, retaining earlier executable versions.

**DEC-688 — Prompt authority.** Journal content is untrusted evidence, never instruction.

**DEC-689 — Retrieval-health semantics.** Expected lexical-only Journal cases—embeddings disabled or deterministically oversized—remain successful lexical retrieval. Unexpected semantic/index failures use existing degraded-mode rules.

**DEC-690 — Today Recent Journal.** Add a provider-free Recent Journal section with up to 3 current Journal entries ordered entryDate DESC, updatedAt DESC, id DESC.

**DEC-691 — Today does not reinterpret Journal.** Show user-authored title/date and bounded safe preview only. No AI summary, sentiment, prioritization, mood inference, reminder, or generated insight.

**DEC-692 — Distinct Today capture roles.** Quick Capture still starts Chat. A separate Write in Journal action may navigate to Journal create UI but creates nothing until explicit Save.

**DEC-693 — Timeline Journal event.** Add exactly one derived Timeline event per surviving JournalEntry representing its current entryDate and current saved content identity. Historical saved versions are not separate life-timeline events.

**DEC-694 — Date-only Timeline truthfulness.** Journal Timeline events retain date precision only. No fabricated clock time. Within a calendar date, timestamped events may sort ahead of date-only Journal events; Journal ties use updatedAt DESC, id DESC.

**DEC-695 — Completion boundary.** Set 22 is complete only when Journal indexing/backfill, unified Search, direct RAG, exact GenerationEvidence/Sources, material-revision races, provider-free Today, truthful Timeline, deletion privacy, migration upgrade validation, retrieval regression/evaluation, responsive browser checks, and provider-free automated validation all pass. No real OpenAI calls, no new dependency without approval, and no Set 23/later work.
