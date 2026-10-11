# V1 Operations & Release Readiness — Phase 9 / Set 24

Set 24 must document production configuration, HTTPS/reverse-proxy assumptions, startup, migrations, liveness/readiness, graceful shutdown, PostgreSQL backup/restore, privacy controls, troubleshooting, dependency/security review, and release acceptance.

## Deployment semantics

Exact commands must be derived from the repository. The intended sequence is:

1. Verify a database backup.
2. Validate production configuration.
3. Install committed dependencies from frozen lockfile.
4. Build.
5. Check migration status.
6. Apply migrations explicitly.
7. Start API/web.
8. Wait for readiness.
9. Admit traffic.
10. Verify liveness/readiness and provider-free core smoke.
11. Observe metadata-only logs.

Application startup must not apply migrations.

## Backup/restore drill

Use repository-compatible PostgreSQL tooling.

Requirements:

- synthetic/disposable source database;
- newly created disposable restore target;
- never overwrite development/production DB;
- preserve pgvector extension, schema, migration state, all tables;
- verify representative canonical and derived rows;
- cleanup or clearly retain uniquely named disposable DBs.

## Shutdown

Document:

- signals;
- stopping new work;
- worker shutdown;
- stream behavior;
- pool cleanup;
- bounded timeout;
- client expectations.

## Troubleshooting

Provide safe guidance for:

- DB unavailable;
- migrations behind;
- invalid production config;
- session/cookie/origin mismatch;
- AI provider unavailable;
- indexing/extraction backlog;
- export timeout;
- restore failure.

Never instruct operators to print secrets or personal content.
