# Aevum V1 Release Acceptance — Set 24

Codex must fill this with actual repository evidence during implementation.

## Product capability matrix

At minimum:
- Identity/account/profile
- Conversations/Chat
- Journal
- Memory
- Retrieval/RAG/Sources
- Goals
- Projects
- Search
- Today
- Timeline
- Data export
- Workspace reset
- Account deletion

For each record:
- implementation location;
- API/UI route;
- automated tests;
- integration tests;
- browser evidence;
- known non-blocking limits.

## Cross-cutting matrix

At minimum:
- auth/session security;
- CSRF/Origin;
- ownership isolation;
- privacy/deletion;
- Markdown/rendering safety;
- request/input bounds;
- stream bounds;
- configuration fail-closed behavior;
- liveness/readiness;
- graceful shutdown;
- migration safety;
- backup/restore;
- reproducibility;
- dependency audit;
- secret scans;
- accessibility;
- responsive layouts;
- logging privacy;
- provider-free hardening validation.

## Release blockers

Must be empty before Set 24 can declare ready:
- unresolved privacy/security defect;
- data-integrity defect;
- migration drift;
- failing regression;
- reproducibility failure;
- material accessibility blocker;
- high/critical relevant unresolved dependency vulnerability;
- undocumented destructive-data risk.

## Non-blocking follow-up

Only clearly non-material/cosmetic/operational improvements may remain. Do not use this section to downgrade a release blocker.
