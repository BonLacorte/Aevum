# Aevum SDD Decision Addendum — DEC-102 through DEC-178

**Status:** Approved  
**Applies after:** `AEVUM_SDD.md` v0.1 baseline

This addendum records the post-bootstrap decisions approved through SDD Question Sets 9–12. If a statement here is more specific than the baseline SDD, this approved addendum controls that narrower behavior.

## Authentication and Sessions

- **DEC-102** — Any verified Google account may create its own personal Aevum user in V1.
- **DEC-103** — Each user receives an isolated personal workspace. V1 still has no organizations, shared data, collaboration, billing, or team features.
- **DEC-104** — Application sessions use opaque random tokens with authoritative session records stored in PostgreSQL.
- **DEC-105** — Raw session tokens are never persisted; only cryptographic hashes are stored server-side.
- **DEC-106** — Google authentication uses OpenID Connect authorization-code flow with PKCE plus `state` and `nonce` validation, owned by NestJS.
- **DEC-107** — Google email must be verified before an Aevum account/session can be established.
- **DEC-108** — Google identity is represented separately from `User` through an `AuthIdentity` model. V1 allows one identity per user.
- **DEC-109** — Sessions use sliding expiration with an absolute maximum lifetime. Exact durations are configurable.
- **DEC-110** — A User may have multiple simultaneous sessions/devices.
- **DEC-111** — Logout revokes the current session. Settings also supports revoking all sessions.
- **DEC-112** — Cookie-authenticated mutations require deliberate CSRF defenses in addition to origin/SameSite controls.
- **DEC-113** — V1 has no development authentication bypass. Tests may use test-only helpers.
- **DEC-114** — API semantics distinguish `401`, `403`, and `404`, and must not reveal another user's hidden resource through authorization errors.
- **DEC-115** — First successful Google login creates `User` + `AuthIdentity`; later logins resolve by stable Google provider identity.
- **DEC-116** — Account/data erasure revokes active sessions before destructive processing completes.
- **DEC-117** — Browser-facing local development uses `http://localhost:3000` for web and `http://localhost:3001` for API.
- **DEC-118** — Failed OAuth attempts do not create a User or Session and must not retain unnecessary Google profile information.

## User / Database Conventions

- **DEC-119** — `User` is minimal: ID, email, optional display name/avatar, timezone, locale, timestamps, and account status.
- **DEC-120** — Google profile data may seed the Aevum profile on first login, but user-edited display name/avatar are not automatically overwritten afterward.
- **DEC-121** — Google stable provider ID remains identity authority. Verified email may refresh without creating a new Aevum User.
- **DEC-122** — User locale is persisted and may later be user-editable.
- **DEC-123** — V1 account states are `ACTIVE` and `DISABLED`.
- **DEC-124** — Prisma/TypeScript uses camelCase while PostgreSQL uses snake_case through explicit mappings.
- **DEC-125** — PostgreSQL tables use plural snake_case; Prisma models use singular PascalCase.
- **DEC-126** — Persisted domain IDs use UUID v7 where practical.
- **DEC-127** — Mutable canonical records generally use `createdAt`/`updatedAt`; semantic timestamps are added only when meaningful. Permanent deletion is not represented by `deletedAt`.
- **DEC-128** — Privacy-sensitive deletion is orchestrated explicitly by application services/transactions rather than relying broadly on implicit DB cascades.
- **DEC-129** — User-owned uniqueness constraints are scoped to the owning user.
- **DEC-130** — Tag-like identifiers use normalized case-insensitive uniqueness while retaining display formatting.
- **DEC-131** — Persistent schema evolution uses reviewed Prisma migrations; `prisma db push` is not the normal Aevum migration workflow.
- **DEC-132** — Development creates/reviews migrations; CI validates; deployed environments use `prisma migrate deploy`.
- **DEC-133** — Production/personal databases receive no fake personal seed data automatically.
- **DEC-134** — V1 relies on NestJS authorization and owner-scoped queries rather than PostgreSQL Row-Level Security.

## Conversations / Messages / Evidence

