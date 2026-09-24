# Aevum SDD Decision Addendum — DEC-229 through DEC-313

**Status:** Approved  
**Scope:** Phase 3 — Memory Foundation

## Memory Domain & Provenance — DEC-229 through DEC-263

- **DEC-229** Separate stable `Memory` identity/lifecycle from immutable semantic `MemoryVersion`.
- **DEC-230** MemoryVersion has one canonical atomic `content` field.
- **DEC-231** MemoryVersion semantic fields are immutable.
- **DEC-232** `Memory.activeVersionId` explicitly identifies current representation.
- **DEC-233** Versions are monotonically increasing integers, unique per Memory.
- **DEC-234** `authorKind`: `AI_EXTRACTION`, `USER_CORRECTION`, `USER_CREATED`.
- **DEC-235** Confidence measures faithfulness to user-authored source, not objective truth.
- **DEC-236** Confidence uses 0.0–1.0.
- **DEC-237** Importance uses 1–5; effective importance is user override else AI importance.
- **DEC-238** `userImportance` belongs to Memory.
- **DEC-239** `aiImportance` belongs to MemoryVersion.
- **DEC-240** Provenance attaches to MemoryVersion.
- **DEC-241** Phase 3 origins: `USER_MESSAGE`, `USER_CREATED`, `USER_CORRECTION`.
- **DEC-242** Provenance uses explicit typed foreign keys, not generic polymorphic IDs.
- **DEC-243** Provenance may store a short exact source excerpt.
- **DEC-244** Source character offsets are optional and non-authoritative.
- **DEC-245** V1 supports explicit Add Memory with user-created provenance.
- **DEC-246** User correction creates explicit correction provenance.
- **DEC-247** Corrections do not inherit old provenance automatically.
- **DEC-248** `SUPPORTS_EXISTING` adds provenance to active version without new version.
- **DEC-249** Semantic duplicate does not create a second Memory.
- **DEC-250** Genuine life change creates a new Memory and may supersede the old one.
- **DEC-251** Explicit relative dates may be deterministically resolved from source time + user timezone.
- **DEC-252** V1 uses nullable `supersededByMemoryId`.
- **DEC-253** Superseded history is not reactivated; recurrence creates a new temporal Memory.
- **DEC-254** Archive is reversible: `ACTIVE ↔ ARCHIVED`.
- **DEC-255** No individual MemoryVersion deletion in V1.
- **DEC-256** Semantic edit creates a new MemoryVersion; metadata-only changes do not.
- **DEC-257** Type correction creates a new version.
- **DEC-258** Temporal correction creates a new version.
- **DEC-259** Goal/Project relations attach to conceptual Memory.
- **DEC-260** No generic tags/topics/entities/graph metadata in Phase 3.
- **DEC-261** No deterministic semantic “memory key”; hashes are optimizations only.
- **DEC-262** Source deletion removes provenance; if no valid provenance survives, derived Memory and artifacts are deleted.
- **DEC-263** User-created/corrected active representations cannot be silently overwritten by later AI extraction.

## Jobs, Extraction & Reconciliation — DEC-264 through DEC-313

- **DEC-264** Persisted User Message asynchronously triggers `EXTRACT_MEMORIES`; Chat never waits.
- **DEC-265** Target source is one persisted User Message plus necessary deterministic metadata.
- **DEC-266** Small bounded prior Conversation context may help interpretation; target User Message must support each candidate.
- **DEC-267** Prior Assistant Messages may aid interpretation but never become provenance.
- **DEC-268** No durable Memory may derive solely from Assistant content.
- **DEC-269** Memory extraction model is independently server-configurable.
- **DEC-270** OpenAI remains the V1 provider behind an Aevum-owned Memory processing boundary.
- **DEC-271** Extraction output is structured/schema-validated.
- **DEC-272** Extraction produces candidates, not canonical Memories.
- **DEC-273** Zero candidates is success.
- **DEC-274** No long-lived `MemoryCandidate` table in V1.
- **DEC-275** Jobs retain bounded operational metadata, not raw prompt or hidden reasoning.
- **DEC-276** Prompt version is `memory-extraction-v1`.
- **DEC-277** Extraction and reconciliation are conceptually distinct but may execute in one worker execution.
- **DEC-278** Reconciliation outcomes: `NEW`, `DUPLICATE`, `SUPPORTS_EXISTING`, `UPDATES_EXISTING`, `CONTRADICTS_EXISTING`.
- **DEC-279** `NEW` creates new Memory/version/provenance.
- **DEC-280** `DUPLICATE` creates no new canonical state.
- **DEC-281** `SUPPORTS_EXISTING` adds provenance only.
- **DEC-282** `UPDATES_EXISTING` means correction/better representation of same conceptual Memory, not life change.
- **DEC-283** Genuine life change creates a new Memory and supersedes where appropriate.
- **DEC-284** `CONTRADICTS_EXISTING` makes no destructive canonical mutation.
- **DEC-285** Unresolved contradiction does not create an “unverified conflicting Memory”.
- **DEC-286** AI may not silently override active `USER_CREATED`/`USER_CORRECTION`.
- **DEC-287** Reconciliation is strictly owner-scoped.
- **DEC-288** Matching: exact/normalized → lexical/basic search → AI semantic reconciliation; no vector dependency.
- **DEC-289** Hashes never define semantic equality.
- **DEC-290** Add durable PostgreSQL `Job`; no Redis/BullMQ.
- **DEC-291** Job states: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`.
- **DEC-292** Phase 3 implements only `EXTRACT_MEMORIES`.
- **DEC-293** One logical extraction per user + source Message + extraction prompt/version.
- **DEC-294** Claim Jobs with safe transactional PostgreSQL locking such as `FOR UPDATE SKIP LOCKED`.
- **DEC-295** PROCESSING uses recoverable leases.
- **DEC-296** Worker runs inside NestJS application process in V1.
- **DEC-297** Poll cadence is configurable.
- **DEC-298** Retries are bounded/backoff-based; deterministic invalid states do not retry forever.
- **DEC-299** Default extraction budget is 3 total attempts, configurable.
- **DEC-300** Retry exhaustion marks Job FAILED without changing Chat or inventing Memory.
- **DEC-301** User-facing processing state exposes only PENDING/PROCESSING/COMPLETED/FAILED.
- **DEC-302** Failed processing can be manually retried within the same logical extraction lineage.
- **DEC-303** Processing failure never changes Chat Message success/history.
- **DEC-304** Deleted source before processing results in terminal/no-op.
- **DEC-305** Source deletion racing processing must be revalidated before canonical commit.
- **DEC-306** NEW creation is atomic.
- **DEC-307** Correction/version update is atomic.
- **DEC-308** Genuine-life-change supersession is atomic.
- **DEC-309** No LLM/provider calls inside DB transactions.
- **DEC-310** Concurrent reconciliation re-reads/revalidates before commit.
- **DEC-311** Minimal decision audit metadata is allowed; hidden reasoning is never persisted.
- **DEC-312** Extraction never auto-creates Goal/Project.
- **DEC-313** Phase 3 adds a basic Memories UI; embeddings/Search/RAG remain later phases.
