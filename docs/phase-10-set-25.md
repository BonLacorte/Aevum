# Phase 10 / Set 25 — local V1.0.0 release checkpoint

Date: 2026-10-11. Authority: DEC-816–870 and the user's explicit Checkpoint A approvals, including exact-clone replacement, local tag transfer and the fresh disposable migration-validation database. **Aevum V1.0.0 release candidate tagged locally.** No remote publication or production deployment occurred.

## Checkpoint B2 — private GitHub publication complete, 2026-10-12

Authority: explicit Checkpoint B2 publication approval. Published only committed objects from `E:/code/Aevum-release-set25`, with the main working tree excluded. Authenticated account `BonLacorte`; destination `BonLacorte/Aevum` remained **private** throughout. `BonLacorte/Aevum-lite` was untouched.

Preflight verified the canonical GitHub remote URL, empty advertised heads/tags, no releases, and absence of remote `v1.0.0`. An initial authentication guard did not pass; a fresh sanitized status check and repeated complete preflight passed before any external mutation. Local-filesystem `git fetch origin master` refreshed the clone to the exact main committed master SHA below. Main status contained only the three protected unstaged files; the clone remained clean. The unchanged unsigned annotated tag, exact annotation hash and candidate ancestry passed. Reviewed release notes were valid UTF-8 and byte-identical to committed master; they were not rewritten.

`git push --atomic github refs/remotes/origin/master:refs/heads/master refs/tags/v1.0.0:refs/tags/v1.0.0` succeeded without force or fallback. Immediate and post-release verification confirmed:

| Published identity | Verified value |
| --- | --- |
| Repository | `BonLacorte/Aevum`, private |
| Remote master | `cc9f82140635af6610ff1f0bcf007d9c9d120256` |
| Annotated tag object | `dfb0a5f5db8f3d561b95dd8a4fd2a8065b5c0657` |
| Peeled V1 commit | `bd687d4454abc2492f5c17f49219b18bdf40b384` |
| Candidate tree, also verified through GitHub | `46fa5b0a2ce400b5fcc33faab8ffae55d5e4695d` |
| Default branch | `master`, established automatically; no settings edit needed |
| Release ID / name | `410351865` / `Aevum v1.0.0` |
| Release tag / state | `v1.0.0`; draft `false`, prerelease `false` |
| Published at | `2026-10-12T08:08:54Z` |
| Attached assets | Zero |

