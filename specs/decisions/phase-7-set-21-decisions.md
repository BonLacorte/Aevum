# Aevum Phase 7 / Set 21 — Approved Decisions

Status: Approved by the user.

Decision range: DEC-576–635.

These decisions define the Set 21 Journal Domain & Capture Architecture. They supersede any conflicting older wording for this set.

## Scope and role

**DEC-576 — Set 21 boundary.** Implement the canonical Journal domain, explicit-save capture/editing, immutable saved versions, tags, Memory extraction/provenance integration, deletion/privacy behavior, REST/OpenAPI, and responsive Journal UI. Direct Journal SearchDocument/RAG/Sources/Today/Timeline integration is deferred to the next retrieval-integration set.

**DEC-577 — Journal remains secondary to Chat.** Chat remains Aevum's primary capture surface. Journal is a deliberate long-form reflective surface, not the default capture flow.

**DEC-578 — User-authored only.** Durable Journal content may only be created or edited through explicit user action. Assistant output, Memory extraction, agents, and background jobs may not create or rewrite Journal entries in V1.

## Canonical Journal entry

**DEC-579 — Canonical entity.** JournalEntry is canonical user-owned data. Each JournalEntry belongs to exactly one authenticated User; ownership is never client-supplied.

**DEC-580 — User-visible fields.** Current Journal state consists of entryDate, optional title, required body, and tags.

**DEC-581 — Calendar date.** entryDate is PostgreSQL DATE, not a timestamp.

**DEC-582 — Default date.** If omitted at creation, the server derives entryDate from the user's configured IANA timezone and current local calendar date.

**DEC-583 — Editable date.** The user may change entryDate; this never rewrites createdAt.

**DEC-584 — Multiple entries per date.** Zero, one, or many Journal entries may share the same date.

**DEC-585 — Optional title.** Title is optional, user-authored, trimmed, at most 200 Unicode code points. Empty/whitespace-only becomes null. No AI-generated title.

**DEC-586 — Required body.** Body is required user-authored Markdown/text, 1–20,000 Unicode code points, and whitespace-only content is invalid.

**DEC-587 — No silent truncation.** Out-of-bounds title/body/tags are rejected, never silently truncated or summarized.

**DEC-588 — Markdown safety.** Canonical body stores the accepted user Markdown exactly. Display uses the existing sanitized Markdown pipeline. Raw HTML/JavaScript must not execute.

## Journal tags

**DEC-589 — Journal-local tags.** Tags are user-authored Journal metadata only. Set 21 does not create a generic cross-domain tagging system.

**DEC-590 — Tag bounds.** 0–20 tags per entry, each 1–50 Unicode code points after trimming.

**DEC-591 — Set semantics.** Tags are a set, not a semantically ordered list. Duplicates after approved normalization are stored once.

**DEC-592 — Normalization behavior.** Preserve the first user-visible trimmed spelling. Duplicate comparison uses server-owned Unicode normalization plus case-insensitive comparison. No AI tag generation. The exact normalization algorithm must follow an existing repository convention if one exists; otherwise Codex must surface it as a material ambiguity before implementation.

**DEC-593 — No standalone Tag resource.** Set 21 exposes no separate Tag CRUD lifecycle.

## Explicit save and drafts

**DEC-594 — Explicit Save.** Journal has no server-side autosave. Nothing becomes canonical until the user explicitly chooses Save.

**DEC-595 — Draft privacy.** Unsaved drafts remain only in current in-memory UI state. Do not persist them to localStorage, IndexedDB, cookies, or server storage in V1.

**DEC-596 — Dirty-navigation warning.** Where practical, leaving a dirty Journal editor warns the user rather than silently discarding the draft.

## Immutable saved versions

**DEC-597 — Initial save.** A successful initial Save atomically creates the JournalEntry and its first immutable JournalEntryVersion.

**DEC-598 — Immutable versions.** Every successful semantic Journal save creates an immutable JournalEntryVersion representing the exact saved state.

**DEC-599 — Version snapshot.** A Journal version snapshots at least entryDate, title, body, tags, ordinal/version identity, and saved timestamp.

**DEC-600 — Stable conceptual identity.** Editing preserves the same JournalEntry.id.

**DEC-601 — Current version.** Exactly one saved version is current for each surviving JournalEntry. Current APIs/UI read the canonical current state.

**DEC-602 — Resource version.** JournalEntry also has the standard monotonic resource version used by X-Resource-Version. Journal content version ordinal and resource version may be represented separately internally.

**DEC-603 — Read-only history.** Journal detail exposes saved version history.

**DEC-604 — Historical immutability.** Historical Journal versions cannot be patched or individually deleted in V1.

**DEC-605 — No one-click revert.** Set 21 adds no special Revert operation. Historical records are never rewritten.

**DEC-606 — No-op save.** An edit Save resolving to the exact same canonical snapshot after validation/normalization returns current state without creating a new Journal version, incrementing resource version, or scheduling Memory processing.

**DEC-607 — Material edit.** Changing body, title, or entryDate creates a new Journal version, increments Journal resource version exactly once, and schedules fresh Memory processing.

