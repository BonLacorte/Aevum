# Authentication & Session Architecture

**Status:** Approved for Phase 1

## Authentication Model

- Google is the only enabled V1 identity provider.
- Any Google account with a verified email may create its own personal Aevum account.
- Each account is isolated. V1 has no organizations, shared workspaces, collaboration, billing, or team features.
- NestJS owns login initiation, callback handling, identity resolution, application-session creation, logout, logout-all, CSRF verification, and authorization.
- There is no development authentication bypass.

## Google OIDC

Use Google OpenID Connect authorization-code flow with PKCE.

Validate:

- `state`;
- `nonce`;
- PKCE verifier/challenge;
- issuer/audience according to the selected Google OIDC integration;
- verified email.

Failed OAuth attempts must not create `User`, `AuthIdentity`, or `Session` records and must not retain unnecessary profile data.

## Local Identity

On first successful login:

1. resolve Google's stable provider account ID;
2. create `User` when no matching identity exists;
3. create `AuthIdentity`;
4. seed approved profile data;
5. create an application Session;
6. issue the opaque session cookie.

Later login resolves the same Aevum User by provider identity, not by email alone.

## AuthIdentity

Conceptually:

```text
AuthIdentity
- id
- userId
- provider = GOOGLE
- providerAccountId
- email
- createdAt
- updatedAt
```

V1 permits one AuthIdentity per User.

Provider + providerAccountId must be unique.

## Application Session

Use an opaque random browser token and store only a cryptographic token hash in PostgreSQL.

A User may have multiple active Sessions.

Sessions must support:

- user ownership;
- token hash;
- sliding expiration;
- absolute maximum expiration;
- revocation;
- token rotation;
- timestamps.

Exact lifetime values are configurable.

## Cookie

Baseline:

- `HttpOnly`;
- host-only;
- `Path=/`;
- `SameSite=Lax`;
- `Secure` in HTTPS deployments;
- local HTTP development is the deliberate Secure exception.

Do not store long-lived auth credentials in `localStorage`.

## CSRF

State-changing cookie-authenticated requests require:

- valid Session;
- exact allowed Origin;
- session-bound server-issued CSRF token;
- matching custom header such as `X-CSRF-Token`.

The CSRF token is not authentication authority.

Set 23's [approved amendment](../decisions/phase-8-set-23-implementation-amendment.md) permits an export-only native form to submit exactly one `csrfToken` field in `application/x-www-form-urlencoded`. Origin, authenticated Session and timing-safe verification still apply; no query token is accepted. All other mutations retain header CSRF. Export revalidates live Session/account state outside its read-only content snapshot before every page and immediately before completion.

Workspace reset deletes every Session and preserves User/AuthIdentity/profile. Full account deletion also removes AuthIdentity and User. Both clear browser Session/flow cookies after commit. A callback that observed an existing identity but loses that account before its authoritative locked re-read fails with `OAUTH_FLOW_STALE`; it cannot recreate the account in that callback. A fresh verified sign-in initially finding no identity may register a new UUID. No Google revocation or new authentication system is introduced.

## Authorization

Every personal operation derives `userId` from the server-validated Session.

Never authorize with a client-supplied `userId`.

Use:

- `401` — no valid Session;
- `403` — forbidden operation where disclosure is safe;
- `404` — missing resource or resource hidden by ownership.

## Development Origins

- Web: `http://localhost:3000`
- API: `http://localhost:3001`

Authenticated CORS uses an exact-origin allowlist with credentials as required and never wildcard `*`.

## Account State

- `ACTIVE`
- `DISABLED`

Disabled users cannot establish/use active Sessions.

## Logout

- current logout revokes current Session;
- logout-all revokes all Sessions for the current User.

## Destructive Account Operations

Full data/account erasure must revoke active Sessions before destructive processing completes.
