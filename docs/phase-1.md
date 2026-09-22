# Phase 1 operation and contracts

The approved scope is [Identity & Core Persistence](../specs/phases/01-identity-core-persistence.md), including the [implementation amendment](../specs/decisions/phase-1-implementation-amendment.md). No Phase 2 functionality is included.

## Local Google login

Run `pnpm env:setup`. It preserves existing credentials, generates a random local `AUTH_SECRET` if missing, and replaces only the exact Phase 0 browser defaults with `localhost`.

In Google Cloud Console, create an OAuth client of type **Web application** and register this redirect URI exactly:

```text
http://localhost:3001/api/v1/auth/google/callback
```

Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `apps/api/.env`. Configure the Google consent screen/audience as appropriate for your project. Never put provider credentials or `AUTH_SECRET` in the web environment or version control. Restart the API after changes. Login requests only `openid email profile`; provider access/refresh/ID tokens are never persisted.

Use `http://localhost:3000` for the web app and `http://localhost:3001` for the API. Mixing localhost and 127.0.0.1 breaks same-site cookie assumptions. PostgreSQL may continue to use 127.0.0.1.

`PUBLIC_API_URL` is a fixed origin used to build the callback. `WEB_ORIGIN` is the fixed post-login destination and must belong to the exact `WEB_ORIGINS` comma-separated allowlist, if supplied. Browser requests send credentials. Deployed API and frontend must use HTTPS and same-site hosts; HTTP is for loopback development. No client-provided redirect destination is accepted.

## Sessions and security

Session cookies contain 32 random bytes, base64url encoded. PostgreSQL stores SHA-256 hashes only. Successful login rotates the current browser token while allowing other sessions. Idle expiry is seven days, capped by an absolute 30-day lifetime. Revocation and disabled accounts are checked on every authenticated request; writes recheck under the user transaction lock.

Cookies are host-only, HttpOnly, Path=/, SameSite=Lax; HTTPS uses Secure and the `__Host-` prefix. Local HTTP names are `aevum_session` and `aevum_flow`. The encrypted flow cookie uses a purpose-derived AES-256-GCM key, state, nonce, PKCE verifier and a ten-minute expiry. Starting login replaces the pending flow. Google authorization codes are single-use. ID-token signature, issuer, audience, expiry, nonce, state and verified email are checked.

`GET /api/v1/auth/csrf` returns `{ "csrfToken": "..." }` with `Cache-Control: no-store`. It is an HMAC bound to the opaque session token. Mutations require this value in `X-CSRF-Token`, an exact allowed `Origin`, and a valid session. Tokens stay in browser memory/cookies, never localStorage. Successful reads refresh idle expiry without rotating the token.

Configurable positive integer settings: `SESSION_IDLE_SECONDS=604800`, `SESSION_ABSOLUTE_SECONDS=2592000`, `OAUTH_FLOW_SECONDS=600`, `IDEMPOTENCY_SECONDS=86400`, `DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=100`. `AUTH_SECRET` must be 64 hex characters and required in production. Rotation of this secret invalidates pending flows and cursors; it does not revoke existing sessions.

## API

Generated OpenAPI is at `/api/v1/openapi.json`, with Swagger at `/api/v1/docs`, outside production. All paths below have `/api/v1` prefix. Resource responses are explicit DTOs without ownership IDs, session hashes, provider credentials or internal sequence counters.

| Method               | Path                               | Contract                                                          |
| -------------------- | ---------------------------------- | ----------------------------------------------------------------- |
| GET                  | `/auth/google`                     | Begin Google login; optional validated `timezone`, `locale` seeds |
| GET                  | `/auth/google/callback`            | Validate flow, resolve identity, establish session, redirect      |
| GET                  | `/auth/csrf`                       | Current session CSRF token                                        |
| POST                 | `/auth/logout`, `/auth/logout-all` | Revoke current/all sessions; 204                                  |
| GET / PATCH          | `/users/me`                        | Read/edit displayName, avatarUrl, timezone, locale                |
| GET / POST           | `/conversations`                   | Paginated list / idempotent creation                              |
| GET / PATCH / DELETE | `/conversations/:id`               | Owner-scoped read / metadata update / permanent deletion          |
| GET / POST           | `/conversations/:id/messages`      | Sequence-ordered list / idempotent USER message creation          |
| DELETE               | `/messages/:id`                    | Permanent deletion; 204                                           |