**DEC-608 — Tags-only edit.** Tags-only changes create a new Journal version and resource-version increment, but do not schedule Memory re-extraction.

## Lifecycle and REST semantics

**DEC-609 — No Journal lifecycle state.** Journal entries have no ACTIVE/ARCHIVED/etc. state in Set 21.

**DEC-610 — Permanent deletion.** Journal supports permanent deletion with explicit confirmation. No soft-delete or DELETED state.

**DEC-611 — Creation idempotency.** POST /api/v1/journal-entries requires existing Idempotency-Key behavior.

**DEC-612 — Optimistic concurrency.** Edit and permanent delete require current X-Resource-Version. Ownership is checked before stale-version conflicts.

**DEC-613 — Strict DTOs.** Clients cannot supply userId, IDs, timestamps, version counters, current-version pointers, Memory-processing state, or unknown fields.

**DEC-614 — List ordering.** Default Journal ordering is entryDate DESC, updatedAt DESC, id DESC.

**DEC-615 — List filters.** Set 21 filtering is limited to date range and tag labels. Full-text/semantic Journal search is deferred.

**DEC-616 — Pagination.** Journal uses existing signed owner/filter-bound cursor shape and repository default/max page sizes.

**DEC-617 — Routes.** Frontend route is /journal. REST resource root is /api/v1/journal-entries.

## UI

**DEC-618 — Journal UI.** Provide responsive list, create, detail, edit, date selection, tags, version history, permanent delete, and processing-status/error states.

**DEC-619 — No journal-adjacent extras.** No prompts, mood scores, streaks, gratitude templates, habits, calendar heatmaps, attachments, photos, files, voice, PDFs, or handwriting in Set 21.

## Memory extraction and provenance

**DEC-620 — Journal is a valid user-authored Memory source.** Journal becomes eligible for the existing Memory extraction/reconciliation system. Assistant-authored content remains ineligible.

**DEC-621 — Version-specific provenance.** Journal-derived MemoryProvenance identifies both the conceptual JournalEntry and the exact immutable JournalEntryVersion that supplied the evidence.

**DEC-622 — Extraction input.** Extraction receives exact saved body plus title and entryDate as bounded source context. Tags may be metadata but may not independently justify a Memory candidate.

**DEC-623 — Date grounding.** entryDate may ground statements such as “today” within that Journal version, but the system must not fabricate temporal precision beyond user text and the calendar date.

**DEC-624 — Save is not blocked by AI.** Journal creation/edit succeeds once canonical persistence and durable processing scheduling succeed. It never waits for extraction or reconciliation provider work.

**DEC-625 — Reuse PostgreSQL Jobs.** Extend EXTRACT_MEMORIES to support exactly one supported user-authored source shape: USER Message or current JournalEntryVersion. No Redis/BullMQ/new queue.

**DEC-626 — Job binding.** Journal extraction Jobs bind to exact Journal entry/version/revision. Before provider work or persistence, revalidate ownership, existence, and that the version remains the intended current source.

**DEC-627 — Rapid edits.** If a newer Journal version is saved before older pending work starts, obsolete pending work becomes stale/coalesced without spending a provider call. Only the latest current version may create new Journal-derived support.

**DEC-628 — Old-version support stops being current.** When body, title, or entryDate is replaced by a new saved version, provenance supplied by older versions of that same Journal entry no longer counts as current support.

**DEC-629 — Synchronous stale-support cleanup.** On a material Journal edit, remove older-version Journal provenance during the canonical edit transaction/orchestration. Any derived Memory that loses its final surviving source is permanently removed with its derived artifacts before new asynchronous extraction runs.

**DEC-630 — Rationale for immediate cleanup.** Aevum must not continue treating explicitly corrected/replaced Journal text as current factual support while asynchronous extraction is pending. The corrected version may later recreate/support an equivalent Memory through normal reconciliation.

**DEC-631 — Extraction failure after edit.** A failed new-version extraction does not roll back the canonical Journal save and does not resurrect stale provenance. UI shows failed processing and permits existing bounded manual Retry semantics for the current version.

**DEC-632 — Journal deletion privacy.** Permanent Journal deletion removes versions, Journal-derived provenance, pending/processing Journal Jobs, and any Memory that loses its last surviving source, following existing Memory privacy/deletion rules.

**DEC-633 — No stale resurrection.** Late worker/provider results for edited or deleted Journal sources must fail source/version fences and may not recreate provenance, Memory, SearchDocument, or other personal data from stale source text.

## Set boundary and completion

**DEC-634 — Direct retrieval deferred.** Journal itself is not yet directly added to SearchDocument, unified Search, Chat RAG/GenerationEvidence/Sources, Today, or Timeline in Set 21. Journal-derived Memories participate through the existing Memory system. Direct Journal retrieval integration is a separate next SDD gate.

**DEC-635 — Completion boundary.** Set 21 requires canonical Journal/version persistence, explicit-save UI, tags, optimistic concurrency/idempotency, exact Journal-source Memory provenance, edit/delete cleanup, stale-job fencing, migration upgrade validation, owner isolation, Phase 1–6 regression coverage, responsive browser verification, and provider-free automated testing. No live OpenAI calls, no new dependencies without approval, and no Set 22/later work.
