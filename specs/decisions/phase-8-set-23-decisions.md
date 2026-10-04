# Aevum Phase 8 / Set 23 — Approved Decisions

Status: Approved by the user.

Decision range: DEC-696–755.

DEC-696: Implement portable export, workspace reset, full account deletion, Data & Privacy UI, race hardening, and privacy verification; exclude import/restore, backups, scheduled exports, admin tooling, retention work, Google step-up auth, and Set 24 work.
DEC-697: Expose three distinct actions: Export my data; Delete all workspace data; Delete my account.
DEC-698: No automatic export before destructive actions.
DEC-699: Successful deletion is immediate and irreversible; no trash/grace/tombstone.
DEC-700: Guarantees apply to Aevum-controlled persistent app data, not external-provider retention.
DEC-701: Export/reset/account deletion make no real provider/API calls.
DEC-702: Export format is streamed UTF-8 NDJSON/JSONL `aevum-export-v1`.
DEC-703: No ZIP/TAR dependency solely for export.
DEC-704: First record is manifest with format version, snapshot timestamp, non-secret account identity, and semantics.
DEC-705: Final record is completion marker with per-record-type counts.
DEC-706: Export is one PostgreSQL REPEATABLE READ, READ ONLY snapshot.
DEC-707: Stream bounded pages with backpressure; no full buffering.
DEC-708: No persistent export artifact.
DEC-709: Disconnect/failure aborts stream/transaction; no partial server artifact.
DEC-710: No ExportJob/Artifact/DownloadToken persistence.
DEC-711: Export is authenticated, Origin/CSRF protected, no-store, explicit user action.
DEC-712: No new step-up auth in Set 23.
DEC-713: Logs are metadata-only; never export content/evidence bodies.
DEC-714: Export surviving account/profile and non-secret identity metadata; exclude session/auth secrets.
DEC-715: Export all surviving Conversations and USER/ASSISTANT Messages including archived conversations.
DEC-716: Exclude hidden CoT, prompts, raw provider requests/responses, internal diagnostics, rate state, GenerationAttempt operational rows.
DEC-717: Export JournalEntry and all immutable JournalEntryVersions with exact saved data.
DEC-718: Export surviving Goals/Projects and actual stored relationships/status/date/version data; no invented history.
DEC-719: Export surviving Memory/MemoryVersion/MemoryProvenance with lifecycle/authority/type/importance/validity and relationships.
DEC-720: Export MemoryGoalRelation and MemoryProjectRelation.
DEC-721: Export surviving GenerationEvidence backing saved Assistant Sources, with exact persisted snapshot/full-partial/source identity.
DEC-722: Exclude derived Today/Timeline/Search presentation rows.
DEC-723: Exclude SearchDocument/vector/query/ranking/embedding/index infrastructure.
DEC-724: Exclude Job, IdempotencyRecord, leases, worker attempts, internal processing diagnostics.
DEC-725: Deleted information stays deleted; export only surviving snapshot state.
DEC-726: Export canonical content, not rendered/sanitized/summary projections.
DEC-727: Include stable surviving UUIDs/version identities; no import-ID promise.
DEC-728: Timestamps UTC ISO-8601; calendar dates YYYY-MM-DD.
DEC-729: Fixed record-type order and deterministic per-type ordering.
DEC-730: No import/restore in Set 23.
DEC-731: Workspace reset deletes all workspace/content/derived/operational user records including conversations/messages, attempts/evidence, journal/versions, memory/provenance/relations, goals/projects, search/vector, jobs, content receipts.
DEC-732: Reset preserves User/AuthIdentity/profile settings.
DEC-733: Reset removes all IdempotencyRecords.
DEC-734: Reset revokes/deletes all Sessions including initiator.
DEC-735: Session revocation is the post-reset write barrier.
DEC-736: Stale worker/provider results cannot resurrect data; final fences authoritative.
DEC-737: Dedicated set-based privacy deletion path is allowed if invariants/dependency order are preserved.
DEC-738: Workspace reset is one transaction under per-user lock; failure rolls back all.
DEC-739: No asynchronous reset Job.
DEC-740: Pre-commit zero verification over full approved workspace table inventory.
DEC-741: No reset tombstone/content hashes/old IDs/recoverable deletion snapshot.
DEC-742: Dedicated action such as POST /api/v1/privacy/reset-workspace.
DEC-743: Reset UI requires exact phrase DELETE ALL WORKSPACE DATA.
DEC-744: Successful reset clears client state and signs out; re-login opens same account with empty workspace/profile retained.
DEC-745: Full account deletion = complete workspace deletion + AuthIdentity + User/profile removal.
DEC-746: Account deletion is one owner-scoped transaction; any failure rolls back all.
DEC-747: Account deletion confirmation requires exact phrase DELETE MY ACCOUNT and exact current verified email; not cryptographic reauth.
DEC-748: No account recovery tombstone/restoration secret.
DEC-749: Same verified Google identity may later re-register as new User UUID with empty workspace.
DEC-750: Deleting Aevum account does not delete Google account or call provider revocation APIs.
DEC-751: No automatic export before account deletion.
DEC-752: Add Data & Privacy section to authenticated Account UI with clearly distinct actions/severity.
DEC-753: Test export snapshot/coverage/exclusions/disconnect, reset/account rollback/races/session revocation/re-registration/CSRF, and complete regressions.
DEC-754: Default expectation: no new dependency and no schema migration. If materially necessary, stop and request approval. Provider-free validation.
DEC-755: Complete only after API/OpenAPI/UI, race hardening, exhaustive table verification, browser flows, regressions/build/lint/typecheck/format/DB checks; stop before Set 24.
