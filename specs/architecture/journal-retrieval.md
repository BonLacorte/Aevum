# Journal Retrieval Architecture — Set 22

Journal is canonical user-authored evidence. Saved-version identity answers which immutable snapshot supplied text; materialRevision answers whether that extraction/retrieval-relevant content is still current. Tags-only saves may create a newer immutable version without invalidating an earlier immutable version that supplied unchanged title/body/date content.

## SearchDocument

Maintain exactly one Journal SearchDocument per surviving JournalEntry. It must retain typed ownership plus JournalEntry, exact JournalEntryVersion used to build the projection, and source materialRevision. Historical versions do not each receive SearchDocuments.

The deterministic projection is optional title plus a deterministic separator plus visible plain text derived from the body through the existing Markdown projection. Tags, entryDate, timestamps, IDs, materialRevision, and processing metadata are excluded from searchable/embedding text.

Initial Save schedules Journal reindex in the same canonical transaction that already schedules Memory extraction. Material edits schedule reindex. Tags-only saves do not. Provider calls remain outside transactions.

Use the existing embedding space and configuration. Oversized Journal projections still receive lexical indexing. Deterministic oversize must be recognized before provider dispatch and must not repeatedly spend embedding attempts for the same source revision/configuration. Expected lexical-only coverage is not degradation.

entryDate-only material edits reindex source identity/metadata but may reuse an exact compatible vector when title/body projection and embedding configuration are unchanged.

## Retrieval

USER_SEARCH and PERSONAL_CONTEXT use Journal current material only. Journal is lexical + semantic when a compatible vector exists, lexical-only otherwise. Final canonical hydration revalidates owner, entry, exact source version, SearchDocument materialRevision, and current entry materialRevision. Stale hits are discarded.

No provenance expansion, relation boost, graph traversal, or provenance-based cross-type suppression is added.

## Deletion

Permanent Journal deletion must remove direct GenerationEvidence, SearchDocument/vector, Journal search Jobs, existing Journal extraction Jobs and provenance, unsupported Memories/derived artifacts, Journal versions/entry, and relevant receipt payloads in privacy-safe order.
