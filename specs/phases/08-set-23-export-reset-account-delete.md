# Phase 8 / Set 23 — Export, Workspace Reset, Account Deletion & Privacy Finalization

Objective: ship remaining V1 user-data-control capabilities.

Included: streamed `aevum-export-v1`; point-in-time snapshot; canonical inclusion/exclusion map; Data & Privacy UI; atomic workspace reset; all-session revocation; atomic account deletion; privacy race hardening; table-inventory zero verification; API/OpenAPI/shared contracts; provider-free automated/browser validation; complete regression suite.

Excluded: import/restore, backup storage, scheduled exports, export history/jobs/artifacts, admin deletion, retention engine, Google token revocation, new step-up auth, grace-period deletion, account tombstones, Set 24 hardening.

Expected posture: zero schema migration, zero new dependency. If either becomes materially necessary, stop for approval.

Completion requires export coverage/exclusion verification, snapshot/disconnect tests, reset/account all-or-nothing semantics, session revocation, stale worker/generation non-resurrection, CSRF/Origin protection, responsive privacy UI, complete regressions, build/lint/typecheck/format/DB checks, and no real provider calls. Stop after Set 23 reporting.
