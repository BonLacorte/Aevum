# PostgreSQL backup and restore

Backups are operator-managed, not an Aevum service or user-facing import feature. The existing pinned PostgreSQL/pgvector image provides pg_dump/pg_restore/psql 17.11. Use compatible PostgreSQL 17 tooling and install the compatible pgvector extension binaries on the restore host.

## Backup

1. Verify target database identity and migration state. Keep credentials in protected environment/PGPASSFILE, never shell arguments or logs.
2. Run `pg_dump --format=custom --file=<protected-archive> --dbname=<database-name> --no-password` with the appropriate configured role/host. The archive includes all schemas/tables, schema objects and extension declarations; do not filter out vectors, SearchDocuments, Jobs, evidence, receipts, sessions or migration metadata.
3. Check exit status, archive size, SHA-256 and `pg_restore --list <archive>`. Binary archives must be copied as binary files; avoid PowerShell text redirection.
4. Store with operator-managed encryption, access control, off-site copies and explicit retention. A successful dump alone is not restore evidence.

A database dump does not provision PostgreSQL binaries, global roles, operator secrets, server settings or encryption keys. Record those separately in protected operator configuration. Sessions and private canonical/derived content make the archive sensitive.

## Isolated restore

Create a new empty database from template0. Never overwrite a live development or production database as a validation shortcut. Restore with `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname=<new-target> <archive>` when deliberately mapping to a new owner. Reapply and verify the documented least-privilege ownership/grants; do not silently assume ACLs survived those flags. The full dump itself preserves the original ACL/ownership metadata.

Keep API traffic and workers off during restore. Verify all migration rows/checksums, schema drift, constraints/triggers, pgvector dimension/extension, lexical/HNSW indexes, and representative data/relationships. Only then consider operator-controlled traffic admission.

**An older backup can resurrect data the user subsequently deleted.** Restore requires isolation and privacy reconciliation before admission. Aevum has no external deletion ledger or automatic reconciliation service. Do not claim restoration can infer post-backup deletion history. If that history cannot be reconciled, do not expose restored personal data. Revoke restored sessions through an explicitly authorized operator procedure before reopening authentication; rotating AUTH_SECRET alone is not session revocation.

## Set 24 synthetic drill

With TEST_DATABASE_URL pointing to a distinct local test database configuration, run from the repository:

`pnpm --filter @aevum/api exec node scripts/validate-v1-migrations.mjs --backup`

The harness creates uniquely named `aevum_set24_fresh_*_test`, `aevum_set24_populated_*_test`, and `aevum_set24_restore_*_test` databases. It uses only deterministic providers, seeds all canonical/derived model families, deploys twice, verifies no drift, dumps every table and compares every restored table's sorted-content hash and count, including migration state. It does not copy or restore over the configured database.

Artifacts are under ignored `output/playwright/set24/`: operations.json and a synthetic custom-format dump. Databases and the container /tmp dump are retained for inspection. Cleanup must target the exact recorded synthetic names/paths after verification; do not use wildcard deletion or remove the database volume. This drill's memory-intensive complete-table comparison is restricted to a small synthetic fixture and is not a production export implementation.
