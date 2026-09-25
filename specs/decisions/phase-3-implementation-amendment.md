# Phase 3 implementation amendment

Status: explicitly approved by the user on 2026-09-24. This amendment takes precedence over conflicting earlier wording. Phase 3 only; no embeddings, SearchDocument, RAG, Assistant Sources, Redis/BullMQ, separate workers, Journal, Goals/Projects, tags/graphs, agents, or automations.

## Source persistence and privacy

Atomically persist each new USER Message and its unique EXTRACT_MEMORIES Job in the existing idempotent transaction. Chat never waits for processing and worker failure cannot change Message persistence or generation behavior. No historical backfill; pre-Phase-3 Messages have null processing summaries.

Users cannot delete individual versions. Source deletion is a privacy cascade: remove an unsupported non-active historical version, preserving supported active versions. Never renumber surviving versions or reuse deleted ordinals. If the active version loses all valid provenance, delete the entire conceptual Memory and all dependent versions, provenance, receipts/payloads and relations; never restore an older representation. Clear incoming supersession links without reactivating predecessors.

## Dates, authorship, and lifecycle

Validity uses nullable PostgreSQL DATE bounds; validUntil is inclusive. Preserve meaningful time-of-day in content and leave an unrepresentable date bound null. Life change creates a new Memory and records supported dates there; existing immutable versions remain unchanged. Supersession uses SUPERSEDED and supersededByMemoryId, without synthetic AI closing versions. Explicit user correction can revise historical dates by creating another version.

Manual Add uses USER_CREATED, confidence 1.000, aiImportance 3 and optional userImportance. Correction uses USER_CORRECTION, confidence 1.000, copies previous aiImportance and preserves userImportance. AI can add support to archived Memory but cannot restore or semantically replace ARCHIVED/SUPERSEDED records. User correction preserves lifecycle. Recurrence of a superseded state creates a new temporal Memory.

## Schema and integrity

Exactly four new models: Memory, MemoryVersion, MemoryProvenance, Job. Approve User.memoryRevision (separate from profile version), Memory/version idempotency references, role-enforcing Message keys, Job timezone/locale/prompt/model/lease fields, lexical index, partial indexes, and deferred checks/triggers. Physically nullable activeVersionId must select a valid owned version at transaction completion. Typed USER_MESSAGE provenance can reference only an owned USER Message. Manual provenance uses no Message. Excerpts must exactly match target text; optional offsets are Unicode code-point positions.

Increment memoryRevision for canonical Memory/provenance mutations invalidating reconciliation. Job outcomeSummary has a fixed bounded application-defined counts-only schema; never raw JSON from the provider, candidates, personal text, prompts, excerpts, or reasoning.

## Processing contracts and defaults

Separate Aevum-owned extraction and reconciliation boundaries use strict Structured Outputs, store:false, no tools/provider conversation state, and temporary in-memory candidates. Prompt versions are memory-extraction-v1 and memory-reconciliation-v1 and both are persisted on Jobs. Zero candidates succeeds. Exactly NEW, DUPLICATE, SUPPORTS_EXISTING, UPDATES_EXISTING, CONTRADICTS_EXISTING; life change is NEW with a validated supersession target. Hashes optimize matching only. Provider work happens outside transactions; final writes revalidate source, lease, revision, versions and lifecycle.

Configurable defaults: model defaults to Chat configuration, reasoning medium, input budget 32768, provider max_output_tokens **32768** (headroom, not target); 10 candidates; content 2000 characters, excerpt 1000, temporal expression 500; six preceding Messages within 2048 tokens, complete target retained; 20 matching Memory representations. No truncation of target source.

Worker defaults: poll 2s, concurrency 1/API process, one processing extraction/User enforced in PostgreSQL, lease 60s, heartbeat 15s, provider timeout 120s, attempt deadline 300s, three automatic attempts total, retries after 5s then 30s with bounded jitter, graceful shutdown 10s, manual retry cooldown 60s. Manual retry preserves logical lineage and lifetime attemptCount and grants **one** additional attempt by increasing the allowed-attempt ceiling by one. Claims use SKIP LOCKED and leases use token fencing; a worker losing its lease cannot commit.

## API, UI, and verification

Approve /memories list/detail/versions/version-provenance, Add, corrections, metadata PATCH and permanent DELETE; /messages/:id/memory-processing GET and /retry POST. Active-only default list ordered updatedAt DESC, id DESC; pagination 20/max100. Existing strict DTOs, ownership, Problem Details, CSRF, X-Resource-Version and Idempotency-Key conventions apply. Add/correction/retry require idempotency. Mutable Memory and retry operations require resource versions. Deletion retires and scrubs receipts.

Basic Memories UI and Message processing summaries with bounded polling only. Four public Job states; no worker internals. Keyless startup/manual management work; processing fails safely and can be explicitly retried. Metadata-only logging.

All automated tests use fake providers and spend no credits. Run full regression, fresh/upgrade/drift checks and bounded non-sensitive real smoke. Existing development key reuse is approved for at most six extraction Jobs and twelve Memory-provider requests; never print, modify, expose or commit the key. Stop before embeddings/Search/RAG; update CODEX_PROGRESS.md with actual results.