Hosted release: [Aevum v1.0.0](https://github.com/BonLacorte/Aevum/releases/tag/v1.0.0). Immediately before creation, the release list was still empty. Creation used `--verify-tag` and the unchanged reviewed notes file; hosted notes were verified against that file. No binaries, logs, databases, backups, configuration, build output or credentials were attached. Remote tag identities were rechecked afterward, and no tag was recreated or moved.

All three protected main-working-tree SHA-256 values remain identical to the Checkpoint A preservation values below. Release clone status remains clean. B2 reporting changes are limited to this file and `CODEX_PROGRESS.md`, left **uncommitted and unpushed** for review. Checkpoint A/B1 statements below remain historical facts. No deployment, hosting provisioning, DNS, production migration, database mutation, live Google/OpenAI/embedding call, dependency update or post-V1 implementation occurred. B2 is complete; stop before any further checkpoint.

## Checkpoint B1 — empty private GitHub destination, 2026-10-12

Authority: explicit Checkpoint B1 approval and subsequent instruction to create a new Aevum repository without using Aevum-lite. The initial lookup of `bonlacorte/aevum` resolved to the existing public `BonLacorte/Aevum-lite`, so that attempt stopped. Following renewed authorization, an authenticated owner-repository inventory confirmed no actual repository named Aevum. Aevum-lite was not modified.

- GitHub CLI authentication for `github.com`: active account `BonLacorte`, state `success`; authenticated personal account matches the requested owner and has private-repository creation authority. No credentials are recorded.
- `gh repo create bonlacorte/Aevum --private` succeeded. Canonical identity: `BonLacorte/Aevum`, repository ID `1415211468`, URL `https://github.com/BonLacorte/Aevum`, visibility **private**, default branch **master**.
- Independent GitHub API checks returned empty branch, tag and release arrays; repository size was zero. No README, license, gitignore, template, starter commit or workflow was initialized. Remote `v1.0.0` is absent.
- In `E:/code/Aevum-release-set25` only, added `github` with URL `https://github.com/BonLacorte/Aevum.git`. Existing local-filesystem `origin` remains `E:\code\Aevum`. `git remote -v` confirmed both fetch/push URLs; `git ls-remote --heads github` and `git ls-remote --tags github` both succeeded with zero refs.
- `git fetch origin master` fetched only from the local filesystem repository. `refs/remotes/origin/master` is `0fff0e2e71bc2a27898c39ce0d1308571f0ad260`, the post-tag documentation commit. Checkpoint A records described below were committed there after Checkpoint A completion.
- Local `v1.0.0` remains an annotated tag object `dfb0a5f5db8f3d561b95dd8a4fd2a8065b5c0657`, peeled candidate `bd687d4454abc2492f5c17f49219b18bdf40b384`, tree `46fa5b0a2ce400b5fcc33faab8ffae55d5e4695d`. Release clone HEAD remains that candidate, working-tree status is clean, and all 369 tracked files still match raw candidate blob bytes.
- All three protected main-tree SHA-256 values still match the preservation values below. Only this report and `CODEX_PROGRESS.md` were updated in the main working tree for B1.

**Checkpoint B1 complete: private GitHub destination created and verified empty; nothing published.** No source, branch or tag was pushed; no hosted release, deployment, infrastructure, provider call or B2 work occurred. Checkpoint B2 requires new explicit authorization. The remaining sections preserve Checkpoint A evidence and its historical stop state.

## Immutable release identity

| Field                       | Verified value                                                     |
| --------------------------- | ------------------------------------------------------------------ |
| Tag                         | `v1.0.0`, ordinary unsigned annotated tag                          |
| Tag object                  | `dfb0a5f5db8f3d561b95dd8a4fd2a8065b5c0657`                         |
| Peeled commit               | `bd687d4454abc2492f5c17f49219b18bdf40b384`                         |
| Candidate tree / index tree | `46fa5b0a2ce400b5fcc33faab8ffae55d5e4695d`                         |
| Annotation SHA-256          | `44a25f3b68d6b2b647244b868f66afe911f998448caa7251f82afc79f535f928` |
| Exact validation clone      | `E:/code/Aevum-release-set25`                                      |
| Main repository HEAD        | `565242bf198196975d64949f37e8654bce2a215b`, unchanged              |

The identical annotated tag object was verified first in the exact clone and then in the main local repository. Import used `git fetch --no-tags --no-write-fetch-head E:/code/Aevum-release-set25 refs/tags/v1.0.0:refs/tags/v1.0.0`, with collision checks and no force. This was a local filesystem transfer, not remote publication. The main working tree was unchanged by transfer. No package version bump, release-only source commit, signing configuration, dependency change or new migration was introduced.

Reviewed annotation: [release notes](releases/v1.0.0/release-notes.md). Complete manifest/lock/migration hashes, tool versions, commands/results, audit classification, SQL catalog checks and protected-file hashes: [provenance](releases/v1.0.0/provenance.json).

## Exact source reproduction

Created a new disposable local clone using `git clone --no-hardlinks --no-checkout`, configured `core.autocrlf=false` in that clone only, then checked out the full candidate SHA detached. Global, main-repository and previous linked-worktree configuration were not changed. No `.env`, dependencies, build output or main-working-tree files were copied into the clone. Its automatically created origin is a local filesystem source; no external remote was configured.

Before validation and immediately before tagging, HEAD, HEAD tree and `git write-tree` matched the approved identities. All **369 tracked regular files** matched the candidate Git blob object IDs computed from raw physical bytes without filters. All **12 migration.sql files and migration_lock.toml** separately matched committed SHA-256 values. Status including untracked files was empty, and final diff/whitespace checks passed. Tooling left no tracked generator changes requiring restoration in the exact clone.

The previous linked checkout at `C:/Users/loueg/.codex/worktrees/v1-release/Aevum` failed byte-fidelity gates. Scoped restore did not replace its CRLF bytes; explicitly approved raw extraction repaired only its 13 migration files, leaving 356 other CRLF-only differences and a status discrepancy. It was preserved as failed-check evidence and was not used to justify the tag. The exact replacement clone reran all build gates coherently. A sandbox access issue and one automatic-review timeout in the earlier attempt were resolved before execution; no rejected action was bypassed.

## Validation actually completed in the exact clone

| Gate / command                                                                                                            | Result                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --offline --frozen-lockfile`                                                                                | Passed: 648 packages reused, zero downloads; no registry fallback. Completed in 9m 7.5s on this host.                                                                                                                           |
| `pnpm prisma:validate` / `pnpm prisma:generate`                                                                           | Passed, Prisma 7.10.0.                                                                                                                                                                                                          |
| `pnpm --filter @aevum/web exec next typegen`                                                                              | Passed.                                                                                                                                                                                                                         |
| `pnpm typecheck`                                                                                                          | Passed across shared, API and web.                                                                                                                                                                                              |
| `pnpm build`                                                                                                              | Passed across shared, API and web; existing private routes remain dynamic.                                                                                                                                                      |
| Raw source / migration hash audits                                                                                        | 369 raw blob matches, 13 migration-file SHA-256 matches, zero differences.                                                                                                                                                      |
| Fresh migration deployment                                                                                                | Exactly 12 unchanged historical migrations applied successfully, only to the newly authorized disposable database.                                                                                                              |
| `pnpm prisma:migrate:status`                                                                                              | Database schema up to date.                                                                                                                                                                                                     |
| `pnpm --filter @aevum/api exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | No difference detected, exit 0.                                                                                                                                                                                                 |
| Read-only checksum/catalog checks                                                                                         | All 12 completed migration checksums equal exact committed LF bytes; pgvector 0.8.6, vector(1536), cosine HNSW and GIN present; 91 expected named constraints, 114 indexes and 11 triggers verified from migration definitions. |
| `pnpm audit --prod --json`                                                                                                | Exit 1 for documented findings: 1 critical, 5 high, 5 moderate, 1 low. Reviewed, not silently ignored.                                                                                                                          |
| `pnpm audit --json`                                                                                                       | Exit 1 for documented findings: 1 critical, 6 high, 5 moderate, 1 low. Reviewed, not silently ignored.                                                                                                                          |
| `node scripts/check-secrets.mjs`                                                                                          | Passed: 369 source files and 518 built files, no findings; local scan, no upload.                                                                                                                                               |
| `git diff --check`, candidate diff, final raw audit/status                                                                | Passed; exact clone clean.                                                                                                                                                                                                      |
| Tag and local import verification                                                                                         | Object type, identical tag object, peeled target/tree, exact annotation bytes, unsigned status and protected-file hashes passed.                                                                                                |

Tools: Git 2.51.0.windows.2, Node v24.13.1, pnpm 10.30.0, Prisma 7.10.0, Next 16.3.5; actual PostgreSQL version is recorded in provenance. Build configuration used a nonconnecting PostgreSQL placeholder and `https://release-validation.invalid/api/v1`, with no OpenAI key, Memory/Search workers and embeddings disabled, and Next telemetry disabled. No runtime API or provider smoke was launched. The validation build is not a deployable artifact for an unknown production domain; the correct public API URL requires a target-specific build.

The **261 automated tests** (69 API unit, 67 frontend, 125 PostgreSQL integration), retrieval evaluation, Chromium acceptance and synthetic backup/restore remain accepted [Set 24 evidence](phase-9-set-24.md) and [acceptance matrix evidence](../specs/features/v1-release-acceptance.md). They were not rerun or represented as newly passing Set 25 tests. The bounded Checkpoint A commands above were rerun in the exact clone.

## Database provenance and operational warning

New retained disposable database: `aevum_set25_release_1791728885925_test`, created once from template0 in the existing local PostgreSQL container. It contains only the schema and migration history from the exact candidate; no synthetic user fixture was added. Migration deployment was explicit, never part of application startup. Every existing development, integration, Set 24 and production database/volume was preserved. No migration reset/resolve or direct migration-history edits occurred.

Earlier verification stopped first because the PostgreSQL container was stopped; the user started it. The subsequent read-only check found all 12 completed rows in `aevum_set24_fresh_1791595452198_test`, but their checksums matched CRLF representations rather than committed LF bytes. That older database was left unchanged and is **not** exact-release validation evidence. The separately approved fresh Set 25 database resolved the verification blocker without modifying historical SQL or existing migration rows.

**Future deployment warning:** an existing production target whose Prisma migration history was created from byte-different CRLF files requires target-specific compatibility assessment. Never automatically rewrite migration checksums or history. Fresh targets must initialize from the exact committed v1.0.0 migrations. This local checkpoint does not authorize any production migration.

## Fresh dependency applicability review

Both audits returned inspectable JSON. All advisory IDs and severities match [the Set 24 review](v1-dependency-audit.md); no new advisory was found. Candidate code/configuration inspection confirmed unchanged applicability:

- Next critical `next/og` issue: no ImageResponse route or attacker-controlled SVG generation.
- Next high image-optimization issue: no `images.remotePatterns` configuration.
- sharp high librsvg issue: no uploads, user-controlled SVG decode or remote-image path; the unchanged Set 24 SVG rejection evidence is retained. Any Linux production target still requires a runtime-specific reassessment.
- deepmerge high issue: repository-owned Prisma configuration, no untrusted recursive-object merge path.
- mysql2 high/moderate issues: PostgreSQL-only application validation/driver; no MySQL connection/authentication/compression path.
- source-map-js high issue: trusted repository build inputs and no source-map ingestion feature.
- braces high issue: development lint patterns are repository-controlled.
- Remaining Next moderate paths remain unconfigured. The documented low-severity development-server risk remains; never expose `next dev` or use it for production.

No new or newly reachable high/critical issue was identified under the unchanged V1 assumptions. The graph is not advisory-free. No audit fix, upgrade or lockfile change was performed. The full per-advisory classification is included in provenance; production topology changes require reassessment.

## Preservation, records and stop boundary

The main checkout's protected files match their original SHA-256 values before validation, before tagging, after local transfer and after reporting:

- `package.json`: `122D50A6F8A02AE07854E4AD3F8E7F90CEEAC0F0E84A20C5E94F43013D3040E6`
- `pnpm-lock.yaml`: `6D97FF82925FA35CAE40BC5E3EDE57395C86BEA67C54F5C9A4B90B8BD1643CCA`
- `apps/web/next-env.d.ts`: `0F70629890B72A0A82E91972CC032C04B658B26C265373CB711CF576BFBF8FCC`

Raw sanitized logs are outside both repositories at `C:/Users/loueg/AppData/Local/Temp/aevum-set25-exact-release-evidence`; log hashes and locations are recorded in provenance. The successful clone/database and failed linked checkout remain available for inspection. This report, release notes/provenance, `CODEX_PROGRESS.md` and the Set 24 historical wording correction are uncommitted reporting changes outside the immutable tagged candidate.

No external remote configuration, GitHub authentication repair, push, hosted release, DNS change, hosting selection/provisioning, deployment, production migration, live Google/OpenAI/embedding call or post-V1 work occurred. No production target is configured. Checkpoints B, C and D remain separately gated. Stop after Checkpoint A.