- **DEC-135** — Every Conversation belongs to exactly one User; no shared conversations in V1.
- **DEC-136** — Conversation stores owner, optional title, title source, timestamps, and optional archive timestamp.
- **DEC-137** — Conversations support Archive and Permanent Delete; deletion invokes provenance cleanup.
- **DEC-138** — Persisted conversation roles are `USER` and `ASSISTANT`; system/application prompts are not ordinary Messages.
- **DEC-139** — Sent Messages are immutable in V1. Corrections occur through a new user statement or Memory correction.
- **DEC-140** — Individual Messages may be permanently deleted, with source/provenance consequences based on message role.
- **DEC-141** — Assistant Message canonical content is final Markdown response text; hidden chain-of-thought is never persisted.
- **DEC-142** — Assistant Messages retain limited provider/model/request metadata for debugging and evaluation.
- **DEC-143** — V1 does not persist complete raw LLM prompt snapshots.
- **DEC-144** — Response evidence points to actual domain records rather than depending solely on rebuildable `SearchDocument` records.
- **DEC-145** — Historical responses preserve the evidence version/content actually used even if that information later changes.
- **DEC-146** — Evidence selection order is persisted.
- **DEC-147** — Current-conversation context and retrieved long-term evidence are separate context channels.
- **DEC-148** — Conversation-context limits are configurable and evaluation-driven.
- **DEC-149** — Long threads use recent context plus relevant older retrieval; conversation summarization is not required initially.
- **DEC-150** — Conversation title generation occurs asynchronously and must not block chat.
- **DEC-151** — Title generation uses the durable PostgreSQL Job system.
- **DEC-152** — Generated conversation titles may aid organization/search but are not independent factual RAG evidence.
- **DEC-153** — Message ordering is deterministic using timestamps plus a stable tie-breaker; UUID ordering alone is insufficient.
- **DEC-154** — If assistant generation fails, the user's Message remains; retry generates an assistant response against the existing source Message rather than duplicating the user source.

## REST / API / Concurrency

- **DEC-155** — API errors use Problem Details (`application/problem+json`) with Aevum extensions such as `code`, `requestId`, and optional field errors.
- **DEC-156** — Every API request receives a unique `requestId`, returned to the client and included in server logs/errors.
- **DEC-157** — API instants use UTC ISO-8601 strings. Date-only business values remain date-only.
- **DEC-158** — Growing collections use cursor-based pagination.
- **DEC-159** — Default and maximum page sizes are configurable server values.
- **DEC-160** — Single-resource success responses use the resource object directly; collections use `{ data, page: { nextCursor } }`.
- **DEC-161** — Mutable resources generally use `PATCH`; full-resource `PUT` replacement is not the default.
- **DEC-162** — NestJS DTO validation is strict and rejects unknown/unrecognized fields.
- **DEC-163** — Baseline HTTP semantics: malformed syntax `400`; unauthenticated `401`; forbidden operation `403`; hidden/not-found resource `404`; conflict/stale write `409`; semantically invalid input `422`; rate limit `429`; temporary dependency/internal unavailability `503`.
- **DEC-164** — Mutable resources use optimistic concurrency/versioning; stale writes return `409 Conflict`.
- **DEC-165** — Durable POST operations that can duplicate on retry support `Idempotency-Key` semantics scoped by user + endpoint + key for a configurable retention period.
- **DEC-166** — Chat/user-message submission specifically requires idempotency protection.
- **DEC-167** — Successful synchronous permanent deletion returns `204 No Content`. A later retry or another user's hidden resource returns `404`.
- **DEC-168** — Long-running destructive operations such as full data erasure may return `202 Accepted` and expose feature-specific processing state.
- **DEC-169** — Internal durable Jobs are not exposed through a generic client `/jobs` API.
- **DEC-170** — Authenticated browser CORS uses a configurable exact-origin allowlist with credentials; wildcard `*` is forbidden for authenticated requests.
- **DEC-171** — Session cookie baseline: `HttpOnly`, host-only, `Path=/`, `SameSite=Lax`, and `Secure` in HTTPS deployments. Local HTTP development is the deliberate Secure exception.
- **DEC-172** — CSRF uses a server-generated session-bound token returned to authenticated clients and echoed in a custom mutation header, together with Origin/allowlist checks. The CSRF token is not authentication authority.
- **DEC-173** — Opaque application session tokens rotate after successful OAuth login and on security-sensitive session transitions, invalidating prior tokens.
- **DEC-174** — APIs expose only explicit supported filters/sorts; arbitrary database-field filtering/sorting is not allowed.
- **DEC-175** — OpenAPI is generated from NestJS contracts and contract drift/breakage should be detected by CI/tests. SDD remains authoritative over generated OpenAPI.
- **DEC-176** — Integrity-sensitive canonical writes use database transactions where required; slow external AI/provider work must never run while holding database transactions open.
- **DEC-177** — Request/job retries must be idempotent and must not create duplicate durable Messages, Memories, provenance links, or equivalent records.
- **DEC-178** — `/api/v1` remains the V1 namespace. Breaking external contract changes require compatibility handling or a later API version; internal refactors alone do not justify `/v2`.
