# Personal Data Export — Phase 8 / Set 23

Format: `aevum-export-v1`, UTF-8 NDJSON/JSONL. First record manifest; final record completion marker with per-type counts.

One export is one repeatable-read snapshot. Stream bounded pages with HTTP backpressure, abort promptly on disconnect, retain no server artifact.

Include surviving canonical account/profile/non-secret identity metadata, Conversations, Messages, JournalEntry/Versions, Goals, Projects, Memory/Versions/Provenance, MemoryGoalRelation, MemoryProjectRelation, and GenerationEvidence needed for saved Sources.

Exclude Sessions/auth secrets, Jobs, IdempotencyRecords, SearchDocument/vector/index state, Today/Timeline/Search presentations, GenerationAttempt operational internals, prompts/raw provider content, logs, and deleted information.

Use fixed record-type order and deterministic within-type ordering. Timestamps use UTC ISO-8601; date-only values remain YYYY-MM-DD. No import/restore is implemented in Set 23.
