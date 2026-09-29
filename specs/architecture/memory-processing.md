# Memory Processing Architecture

> Set 21 authority: [the approved implementation amendment](../decisions/phase-7-set-21-implementation-amendment.md) extends extraction to typed Journal entry/version sources. Exact source versions remain immutable; eligibility follows private materialRevision across tags-only saves. Material edits remove stale Journal support synchronously. Message v1 behavior remains unchanged.

**Status:** Approved for Phase 3

## Flow

```text
USER Message persisted
        ↓
enqueue EXTRACT_MEMORIES
        ↓
Chat proceeds independently
        ↓
Job worker claims work
        ↓
bounded interpretation context
        ↓
structured extraction candidates
        ↓
validation
        ↓
reconciliation
        ↓
short revalidated DB transaction
        ↓
canonical Memory persistence
```

Memory processing never blocks Chat.

## Source Authority

The target User Message is the durable source. A small bounded preceding Conversation window may be supplied only to interpret references. Prior Assistant Messages may help interpretation but can never become provenance or independently justify a Memory.

## Extraction

Use OpenAI behind an Aevum-owned Memory processing boundary.

Provide a dedicated server configuration for the Memory model, conceptually:

```text
AEVUM_MEMORY_MODEL
```

It may initially default to the Chat model.

Use repository-owned prompt version:

```text
memory-extraction-v1
```

Extraction output is structured/schema-validated.

Conceptual candidate:

```text
{
  type,
  content,
  confidence,
  aiImportance,
  validFrom?,
  validUntil?,
  sourceExcerpt?,
  sourceStart?,
  sourceEnd?,
  originalTemporalExpression?,
  resolvedTemporalValue?
}
```

No permanent MemoryCandidate table. Zero candidates is success.

## Reconciliation Outcomes

Exactly:

```text
NEW
DUPLICATE
SUPPORTS_EXISTING
UPDATES_EXISTING
CONTRADICTS_EXISTING
```

- NEW: create new Memory/version/provenance.
- DUPLICATE: no new canonical state.
- SUPPORTS_EXISTING: add provenance to active version.
- UPDATES_EXISTING: correction/better representation of same conceptual Memory, creating a new version.
- CONTRADICTS_EXISTING: no destructive canonical mutation.

A genuine life change creates a new Memory and supersedes old state where appropriate; it is not UPDATES_EXISTING.

## Matching

```text
exact / normalized checks
        ↓
lexical / basic search
        ↓
AI semantic reconciliation if needed
```

No embeddings/vector search dependency in Phase 3. Hashes may optimize exact checks but never define semantic equality.

## Transactions / Race Safety

All provider calls happen outside DB transactions.

Final persistence uses short transactions and revalidates:

- source still exists;
- source owner matches;
- current Memory/version state is still valid;
- another concurrent reconciliation did not invalidate the AI result.

Atomic operations:

- NEW: Memory + initial version + provenance + activeVersion pointer.
- Correction: new version + provenance + activeVersion update.
- Life change: new Memory/version/provenance + old supersession. Preserve existing immutable versions, including their dates; record supported dates on the new representation. Do not synthesize AI closing versions. See the Phase 3 implementation amendment.

If source deletion races processing, no canonical Memory may commit from deleted content.

## Audit

Persist only minimal operational facts such as outcome, candidateCount, affected Memory/version IDs, model, promptVersion, and safe error/status metadata.

Never persist chain-of-thought/hidden reasoning.

## No Domain Side Effects

Extraction/reconciliation never creates Goals or Projects automatically.
