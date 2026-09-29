Phase 7 / Set 21 implementation plan is approved with the following required clarifications. Record them before implementation in specs/decisions/phase-7-set-21-implementation-amendment.md, reconcile superseded root-SDD wording identified during planning, and then implement Set 21 only.

1. Material revision / tags-only saves
   Approve the proposed private materialRevision.
   materialRevision represents only extraction-relevant Journal state:

- entryDate
- title
- body
  Initial Save starts at material revision 1.
  A change to body, title, or entryDate increments material revision exactly once.
  A tags-only save creates a new immutable JournalEntryVersion and increments the public Journal resource version, but preserves material revision.
  An exact no-op changes none of them.
  Journal extraction Jobs remain bound to the exact immutable JournalEntryVersion whose content was supplied to the provider. Provenance also retains that exact immutable source version.
  Extraction eligibility is fenced by the JournalEntry's current material revision, not merely by whether the Job's immutable source version is still the latest saved version.
  Therefore a tags-only save does not invalidate pending/in-flight extraction or existing provenance when the source version's material revision still equals the entry's current material revision.
  Do not rewrite provenance to the newer tags-only version: the earlier immutable version is the truthful source that supplied the extraction evidence.
  A body/title/entryDate change immediately invalidates all older material revisions and follows DEC-628–631 stale-support cleanup semantics.
  materialRevision is internal processing identity only. Do not expose it as a user-facing version or concurrency token.

2. Tag normalization and persistence
   Approve paired PostgreSQL tags / tagKeys arrays on each immutable JournalEntryVersion.
   Display tag normalization:

- trim leading/trailing whitespace only;
- preserve the remaining user-visible spelling.
  Comparison key normalization is:
  NFKC → trim → collapse internal Unicode whitespace runs to one ASCII space → JavaScript String.prototype.toLowerCase().
  This is not locale-sensitive casing and must not be described as full Unicode case folding.
  Tag limits remain 0–20 tags, each display value 1–50 Unicode code points after trimming.
  For duplicate normalized keys in one submitted list, the first submitted occurrence supplies the retained display spelling.
  Array ordering has no semantic significance.
  Same normalized key set + same retained display spellings in a different order is a no-op.
  A changed retained display spelling for an existing key is a tags-only save.
  Added or removed normalized keys are tags-only saves.
  Database constraints must enforce paired array cardinality, count limits, nonempty/valid display values and keys, and uniqueness of normalized keys. The application/shared validation path owns exact normalization-key computation.

3. Journal list tag filters
   Multiple tag filters use AND semantics: a Journal entry must contain every requested normalized tag key.
   Date filters are inclusive.
   Keep filters limited to the approved date-range and tag behavior.
4. Obsolete Journal extraction Jobs
   Reuse the existing FAILED terminal Job state with internal error code MEMORY_SOURCE_STALE.
   For obsolete pending Journal extraction work:

- transition to FAILED;
- do not increment attemptCount;
- clear any lease fields;
- do not permit Retry;
- exclude it from the current Journal processing summary.
  For obsolete PROCESSING work:
- transition/fence it as stale;
- clear/fence its active lease;
- best-effort abort an in-flight provider transport when practical;
- preserve attemptCount;
- final lease/source/material-revision validation must prevent all stale durable effects.
  Permanent Journal deletion removes its Journal extraction Jobs.
  Do not add another Job status.

5. Journal prompt versioning
   Preserve existing Message behavior under:

- memory-extraction-v1
- memory-reconciliation-v1
  Add Journal-aware:
- memory-extraction-v2
- memory-reconciliation-v2
  Keep the existing structured output schemas and reconciliation outcomes unless an actual incompatibility is discovered and escalated.
  Journal provider context may include exact body, optional title, entryDate, and bounded approved temporal/locale context.
  Tags are omitted from provider input in Set 21 and cannot independently influence extraction.

6. Migration split
   Approve two additive migrations because the existing PostgreSQL enum-expansion pattern requires the new USER_JOURNAL enum value to be committed before later constraints use it:
1. add USER_JOURNAL to ProvenanceOrigin;
1. add Journal tables plus Journal provenance/Job/receipt fields, constraints, triggers, and indexes.
   Historical migrations remain unchanged. No migration backfill, database reset, or provider call.
1. Version history and processing API
   Approve:

- GET /api/v1/journal-entries/:id/versions
- GET /api/v1/journal-entries/:id/versions/:versionId
  History list responses remain summary-sized; exact historical body loads lazily from the detail endpoint.
  Approve the proposed version-bound processing Retry endpoint. The supplied versionId must be the current saved Journal version presented by the client. The service resolves the applicable current material-processing lineage. Historical versions cannot be manually retried.

8. Provenance offsets
   Journal sourceStart / sourceEnd are zero-based, end-exclusive Unicode code-point offsets into the exact immutable Journal body.
   sourceExcerpt must correspond to that body.
   Title and entryDate may provide interpretation context but may not be represented as invented body excerpts.
   Tags are not provenance evidence.
9. Remaining implementation plan
   The remainder of the submitted plan is approved, including:

- JournalEntry + immutable JournalEntryVersion;
- stable conceptual Journal identity;
- current-version integrity;
- explicit Save/no autosave;
- Idempotency-Key creation;
- X-Resource-Version edit/delete;
- signed owner/filter-bound pagination;
- synchronous stale Journal provenance cleanup on material edits;
- last-source Memory deletion and existing derived-artifact cleanup;
- shared Message/Journal provenance cleanup path;
- same PostgreSQL Job worker;
- source/lease/material-revision fences;
- responsive /journal;
- immutable history inspection;
- permanent deletion;
- deterministic fake-provider validation;
- fresh install and populated Set 20 migration validation;
- complete Phase 1–6 regression validation;
- no new dependency.
  Correct the stale Set 20 “uncommitted” statement in CODEX_PROGRESS.md during implementation reporting.
  No real OpenAI/provider calls are authorized.
  Do not implement Journal SearchDocument indexing, unified Search Journal results, Journal RAG/GenerationEvidence/Sources, Journal Today/Timeline integration, autosave, persistent drafts, standalone Tags, AI-authored Journal content, templates/moods/streaks/habits, attachments/media, Tasks, reminders, agents, automations, StoryOfMe, or Set 22/later functionality.
  Maintain CODEX_PROGRESS.md. Stop after complete Set 21 validation and provide the implementation/validation report.
