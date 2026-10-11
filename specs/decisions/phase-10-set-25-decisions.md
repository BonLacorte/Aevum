# Aevum Phase 10 / Set 25 — Approved Decisions

Status: Approved by the user.
Decision range: DEC-816–870.

DEC-816 Set 25 covers V1 release identity, clean release provenance, annotated Git tagging, optional remote publication, target-specific production deployment planning/execution, database backup/migration sequencing, post-deploy verification, rollback criteria, and final production acceptance. No new product functionality or V1.1 work.
DEC-817 Validated V1 engineering candidate is exactly `bd687d4`.
DEC-818 Preserve user-owned local modifications to `package.json`, `pnpm-lock.yaml`, and `apps/web/next-env.d.ts`; do not stage/revert/overwrite/copy/depend on them.
DEC-819 Use a separate clean worktree/checkout for release/tag/build/deployment preparation.
DEC-820 Public release identity is Aevum `v1.0.0`.
DEC-821 Git tag is authoritative version identity; do not edit package manifests merely to set 1.0.0.
DEC-822 `v1.0.0` points directly to `bd687d4`.
DEC-823 Create an annotated tag.
DEC-824 Do not invent/configure signing; if existing signing is present, report and ask before relying on it.
DEC-825 Never move/delete/recreate/force-update a published `v1.0.0`; fixes get a new version.
DEC-826 Prepare concise V1 release notes covering capabilities, privacy controls, deployment assumptions, limitations, migration count, and validation evidence.
DEC-827 Release notes need not create a source commit.
DEC-828 Local tag checkpoint comes before remote publication/deployment.
DEC-829 No branch/tag push or remote release without explicit confirmation after local checkpoint review.
DEC-830 No force push.
DEC-831 Record release commit/tag/tree/manifests/migration provenance and Set 24 evidence.
DEC-832 Rebuild from committed graph/frozen lockfile, not local Playwright-modified manifests.
DEC-833 Pre-tag bounded verification includes frozen install/build, typecheck, migration integrity/status, secret check, and Git cleanliness.
DEC-834 No release-time dependency churn or audit auto-fix.
DEC-835 Reassess critical/high advisory applicability if deployment topology changes.
DEC-836 Tag/publication does not itself authorize deployment.
DEC-837 Do not invent a hosting provider.
DEC-838 Once target is known, record a target-specific deployment amendment before deployment.
DEC-839 Production topology remains Next.js + NestJS + PostgreSQL/pgvector behind HTTPS edge.
DEC-840 Never reset/recreate/sync-destructively/delete volumes against production DB.
DEC-841 Verify a full production PostgreSQL backup immediately before migration/deployment.
DEC-842 Production backups are highly sensitive and may resurrect later-deleted data.
DEC-843 Migrations remain explicit and separate from app startup.
DEC-844 V1.0.0 contains exactly 12 existing migrations; Set 25 adds none.
DEC-845 Deployment order: backup → config validation → clean build/artifact → migration status → migrate deploy → start API/web → readiness → admit traffic → post-deploy verification.
DEC-846 Do not admit traffic until `/api/v1/health/ready` is ready; AI provider reachability is not readiness.
DEC-847 Production requires HTTPS, correct origins, Secure cookies, exact OAuth callback, and Set 24 security headers/CSP.
DEC-848 HSTS is validated at trusted HTTPS edge, not blindly on localhost/internal HTTP.
DEC-849 Production secrets come from operator/platform secret mechanism; never copy dev `.env` wholesale or print secret values.
DEC-850 Google OAuth production settings must exactly match deployed HTTPS origin.
DEC-851 OpenAI remains optional for startup/readiness; configure separately if AI is intended live.
DEC-852 Real Google/OpenAI/embedding calls require separate explicit authorization/budget.
DEC-853 Initial production smoke is provider-free.
DEC-854 Do not inject synthetic production users without explicit approval.
DEC-855 Real-user Google acceptance may be a separate manual step.
DEC-856 Roll back application traffic for readiness, migration-integrity, auth/session, privacy/destructive, major-regression, or advisory-applicability failures.
DEC-857 Prefer application rollback/forward-fix; do not automatically reverse DB migrations or restore backup.
DEC-858 Production restore is a separately approved destructive recovery action.
DEC-859 Post-deploy acceptance verifies health/readiness, HTTPS/security headers, secret safety, routes, migration status, logs, and privacy/security boundaries.
DEC-860 Deployment observability remains metadata-only.
DEC-861 No hidden analytics/hosted telemetry without approval.
DEC-862 Remote release publication should include v1.0.0, release notes, assumptions, limitations, and docs; no sensitive artifacts.
DEC-863 Hosting-platform source archives are sufficient unless target requires a specific artifact.
DEC-864 Never push/deploy from modified main tree; use clean worktree or explicit immutable ref.
DEC-865 Maintain release evidence for build/tag/publication/backup/migration/deployment/acceptance/provider verification.
DEC-866 If no production target exists, local release/tag checkpoint may complete and stop.
DEC-867 If target exists, inspect it and present deployment plan/amendment before external mutation.
DEC-868 Tag push/release publication/DNS/provisioning/deployment are explicit external actions.
DEC-869 Status wording: local tag only = “V1.0.0 release candidate tagged locally”; remote publication = “V1.0.0 released”; production acceptance = “V1.0.0 deployed”.
DEC-870 After approved release/deployment acceptance, stop; no post-V1 work without a new SDD gate.