PATCH profile and PATCH/DELETE Conversation require `X-Resource-Version` as a positive integer. Missing/invalid is 422; stale is 409. Conversation ownership is checked before reporting a version conflict. Accepted metadata updates increment version. Message activity updates `lastActivityAt` without changing Conversation version or metadata `updatedAt`.

Nullable displayName/avatarUrl/title may be cleared explicitly. Omitted fields are unchanged; empty PATCH is rejected. Timezone must be recognized by the runtime's IANA timezone database, locale a valid BCP 47 tag. Avatar URLs require HTTPS. Display name/title/avatar URL/Message limits are 100/200/2048/50000 Unicode characters, respectively. Profile email/status and Message role/sequence/ownership are server-controlled. Markdown is stored as text; Phase 1 does not render conversation content.

Conversation list accepts `status=active|archived|all` (default active), `limit`, and `cursor`; order is `lastActivityAt DESC, id DESC`. Message list accepts `limit` and `cursor`; order is sequence ascending. Sequence is returned as a decimal string to preserve bigint precision. Cursors are authenticated and scoped to the owner, collection and filter. These are live collections, not snapshot pagination: new activity can move a Conversation ahead of an existing cursor.

`archived: true` prevents new Messages with 409 `CONVERSATION_ARCHIVED`; explicit `archived: false` restores writing. Archived Conversations remain readable. A replay of an already completed message creation returns its original response even when subsequently archived.

Creation requires `Idempotency-Key` (1–128 printable non-space ASCII characters). Keys are hashed and scoped to user and operation (including target Conversation for messages). Receipt and resource commit together. Same request/key replays the original 201 resource; different payload is 409. Explicit null and omitted Conversation title normalize to the same request. Per-user PostgreSQL row locks serialize integrity-sensitive writes across API processes; bounded retries handle unique/serialization races. No external provider calls run in transactions.

Deleting a resource removes its records and scrubs associated receipt response/fingerprint/resource pointers, retaining only a retired marker until expiry. Replay of a retired key returns 404, including different payloads. Expired receipts are removed opportunistically on that user's next durable creation, at which point the key can be reused. No cleanup worker is added. Message deletion does not rewind sequence or activity history. Conversation deletion explicitly retires receipts, deletes Messages, then the Conversation in one transaction. Restrictive FKs prevent accidental broad cascades.

Malformed JSON returns 400; semantic validation 422; missing session 401; CSRF/disabled login 403; absent/hidden records 404; conflicts 409; temporary dependencies 503. Errors are `application/problem+json` with stable `code`, `requestId`, and optional field `errors`. A fresh server-generated request ID appears in `X-Request-Id`, logs, and problem bodies. Logs exclude request content, headers, cookies, URLs and query strings.

## Migrations and tests

`20260921120000_identity_core` adds six models and indexes without changing the Phase 0 pgvector extension. UUIDv7 generation occurs in Prisma. Dates use UTC `timestamptz(3)`. Composite Message/Conversation ownership FKs, positive counters, content bounds and scrubbed-retired-receipt checks enforce database integrity. No existing domain data requires backfill because Phase 0 had no domain tables.

Set `TEST_DATABASE_URL` in `apps/api/.env` to a dedicated disposable database whose name ends in `_test`, for example the value in `.env.example`. It must differ from `DATABASE_URL`.

```text
pnpm db:up
pnpm prisma:migrate:deploy
pnpm prisma:migrate:status
pnpm db:test:setup
pnpm test:integration
```

Test setup creates only the named test database if absent and deploys migrations. Tests create uniquely identified fixtures and remove their own rows. Integration test entry points refuse a database without the `_test` suffix. They never reset the development volume.

`pnpm test` includes API/OpenAPI and local HTTP OIDC provider security tests plus frontend components. Integration tests exercise the same OIDC flow with signed test ID tokens and real PostgreSQL. There is no development login bypass in application code. Run lint, format check, typecheck, test, integration, build, Prisma validate/generate, and Compose validation as described in the README. Actual results and live browser limitations are recorded in `CODEX_PROGRESS.md`.
