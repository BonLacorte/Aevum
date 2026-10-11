# Aevum

A personal AI Life Operating System developed through Specification-Driven Development.

**Current scope: Phase 9 / Set 24 — V1 release hardening.** Google login/profile, streaming Chat with stored Sources, Memory, Goals/Projects, Journal capture/retrieval, Search, Today, Timeline, export and permanent privacy deletion. See [deployment](docs/v1-deployment.md), [configuration](docs/v1-production-configuration.md), [backup/restore](docs/v1-backup-restore.md), [security](docs/v1-security.md), [acceptance](specs/features/v1-release-acceptance.md), and [CODEX_PROGRESS.md](CODEX_PROGRESS.md) for the actual validation state. This does not authorize deployment or a release tag.

## Authority

Read [AEVUM_SDD.md](AEVUM_SDD.md), [AGENTS.md](AGENTS.md), and [CODEX_BOOTSTRAP_PROMPT.md](CODEX_BOOTSTRAP_PROMPT.md) before implementation. [CODEX_PROGRESS.md](CODEX_PROGRESS.md) records actual implementation and validation state. [Phase 0 specification](specs/phase-0-foundation.md) documents the approved foundation behavior.

## Workspace

| Location          | Responsibility                                                |
| ----------------- | ------------------------------------------------------------- |
| `apps/web`        | Next.js rendering, interaction, and API consumption           |
| `apps/api`        | NestJS API, Google OIDC/session ownership, Prisma integration |
| `packages/shared` | Explicit public transport contracts                           |
| `specs`           | Implementation specifications subordinate to the SDD          |
| `docker`          | Local PostgreSQL/pgvector Compose configuration               |
| `scripts`         | Workspace setup helpers                                       |

Next.js contains no business API. NestJS owns authentication, authorization and personal persistence.

Next.js automatic agent-instruction generation is disabled so development startup preserves the repository's explicitly maintained SDD instructions.

## Prerequisites

- Node.js 24.13.1 (the tested version, recorded in `.node-version`; Node 24 supported).
- pnpm 10.30.0, matching the root `packageManager`.
- Docker Desktop running Linux containers, with Docker Compose.
- Available local ports 3000, 3001 and 5432.

Use your preferred Node/pnpm installer. This workspace does not change global installations.

## Local startup

Run these commands from the repository root in PowerShell or a terminal:

```text
pnpm install
pnpm env:setup
pnpm db:config
pnpm db:up
pnpm prisma:validate
pnpm prisma:generate
pnpm prisma:migrate:deploy
pnpm dev
```

