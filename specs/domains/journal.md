# Journal Domain — Phase 7 / Set 21

> Set 21 authority: [the approved implementation amendment](../decisions/phase-7-set-21-implementation-amendment.md) extends extraction to typed Journal entry/version sources. Exact source versions remain immutable; eligibility follows private materialRevision across tags-only saves. Material edits remove stale Journal support synchronously. Message v1 behavior remains unchanged.

## Purpose

Journal is Aevum's deliberate long-form, user-authored capture surface. Chat remains the primary capture surface. Journal is canonical personal data and may serve as evidence for durable Memory.

## Conceptual model

### JournalEntry

A JournalEntry is the stable conceptual record.

Required conceptual fields:

- id
- userId
- currentVersionId
- version (resource version for optimistic concurrency)
- createdAt
- updatedAt

Current user-visible state is represented by the current immutable JournalEntryVersion.

### JournalEntryVersion

Each successful semantic save creates an immutable version.

Each version snapshots:

- entryDate (DATE)
- nullable title
- body
- tags
- ordinal/version identity
- savedAt / createdAt
- ownership and parent entry identity

Exactly one version is current for each surviving JournalEntry.

Historical versions are read-only and are not individually deletable in V1.

## Validation

- entryDate: strict calendar date; creation default comes from server-derived current local date in the user's configured IANA timezone.
- title: nullable; trim; 1–200 Unicode code points when present; whitespace-only becomes null.
- body: required; 1–20,000 Unicode code points; whitespace-only invalid.
- tags: 0–20; each trimmed 1–50 Unicode code points.
- no silent truncation.

Canonical accepted Markdown is stored as the user supplied it after the specified validation behavior. Rendering is sanitized.

## Save semantics

Initial Save atomically creates JournalEntry + version 1.

Edit Save:

- exact no-op after canonical comparison: no new version, no resource-version increment, no processing Job.
- body/title/entryDate change: new immutable version, one Journal resource-version increment, stale Journal provenance cleanup, durable Memory extraction Job.
- tags-only change: new immutable version and one resource-version increment, but no Memory extraction Job.

## Tags

Tags are Journal-local metadata, not standalone domain objects and not a cross-domain taxonomy.

They are semantically a set. Preserve the first user-visible spelling while comparing duplicates using the approved server-owned normalization/case-insensitive policy.

If the repository has no existing exact normalization convention, implementation must stop that affected part and request approval rather than inventing one.

## API shape

Conceptual routes under `/api/v1`:

- `GET /journal-entries`
- `POST /journal-entries`
- `GET /journal-entries/:id`
- `PATCH /journal-entries/:id`
- `DELETE /journal-entries/:id`
- `GET /journal-entries/:id/versions`
- `GET /journal-entries/:id/versions/:versionId` only if needed for the approved read-only history UX; Codex must inspect existing API conventions before proposing it.

Create uses Idempotency-Key.

PATCH and DELETE use X-Resource-Version.

Lists:

- order by entryDate DESC, updatedAt DESC, id DESC
- filters limited to date range and tags
- signed owner/filter-bound cursor
- existing default/max page sizes

## Deletion

Journal deletion is permanent.

Delete the canonical entry and all Journal versions only after privacy orchestration removes:

- Journal-derived Memory provenance,
- stale/current Journal extraction Jobs,
- any derived Memory that loses its last surviving source,
- all corresponding Memory-derived artifacts required by existing privacy rules.

No Journal tombstone text remains.
