# Aevum

A personal AI Life Operating System developed through Specification-Driven Development.

**Current scope: Phase 0 — Repository Foundation.** The page checks connectivity to a NestJS backend. Product features and Google OAuth are not implemented.

## Authority

Read [AEVUM_SDD.md](AEVUM_SDD.md), [AGENTS.md](AGENTS.md), and [CODEX_BOOTSTRAP_PROMPT.md](CODEX_BOOTSTRAP_PROMPT.md) before implementation. [CODEX_PROGRESS.md](CODEX_PROGRESS.md) records actual implementation and validation state. [Phase 0 specification](specs/phase-0-foundation.md) documents the approved foundation behavior.

## Workspace

| Location          | Responsibility                                          |
| ----------------- | ------------------------------------------------------- |
| `apps/web`        | Next.js rendering, interaction, and API consumption     |
| `apps/api`        | NestJS API, rejecting auth boundary, Prisma integration |
| `packages/shared` | Explicit public transport contracts                     |
| `specs`           | Implementation specifications subordinate to the SDD    |
| `docker`          | Local PostgreSQL/pgvector Compose configuration         |
| `scripts`         | Workspace setup helpers                                 |

Next.js contains no business API. No personal domain data is stored in Phase 0.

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

Open [Aevum](http://localhost:3000). The page should report **API is reachable**. The [health endpoint](http://127.0.0.1:3001/api/v1/health), [Swagger UI](http://127.0.0.1:3001/api/v1/docs), and [OpenAPI JSON](http://127.0.0.1:3001/api/v1/openapi.json) are served by NestJS.

`pnpm dev` builds shared contracts and generates Prisma Client before launching both apps. Alternatively, use `pnpm dev:api` and `pnpm dev:web` in separate terminals. Ctrl+C stops the app processes. `pnpm db:down` stops the database while retaining its volume.

For built applications:

```text
pnpm build
pnpm --filter @aevum/api start
```

In a second terminal, run `pnpm --filter @aevum/web start`.

## Environment

`pnpm env:setup` copies example files only when the destination does not exist. It preserves existing configuration.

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

Prisma lives exclusively in the API package. The initial migration enables pgvector and creates no domain tables or vector indexes. Prisma also maintains its own migration history.

```text
pnpm prisma:migrate:deploy
pnpm prisma:migrate:status
pnpm test:integration
```

The integration check uses the configured database and performs read-only connectivity, extension and vector queries. It does not create or delete personal records.

Health reports **API liveness**, not database readiness. Test database readiness independently with `pnpm test:integration`. The API guard rejects protected requests until Phase 1 implements approved session verification; no development login bypass exists.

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
Invoke-RestMethod http://127.0.0.1:3001/api/v1/health
```

Validation outcomes and any limitations are recorded in `CODEX_PROGRESS.md`.

## Implementation references

The foundation follows the official [Next.js installation documentation](https://nextjs.org/docs/app/getting-started/installation), [NestJS Prisma integration guide](https://docs.nestjs.com/recipes/prisma), and [pgvector documentation](https://github.com/pgvector/pgvector). Version choices are pinned in package manifests and the workspace lockfile.