Open [Aevum](http://localhost:3000). Sign in to create conversations and chat; account/profile settings are available at `/account`. The [health endpoint](http://localhost:3001/api/v1/health), [Swagger UI](http://localhost:3001/api/v1/docs), and [OpenAPI JSON](http://localhost:3001/api/v1/openapi.json) are served by NestJS.

For sign-in, configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `apps/api/.env` and register the exact callback described in [Google login setup](docs/phase-1.md#local-google-login).

For AI responses, set `OPENAI_API_KEY` only in `apps/api/.env` and restart the API. The key is optional for startup, login and saved history. See [AI configuration](docs/phase-2.md#configuration) for approved defaults and cost controls. Never put the key in a `NEXT_PUBLIC_*` variable.

`pnpm dev` builds shared contracts and generates Prisma Client before launching both apps. Alternatively, use `pnpm dev:api` and `pnpm dev:web` in separate terminals. Ctrl+C stops the app processes. `pnpm db:down` stops the database while retaining its volume.

For built applications:

```text
pnpm build
pnpm --filter @aevum/api start
```

In a second terminal, run `pnpm --filter @aevum/web start`.

## Environment

`pnpm env:setup` copies missing example files, generates a local AUTH_SECRET when absent, and migrates the exact Phase 0 browser hostname defaults to localhost. It preserves existing provider credentials and custom configuration.

| File                  | Values                                                           |
| --------------------- | ---------------------------------------------------------------- |
| Root `.env`           | Compose database name, user, password and published port         |
| `apps/api/.env`       | `DATABASE_URL`, `API_HOST`, `API_PORT`, `WEB_ORIGIN`, `NODE_ENV` |
| `apps/web/.env.local` | Public `NEXT_PUBLIC_API_BASE_URL`                                |

Examples contain only disposable local-development values. Environment files are ignored by Git. Keep the database URL aligned with root database settings. If a password contains URL-special characters, URL-encode it in `DATABASE_URL`.

If you change the API port, update the web API URL. If you change the web port/origin, update `WEB_ORIGIN` and the web launch command. The default origin is exactly `http://localhost:3000`; opening the web app through a different hostname requires a corresponding configuration change.

`NEXT_PUBLIC_*` values are browser-visible and embedded during web builds; never put secrets there. Rebuild after changing them for production starts. Swagger is disabled when the API uses `NODE_ENV=production`.

The local database port binds to 127.0.0.1. This local scaffold is not a production deployment configuration: deployed TLS, storage encryption, real secrets and session security remain subject to their approved specifications. A Docker volume alone does not establish encryption at rest.

## Database

Prisma lives exclusively in the API package. The initial migration enables pgvector and creates no domain tables or vector indexes. Phase 1 adds User, AuthIdentity, Session, Conversation, Message and IdempotencyRecord. Phase 2 adds GenerationAttempt with reviewed partial unique indexes and lifecycle/usage checks. Prisma also maintains its own migration history.

```text
pnpm prisma:migrate:deploy
pnpm prisma:migrate:status
pnpm test:integration
```

Integration tests require a dedicated TEST_DATABASE_URL ending in _test. Run `pnpm db:test:setup` first. Tests exercise authentication, ownership, concurrency, idempotency and deletion with their own fixtures. See [test setup](docs/phase-1.md#migrations-and-tests).

Health reports **API liveness**, not database readiness. Test database readiness independently with `pnpm test:integration`. The API verifies opaque cookie sessions and enforces CSRF plus Origin on mutations; no development login bypass exists.

## Commands

| Command                                                     | Purpose                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                                  | Run web and API                                                      |
| `pnpm dev:web` / `pnpm dev:api`                             | Run one app                                                          |
| `pnpm lint`                                                 | ESLint across authored code                                          |
| `pnpm format` / `pnpm format:check`                         | Format / verify formatting; authoritative input documents excluded   |
| `pnpm typecheck`                                            | Generate required types and check all packages                       |
| `pnpm test`                                                 | Backend unit/API and frontend component tests; database not required |
| `pnpm test:integration`                                     | PostgreSQL/pgvector integration check                                |
| `pnpm build`                                                | Build shared contracts and both apps                                 |
| `pnpm db:config`                                            | Validate Compose without printing interpolated credentials           |
| `pnpm db:up` / `pnpm db:down`                               | Start healthy database / stop while retaining data                   |
| `pnpm db:logs`                                              | Inspect database logs                                                |
| `pnpm prisma:validate` / `pnpm prisma:generate`             | Validate schema / generate client                                    |
| `pnpm prisma:migrate:deploy` / `pnpm prisma:migrate:status` | Apply / inspect committed migrations                                 |

## Validation

After local environment setup and migration:

```text
pnpm install --frozen-lockfile
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm prisma:validate
pnpm db:config
```

With the API running, PowerShell can verify liveness:

```powershell
Invoke-RestMethod http://localhost:3001/api/v1/health
```

Validation outcomes and any limitations are recorded in `CODEX_PROGRESS.md`.

Phase 3 Memory management and processing are documented in [docs/phase-3.md](docs/phase-3.md). The basic Memories surface is at `/memories`; source processing runs inside the NestJS API.

## Implementation references

Phase 8 / Set 23 adds **Data & Privacy** to `/account`: streamed JSONL export, atomic workspace reset, and account deletion. See [docs/phase-8-set-23.md](docs/phase-8-set-23.md) for formats, configuration, confirmation and retry semantics, and provider-free validation. Reset preserves profile/identity but signs out every Session; account deletion removes the Aevum identity too. There is no import, recovery period, server export archive, new dependency or migration.

Phase 6 / Set 19 canonical Goals, Projects, mandatory hierarchy and manual Memory links are documented in [docs/phase-6-set-19.md](docs/phase-6-set-19.md). Use `/goals` and `/projects`; run `pnpm goals:validate-migrations` for fresh and populated Phase 5 upgrade checks. No provider calls or later-set integrations are needed.

Phase 6 / Set 20 adds Goal/Project indexing and RAG/Sources, `/search`, `/today` and the limited `/timeline`. See [docs/phase-6-set-20.md](docs/phase-6-set-20.md) for contracts, configuration, operator commands and provider-free validation. Run `pnpm set20:validate-migrations` for fresh/populated Set 19 upgrades. Embeddings remain disabled by default.

Phase 7 / Set 21 adds `/journal` with explicit saves, immutable history, tags, and version-aware Memory extraction/provenance. See [docs/phase-7-set-21.md](docs/phase-7-set-21.md). Run `pnpm set21:validate-migrations` for fresh/populated Set 20 upgrades. Journal has no direct Search/RAG/Today/Timeline integration in this set; validation uses fake providers only.

Phase 5 Chat RAG, response evidence, Sources, configuration and bounded validation are documented in [docs/phase-5.md](docs/phase-5.md).

The foundation follows the official [Next.js installation documentation](https://nextjs.org/docs/app/getting-started/installation), [NestJS Prisma integration guide](https://docs.nestjs.com/recipes/prisma), and [pgvector documentation](https://github.com/pgvector/pgvector). Version choices are pinned in package manifests and the workspace lockfile.
