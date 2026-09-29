# Journal ↔ Memory Provenance Architecture — Phase 7 / Set 21

> Set 21 authority: [the approved implementation amendment](../decisions/phase-7-set-21-implementation-amendment.md) extends extraction to typed Journal entry/version sources. Exact source versions remain immutable; eligibility follows private materialRevision across tags-only saves. Material edits remove stale Journal support synchronously. Message v1 behavior remains unchanged.

## Core invariant

Journal is canonical user-authored evidence. Memory derived from Journal must always be traceable to the exact immutable saved Journal version that supported it.

## Source model

The existing Memory pipeline must accept exactly one extraction source shape per EXTRACT_MEMORIES Job:

1. USER Message, or
2. current JournalEntryVersion.

Do not add a second worker system.

The exact Prisma columns, typed composite foreign keys, CHECK constraints, and indexes must follow repository ownership conventions and be proposed during planning before implementation.

## Provider boundary

Provider work remains outside database transactions.

Journal Save must not wait for provider work. The durability boundary is:

canonical Journal save
→ stale-support privacy cleanup when required
→ durable extraction Job scheduling
→ commit
→ asynchronous extraction/reconciliation

If scheduling cannot durably commit with the save, the save must not falsely report success.

## Journal extraction context

The Memory extractor receives:

- exact saved body,
- optional title,
- entryDate,
- bounded source metadata needed to interpret the content.

Tags may be passed only as metadata. A tag alone cannot justify a Memory candidate.

entryDate may ground relative wording but may not invent unsupported temporal precision.

## Version fencing

A Journal extraction Job binds to the exact JournalEntry and JournalEntryVersion that were current when scheduled.

Before provider dispatch and before committing extraction/reconciliation effects, validate:

- JournalEntry still exists;
- JournalEntryVersion still exists;
- version still belongs to the entry;
- version is still the intended current source;
- owner/source identity and required revision/fencing tokens still match.

A stale source must not spend provider work when staleness is discoverable before dispatch.

A provider response that becomes stale after dispatch must fail the final fence and write no new provenance/Memory effects.

## Rapid edits

When a newer Journal version is saved:

- obsolete pending extraction work for older versions should be coalesced/marked stale without consuming provider calls;
- processing work may finish transport but cannot commit stale effects after source fencing;
- only the latest intended current version may create new Journal-derived Memory support.

## Provenance semantics

MemoryProvenance must identify:

- conceptual JournalEntry,
- exact JournalEntryVersion.

This is version-specific evidence, not a pointer only to mutable current Journal state.

## Material edits and source cleanup

For body/title/entryDate changes:

1. validate ownership and resource version;
2. create new immutable Journal version and make it current;
3. remove provenance from prior versions of that same Journal entry;
4. for each affected Memory that loses its final surviving source, delete the Memory using existing privacy-safe deletion orchestration, including derived artifacts;
5. schedule extraction for the new current Journal version;
6. commit atomically/under the existing user-lock transaction model as required for correctness.

The exact transaction decomposition must preserve the established rule that provider calls never occur in transactions.

Tags-only edits do not remove Journal provenance and do not schedule re-extraction.

## Failed extraction

If extraction/reconciliation later fails:

- the Journal save remains canonical;
- removed stale provenance stays removed;
- deleted unsupported Memories are not resurrected;
- processing status is visible;
- manual Retry follows existing bounded retry policy and only targets the current valid Journal version.

## Permanent Journal deletion

Deletion must:

- respect owner and X-Resource-Version rules;
- invalidate/cancel active Journal extraction work as supported by current Job semantics;
- remove Journal-derived provenance before restrictive source deletion;
- delete unsupported Memories and their derived artifacts;
- delete Journal versions and JournalEntry;
- leave no recoverable deleted Journal text in provenance or derived infrastructure.

## Set 21 boundary

Do not directly index JournalEntry or JournalEntryVersion in SearchDocument yet.

Do not add Journal as a GenerationEvidence source yet.

Do not add Journal cards to unified Search, Today, Timeline, or Sources yet.

Journal-derived Memory continues to participate in those existing surfaces because Memory already does.
