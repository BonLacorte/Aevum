# Unified Search — Journal Extension

Unified Search source types become Memory, Goal, Project, Message, and Journal. Journal results represent surviving current JournalEntry state only; historical Journal versions are not independent search results.

Journal participates in lexical and compatible semantic retrieval, using the existing relevance fusion, bounded candidate windows, encrypted cursor behavior, and lexical-only/degraded semantics. Do not add a new LLM search layer.

Journal result DTO may expose canonical Journal identity, optional title, entryDate, safe relevant snippet, current tags, updatedAt, and navigation metadata. It must not expose materialRevision, vectors, scores, SearchDocument IDs, or ranking diagnostics.

Set 22 adds Journal only to existing source-type filtering. Global Journal tag/date filters are not added to unified Search; those remain on `/journal`.

Pagination semantics remain those approved in Set 20: bounded top matches, no exhaustive totals, no SearchSession/query/vector persistence, and live canonical edits may affect later pages.
