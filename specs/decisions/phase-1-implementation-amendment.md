# Phase 1 implementation amendment

Status: explicitly approved by the user on 2026-09-21, before implementation.

This narrower amendment controls Phase 1 where it differs from the baseline or planning documents. All other approved Phase 1 decisions remain in effect.

## Authentication and configuration

- Configurable defaults: seven-day sliding Session expiry, 30-day absolute lifetime, ten-minute OAuth flow lifetime, 24-hour idempotency retention, page size 20, maximum 100.
- Temporary OAuth state uses an authenticated-encrypted, short-lived HttpOnly cookie. One pending attempt per browser; a new initiation replaces it. No PostgreSQL OAuth-flow table.
- Google OIDC/PKCE remains owned by NestJS. Application Sessions remain opaque and hash-only in PostgreSQL.
- Session-bound CSRF tokens use HMAC-SHA-256 over a fixed purpose string, keyed by the opaque Session token. Mutations also require exact Origin validation.
- UTC is the fallback timezone. Browser IANA timezone can be used for profile setup/update. Prefer valid provider/browser locale, otherwise en-US.
- Editable profile fields: display name, avatar URL, timezone, locale. Email/status remain server-controlled.
- Approved direct dependencies: openid-client, jose, cookie, class-validator, class-transformer, with compatible pinned versions.

## Concurrency, activity and archive

- User/Conversation mutations use X-Resource-Version. Missing/invalid required version: 422. Stale version: 409. Check ownership before revealing conflicts.
- Conversation metadata version protects title/archive mutations. New Messages do not increment it.
- Add lastActivityAt. Initialize on Conversation creation; new Messages update it. Conversation lists default to lastActivityAt descending, then stable ID descending.
- Archive is organizational. Archived Conversations remain readable and can later be historical context, but reject new Messages until explicitly restored with archived: false. No automatic restoration.
- Messages have authoritative ascending per-conversation sequence ordering. createdAt remains timestamp metadata.
- Active Conversations are the default list; archived/all are explicit filters.

## Idempotency and deletion

- Conversation/USER Message creation require Idempotency-Key scoped to user, operation/resource and key, with configurable retention.
- Successful duplicate requests replay the original result; changed payload returns 409. Failed transactions leave no successful receipt.
- Permanent deletion scrubs response/resource payloads and fingerprints from related receipts and retains minimal retired-key markers until expiry. Retired-key replay returns 404 and cannot recreate data during retention.
- Message creation/deletion and Conversation deletion use explicit transactions. No premature provenance, Memory, evidence or Job implementation.

## Limits and UI

- Display name: 100 characters; Conversation title: 200; avatar URL: 2048; Message content: 50,000.
- Avatar URLs require HTTPS in normal deployed use.
- Minimal login/account/profile UI only. No full Conversation/Chat UI.
- Browser-facing development web/API use localhost:3000 and localhost:3001 respectively.

## Approved implementation detail

- UUIDv7 through Prisma; explicit snake_case mappings and restrictive foreign keys.
- Fixed frontend callback destination, no arbitrary return URL. OAuth failures use safe Problem Details.
- HTTP cookies and CSRF/session responses are not cached. Raw credentials, codes, tokens and personal request bodies are not logged.
- Single-resource responses are explicit DTOs; collections use data/page.nextCursor. Cursors are authenticated and bound to owner/collection/filter.
- Profile/conversation PATCH and Conversation DELETE require X-Resource-Version; immutable Message DELETE does not.
- No Phase 2 or later implementation is authorized by this amendment.
