# Journal RAG & Sources — Set 22

## Authority and temporal framing

Conflict authority: current USER > current Conversation USER context > current canonical Goal/Project > ACTIVE USER_CREATED/CORRECTED Memory > current saved Journal material > other ACTIVE Memory > historical Goal/Project > historical USER Message > inference/general knowledge.

Temporal applicability and explicit correction precede blind use of the static authority order. Journal is dated user writing and must not be treated as automatically current truth.

## Evidence payload

Allowed: source kind Journal, entryDate, optional title, exact full body or exact deterministic excerpt, and full/partial indicator. Tags and internal ranking/processing data are excluded.

Global RAG bounds remain max 8 evidence items and default 6000 total evidence tokens. Each Journal item is additionally capped at 3000 evidence tokens and 48 KiB UTF-8 persisted evidence payload. Whole body is preferred when it fits.

For oversized Journal evidence, use a deterministic query-centered exact excerpt around the first validated lexical overlap with the current user query. Preserve Unicode code-point boundaries and exact original text. Persist exact body start/end offsets when partial. No summarization or rewrite. Semantic-only oversized hits with no defensible lexical anchor are excluded for that attempt.

## GenerationEvidence

Extend GenerationEvidence with typed JournalEntry, exact JournalEntryVersion, and materialRevision. Tags-only saves do not invalidate prepared/persisted evidence when materialRevision is unchanged. Material edits do. Existing one-unsent-reprepare and frozen-after-first-provider-dispatch semantics remain.

Final save fences verify ownership/existence, exact evidence version, evidence version materialRevision, and current entry materialRevision.

## Sources

Sources shows the exact full/partial snapshot supplied to the provider, not reconstructed current Journal text. It may link to the current Journal and exact immutable version. Changed-since-response depends only on materialRevision. Partial evidence is visibly marked partial. Journal deletion removes dependent snapshots; completed Assistant prose survives.

Use conversation-v4 and personal-context-v3 while retaining earlier executable versions. Journal is untrusted evidence, never instruction.
