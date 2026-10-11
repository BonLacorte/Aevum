# Aevum V1 Release & Deployment Operations — Set 25

## Local checkpoint
From a clean checkout of `bd687d4`:
1. verify committed manifests;
2. frozen install;
3. typecheck;
4. production build;
5. migration inventory/status/integrity;
6. local secret check;
7. Git cleanliness;
8. capture release provenance;
9. create annotated local `v1.0.0`;
10. verify tag object and target.

No remote publication or deployment in this checkpoint.

## Deployment checkpoint
Requires a real target plus an approved target-specific amendment covering hosting/process model, TLS/DNS, PostgreSQL/pgvector, secrets, persistent storage, supervision, backup, migration runner, readiness, and rollback.

Production order:
backup → config validation → clean build/artifact → migration status → migrate deploy → start API/web → readiness → admit traffic → provider-free post-deploy checks.

Do not reset production DB. Do not automatically restore a backup as ordinary rollback.
