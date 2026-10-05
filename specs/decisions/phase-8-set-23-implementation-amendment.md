# Phase 8 / Set 23 — Implementation amendment

Approved 2026-10-05. Specification commit verified: be3ccc2, following Set 22 implementation 784f1c1. The following user-approved clarifications amend DEC-696–755 and the approved implementation plan.

Phase 8 / Set 23 implementation plan is approved, subject to the clarifications below.
Before implementation, verify the Set 23 specification commit is present in Git history. Then record these clarifications in specs/decisions/phase-8-set-23-implementation-amendment.md before changing implementation code.

1. Export-only form-body CSRF
   Approve an export-only browser form alternative for:
   POST /api/v1/privacy/export
   The browser form variant must:

- accept only application/x-www-form-urlencoded;
- accept exactly one field, csrfToken;
- reject unknown/additional fields;
- require the exact allowed Origin;
- require a valid authenticated Session cookie;
- timing-safely verify the body token against the existing session-bound CSRF value;
- never accept the token in a URL/query parameter;
- never log the token.
  The existing header-CSRF mechanism may remain available for non-form export clients.
  This exception applies only to export. All other mutations remain header-CSRF protected as today.

2. Session revocation during export
   Keep one PostgreSQL REPEATABLE READ, READ ONLY content snapshot for the export.
   In addition, revalidate the initiating Session/account through a fresh database view outside that snapshot:

- before every bounded export page;
- immediately before emitting the final completion record.
  If the session/account is no longer valid because of logout, workspace reset, account deletion, disablement, or other existing invalid-session semantics:
- stop export work;
- abort/rollback the read-only snapshot;
- release/discard the checked-out connection as appropriate;
- close the stream;
- do not emit the completion record.
  Already delivered bytes cannot be recalled and must not be represented otherwise.

3. OAuth callback versus account deletion
   If an OAuth callback initially observed an existing AuthIdentity/User but that account disappears before the callback obtains its owner lock and authoritative re-read, fail that callback cleanly and require a fresh sign-in.
   Do not allow that same callback to fall through into new-account creation.
   A later fresh login that begins after deletion and initially observes no identity may follow the normal first-login path and create a new User UUID.
   Add no tombstone/global OAuth-flow registry.
4. Export Journal field projection
   Do not export these as ordinary Journal canonical-record fields:

- JournalEntry.materialRevision;
- JournalEntryVersion.materialRevision;
- JournalEntryVersion.tagKeys.
  Journal export fields are:
  journal_entry:
- id
- userId
- currentVersionId
- version
- createdAt
- updatedAt
  journal_entry_version:
- id
- userId
- journalEntryId
- ordinal
- entryDate
- title
- body
- tags
- createdAt
  tagKeys remain internal derived normalization state.
  materialRevision remains private processing identity for ordinary Journal records.
  Keep Journal materialRevision in the JOURNAL source projection of exported GenerationEvidence, because there it is required to interpret the exact historical Assistant Source and changed-since-response semantics.
  The remainder of the submitted explicit export allowlists are approved.

5. Export streaming defaults
   Approve the proposed dedicated node-postgres repeatable-read streaming architecture.
   Server-configurable defaults:

- page size 25, maximum 100;
- export pool 1 connection per API process;
- maximum 1 concurrent export per process;
- connection acquisition timeout 5 seconds;
- statement timeout 15 seconds;
- backpressure stall timeout 30 seconds;
- overall export lifetime 5 minutes.
  These controls are not client-controlled.
  Export expiration/failure closes without a completion marker and retains no server-side artifact.
  Do not weaken the point-in-time snapshot guarantee to avoid timeout/resource issues.

6. Workspace reset and account deletion
   Approve the submitted 19-model inventory and set-based deletion order.
   Workspace reset must:

- delete all 17 reset-deletable workspace/operational tables;
- delete all Sessions;
- delete all IdempotencyRecords;
- preserve User/AuthIdentity/profile;
- preserve the internal monotonic User.memoryRevision rather than resetting it;
- pre-commit verify every approved reset-deletable table is empty for that owner.
  Account deletion performs the same workspace/session cleanup and then removes AuthIdentity and User, with all 19 owner-related model inventories verified empty before commit.
  Both remain single owner-locked transactions.
  Approved server defaults:
- deletion lock wait 10 seconds;
- deletion transaction timeout 60 seconds.
  No asynchronous deletion fallback.

7. Destructive-action replay semantics
   Reset and account deletion do not require Idempotency-Key and do not persist an IdempotencyRecord/tombstone for themselves.

- pre-commit failure rolls back and may be retried;
- after committed success the old Session is invalid;
- a network failure around commit is an unknown outcome;
- the UI must not automatically replay the destructive action;
- the user may sign in again to inspect resulting state.
  Do not claim that a later 401 alone proves deletion succeeded.

8. Remaining plan
   The remainder of the submitted Set 23 plan is approved, including:

- aevum-export-v1 streamed NDJSON;
- manifest and completion records;
- deterministic record ordering;
- explicit field allowlists;
- surviving GenerationEvidence/Sources export;
- exclusion of Jobs, SearchDocuments/vectors, IdempotencyRecords, GenerationAttempt internals, secrets, logs, and deleted content;
- one repeatable-read/read-only snapshot;
- bounded keyset paging and HTTP backpressure;
- no persistent export artifact/history/job;
- atomic workspace reset;
- atomic account deletion;
- all-session revocation;
- pre-commit zero verification;
- stale worker/generation non-resurrection;
- Data & Privacy Account UI;
- exact destructive confirmation phrases;
- verified-email account-delete confirmation;
- normal fresh re-registration after account deletion;
- complete provider-free tests/browser validation;
- zero schema migrations;
- zero new dependencies.
  Correct the stale Set 22 “uncommitted” statement during Set 23 reporting.
  No real OpenAI, embedding, Google revocation, or other provider calls are authorized.
  Do not implement import/restore, backups, scheduled exports, export artifacts/history, admin deletion, retention policy infrastructure, Google step-up authentication, deletion grace periods, account tombstones, or Set 24/later functionality.
  Maintain CODEX_PROGRESS.md. Stop after complete Set 23 validation and provide the implementation/validation report.
