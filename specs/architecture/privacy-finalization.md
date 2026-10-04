# Privacy Finalization Architecture — Phase 8 / Set 23

Set 23 closes V1 data control with three separate actions: streamed portable export, atomic workspace reset, and atomic account deletion.

Export: one authenticated/CSRF-protected action returns streamed UTF-8 NDJSON from a single PostgreSQL REPEATABLE READ, READ ONLY snapshot. No durable export artifact/job/cache. Manifest first, completion marker last. Include canonical surviving personal data and saved Sources; exclude derived search/vector infrastructure, operational Jobs/idempotency, auth secrets, prompts/provider internals, deleted content, and logs.

Workspace reset: under existing per-user lock in one DB transaction, delete all workspace/content/derived/operational user records, all IdempotencyRecords, and all Sessions; preserve User/AuthIdentity/profile. Run pre-commit zero verification across the complete deletable table inventory. No tombstone.

Account deletion: perform workspace reset semantics, then delete Sessions/AuthIdentity/User/profile in the same owner-scoped transaction. No external provider revocation and no tombstone. Future sign-in with same verified Google identity creates a fresh User UUID.

Best-effort cancellation is optional; missing canonical rows, session revocation, lease/source/finalization fences are authoritative. Privacy logs are metadata-only and must not contain personal content, deleted entity IDs, or export bytes.
