# Aevum v1.0.0

Aevum's first V1 release candidate includes Google sign-in and profile management; streaming Chat and conversation history; versioned Journal entries; Memory extraction, correction, lifecycle and provenance; personal retrieval with persisted Sources; Goals and Projects with mandatory Goal ownership; unified Search; Today and a deliberately limited Timeline.

Privacy controls include structured export, workspace reset and permanent account deletion. Release hardening adds production configuration validation, readiness, coordinated shutdown, bounded requests and streams, security headers, sanitized logging and operational runbooks.

Source: bd687d4454abc2492f5c17f49219b18bdf40b384
Tree: 46fa5b0a2ce400b5fcc33faab8ffae55d5e4695d

Set 24 validation passed 261 automated tests: 69 API unit, 67 frontend and 125 PostgreSQL integration, plus retrieval evaluation, Chromium checks, migration validation and a full synthetic backup/restore drill. The release contains 12 existing migrations. Checkpoint A reproduced the frozen install, schema/client validation, typecheck and production build in a separate byte-exact clone, verified fresh migration checksums/status/drift and SQL-only integrity, reviewed fresh dependency audits and passed a local source/build secret scan. The 261-test suite is retained Set 24 evidence, not a newly repeated Set 25 run.

Deployment requires Next.js, NestJS and PostgreSQL/pgvector behind an operator-managed HTTPS edge. Google production configuration is required; OpenAI is optional for startup/readiness, and embeddings remain disabled by default. The validation build uses a non-sensitive placeholder API URL and is not a production deployment artifact. Production requires its actual build-time API URL.

Search exposes bounded top matches; Timeline is not a complete event history. Chromium is the formally validated browser. No HA/SLA, exhaustive accessibility or production-host certification is claimed. Dependency advisories remain documented and require deployment-specific applicability reassessment. TLS/HSTS, backup storage/security, supervision and host operations remain operator responsibilities.

The exact release migrations use committed LF bytes. Older Windows-created disposable databases recorded CRLF migration checksums. Existing targets with byte-different migration history require compatibility review during the target-specific deployment gate; never automatically rewrite migration checksums or history. Fresh targets should initialize from the exact release migrations.

Evidence references: docs/phase-9-set-24.md, specs/features/v1-release-acceptance.md, docs/v1-dependency-audit.md, docs/v1-production-configuration.md, docs/v1-deployment.md and docs/v1-backup-restore.md at the source commit above.

This is a local release-candidate checkpoint. It does not claim remote publication or production deployment. No live Google, OpenAI or embedding verification was performed in Checkpoint A.
