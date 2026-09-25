# Retrieval Evaluation Specification

**Status:** Approved for Phase 4

Validate retrieval quality before wiring retrieval into Chat.

Use deterministic synthetic, non-personal fixtures. Normal CI must not call OpenAI, require real personal data, or spend API credits.

Automated tests use a deterministic fake `EmbeddingProvider` with known vectors.

Measure at least:

```text
recall@k
MRR (or equivalent ranking-quality metric)
```

Evaluation cases must include exact lexical matches, semantic paraphrase-like Memory matches, irrelevant rejection, authority/importance as post-relevance ranking signals, archived/superseded filtering, Assistant Message exclusion from PERSONAL_CONTEXT but inclusion in USER_SEARCH, stale MemoryVersion document rejection, missing vectors, mixed vector-space exclusion, and lexical-only degraded mode.

A real OpenAI embedding smoke test requires separate explicit authorization, uses bounded non-sensitive synthetic content, is not required by CI, and does not persist query history.
