# REST API Conventions

**Status:** Approved

## Namespace

V1:

```text
/api/v1
```

Internal refactors do not justify a new API version.

## Media Types

Success: `application/json`  
Errors: `application/problem+json`

## Problem Details

Errors use Problem Details with Aevum extensions:

```json
{
  "type": "about:blank",
  "title": "Validation failed",
  "status": 422,
  "detail": "One or more fields are invalid.",
  "code": "VALIDATION_FAILED",
  "requestId": "…",
  "errors": {
    "title": ["Title is required."]
  }
}
```

Never expose stack traces, SQL details, secrets, or credentials.

## Request IDs

Every request gets a unique `requestId`.

It is included in server logs, a response header, and error bodies where applicable.

## Status Semantics

- `400` malformed syntax/JSON
- `401` unauthenticated
- `403` forbidden where disclosure is safe
- `404` absent or hidden by ownership
- `409` stale version/conflict
- `422` semantically invalid input
- `429` rate limit
- `503` temporary dependency/service unavailability

## Validation

Strict NestJS DTO validation.

Unknown fields are rejected, not silently accepted.

## Success Shapes

Single resource: return the resource object directly.

Collection:

```json
{
  "data": [],
  "page": {
    "nextCursor": "…"
  }
}
```

## Pagination

Use cursor pagination for growing collections.

Default and max page sizes are configurable.

## Filtering / Sorting

Each endpoint explicitly defines supported filters and sort orders.

No arbitrary client-controlled database-field filtering/sorting.

## Mutation

Use `PATCH` for partial update.

## Optimistic Concurrency

Mutable resources expose/use a version/revision.

Stale writes return `409`.

The mechanism must be consistent, documented, and tested.

## Idempotency

Use `Idempotency-Key` on durable POST operations where retries could duplicate data.

Message creation specifically requires it.

## Deletion

Successful synchronous permanent delete: `204 No Content`.

Later retry or another user's hidden resource: `404`.

Set 23 workspace reset and account deletion are synchronous, single owner-locked transactions and return `204` only after commit. There is no `202`/Job fallback. They require exact confirmation but no Idempotency-Key or resource version, and retain no receipt/tombstone. After success the old Session returns `401`; an uncertain network outcome must not be automatically replayed or inferred from a later `401`.

Do not expose a generic public `/jobs` API.

## CORS / CSRF

Authenticated browser CORS:

- exact-origin allowlist;
- credentials when required;
- never wildcard `*`.

Mutations require valid Session, allowed Origin, and session-bound CSRF token/header.

The approved Set 23 exception is only `POST /api/v1/privacy/export`: native browser downloads may submit `application/x-www-form-urlencoded` containing exactly one string `csrfToken` field. Unknown/duplicate fields and all query parameters are rejected. Exact Origin and timing-safe Session-bound CSRF verification remain mandatory. JSON clients send `{}` with the existing header. The response is streamed UTF-8 `application/x-ndjson`, not a JSON array; it is no-store and requires a final completion marker. See [privacy finalization](privacy-finalization.md).

## OpenAPI

Generate OpenAPI from NestJS contracts.

CI/tests should detect contract drift/breakage where practical.

If generated OpenAPI conflicts with approved SDD, the SDD wins and implementation must be corrected.

## Transactions / Retries

Use transactions for integrity-sensitive canonical writes.

Do not perform slow external calls inside DB transactions.

Retries must not duplicate durable resources or integrity relationships.
