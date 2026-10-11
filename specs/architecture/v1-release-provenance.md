# Aevum V1 Release Provenance — Set 25

Validated candidate: `bd687d4`.
Approved release identity: `v1.0.0`.

The tag must point directly to the validated candidate unless a release blocker explicitly reopens engineering.

Protected main-tree local files:
- `package.json`
- `pnpm-lock.yaml`
- `apps/web/next-env.d.ts`

Release work must use a separate clean worktree/checkout and must not stage, revert, overwrite, copy, or depend on those files.

The local release record must capture:
- commit SHA;
- tree SHA;
- annotated tag object SHA;
- tag target;
- manifest and lockfile SHA-256;
- migration inventory/hashes;
- Set 24 report/acceptance references;
- exact verification commands/results.

A local tag is not remote publication. Pushing, creating a hosted release, and deployment remain separately gated.
