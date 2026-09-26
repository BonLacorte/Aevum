# Unified Search Domain — Set 20

Authority: DEC-551–565 and DEC-575.

## Purpose

Unified Search exposes the existing retrieval foundation directly to the authenticated user without adding an LLM answer layer.

## Sources

Search may return:

- Memory
- Goal
- Project
- Message (USER or ASSISTANT)

Default Search spans all supported surviving lifecycle states. Historical results carry clear lifecycle labels.

## Endpoint

Conceptual contract:

```text
GET /api/v1/search?q=...
```

The endpoint is owner-scoped, authenticated and read-only. Query/filter/pagination state is ephemeral.

## Query behavior

- Execute on explicit submit/Enter and explicit filter/pagination actions.
- Use existing bounded retrieval query limits.
- Oversized explicit Search is a validation error; never truncate silently.
- No LLM rewrite/classifier/reranker/HyDE/multi-query/summarizer.
- Memory/Goal/Project: hybrid lexical + semantic when compatible vectors are available.
- Message: lexical only.
- Semantic failure degrades to lexical.

## Ranking

Ranking remains relevance-first. Source type alone cannot dominate. Lifecycle/recency adjustments may only apply after relevance qualification.

## Result contract

Expose canonical source identity/type, safe snippet, lifecycle/status, relevant canonical time/date fields and navigation metadata. Never expose vectors, internal SearchDocument IDs, RRF/cosine values, candidate diagnostics or provider details.

Pagination is opaque and binds query, filters and sort/rank semantics. It is not a frozen snapshot under concurrent user edits.

## Filters

V1 filters are limited to source type and relevant lifecycle/status values. No saved search, tags DSL, boolean syntax or natural-language query planning.

## Privacy

Do not persist Search queries, query embeddings, candidate lists or search sessions as user data in Set 20.
