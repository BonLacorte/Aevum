# Codex Planning Prompt — Aevum Phase 10 / Set 25

This is planning only.

Do not create a tag.
Do not push or publish.
Do not deploy or change DNS.
Do not make provider calls.
Do not edit repository files.
Do not install/upgrade committed dependencies.
Do not alter migrations.
Do not touch the protected local modifications.

Validated candidate: `bd687d4`
Release identity: `v1.0.0`

Protected main-tree files:
- `package.json`
- `pnpm-lock.yaml`
- `apps/web/next-env.d.ts`

Read:
1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `docs/phase-9-set-24.md`
5. `docs/v1-dependency-audit.md`
6. `docs/v1-production-configuration.md`
7. `docs/v1-deployment.md`
8. `docs/v1-backup-restore.md`
9. `docs/v1-security.md`
10. `specs/features/v1-release-acceptance.md`
11. `specs/decisions/phase-10-set-25-decisions.md`
12. `specs/architecture/v1-release-provenance.md`
13. `specs/operations/v1-release-and-deployment.md`
14. `specs/features/v1-release-checkpoint.md`
15. `specs/phases/10-set-25-v1-release-tag-deployment.md`

DEC-816–870 are authoritative.

Produce a planning report covering:

1. Baseline: HEAD/branch, working tree, protected files, Set 24 commits, whether `v1.0.0` exists locally/remotely.
2. Git remotes: names and host/domain only; no credentials/tokens.
3. Signing/tooling: whether tag signing is configured and whether GitHub CLI/equivalent is available/authenticated, without exposing secrets.
4. Deployment discovery: inspect repo/infrastructure and conclude whether a concrete production target actually exists. Do not guess a provider.
5. Existing remote branch relationship if network access is available; report ahead/behind/divergence.
6. Clean release worktree strategy pinned to `bd687d4`, excluding `.env`, node_modules, .next, protected local files and runtime state.
7. Exact bounded pre-tag commands: frozen install, typecheck, build, migration integrity/status, local secret scan, Git cleanliness.
8. Release provenance fields: commit/tree/tag object/target, manifest+lock hashes, migration hashes, Set 24 report refs.
9. Draft V1 release notes grounded in actual V1 evidence: Identity/profile, Chat, Journal, Memory, RAG/Sources, Goals/Projects, Search, Today/Timeline, export/reset/account deletion, hardening, 261 tests, 12 migrations, assumptions/limits.
10. Exact ordinary annotated tag command for `v1.0.0` targeting `bd687d4`, plus verification commands. Do not sign unless later approved.
11. Local checkpoint evidence needed to say “Aevum V1.0.0 release candidate tagged locally”.
12. Remote publication plan only: branch/tag push and hosted release, no execution, no force push.
13. If no production target exists, say so and plan to stop after the local/publication checkpoint.
14. If a target exists, list information still needed: domain, routing, TLS edge, Postgres/pgvector, secret store, supervisor, backup, migration runner, rollback, DNS.
15. Reassess Set 24 dependency advisories against any concrete target topology.
16. Production backup/migration plan: verified full backup, status, explicit deployment of exactly 12 migrations, readiness before traffic. Do not execute.
17. Production configuration mapping from Set 24 docs; never print secret values.
18. Provider boundary: provider-free smoke versus separately authorized Google/OpenAI/embedding verification.
19. Rollback plan separating app rollback from destructive DB restore.
20. Expected Set 25 records/docs after approval.
21. Explicit approval checkpoints:
   A. local tag creation;
   B. remote publication;
   C. production deployment;
   D. live-provider verification.
22. Material ambiguities: tag collision, remote divergence, missing target, tooling auth, signing, advisory applicability, backup/migration tooling, DNS/TLS ownership, provider verification intent.
23. Ordered local-release execution plan.

End explicitly:
- planning only;
- no tag created;
- no remote push/publication;
- no deployment;
- no provider call;
- protected files untouched;
- no post-V1 work.

Stop after the planning report.
