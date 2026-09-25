# Phase 3 Memories Feature Specification

**Status:** Approved

## Required UI

- Memories list.
- Memory detail.
- Current type/content/status/effective importance.
- Provenance/source view.
- Version history.
- Add Memory.
- Correct Memory.
- User importance override.
- Archive / restore.
- Permanent delete.
- Source processing status.
- Retry failed Memory processing.

Memory detail must let the user understand what Aevum currently represents, what historical versions existed, whether the representation was AI-extracted or user-authored, and where it came from.

Manual Add Memory creates Memory + initial MemoryVersion + USER_CREATED provenance. No fake Chat Message.

Correction creates a new MemoryVersion with USER_CORRECTION provenance. Old semantic history remains intact.

User importance override is metadata and does not create a semantic version.

Archived Memory can be restored. SUPERSEDED is historical and is not manually restored as Archive.

Permanent deletion removes Memory, versions, provenance, and dependent artifacts. No individual version delete.

Processing UI may show:

```text
PENDING
PROCESSING
COMPLETED
FAILED
```

A failed extraction may expose Retry Memory Processing. Chat Message itself remains successful.

Do not expose lease/worker internals, raw provider errors, or hidden candidates.

## Explicit Non-Goals

No:

- embeddings;
- semantic Search;
- RAG;
- Assistant Sources UI;
- pattern detection;
- proactive AI;
- Journal;
- generic Memory tags/entity graph;
- Goal/Project auto-creation.
