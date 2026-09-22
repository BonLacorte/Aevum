# Database & Persistence Conventions

**Status:** Approved

## Naming

Prisma/TypeScript:

- singular PascalCase models;
- camelCase fields.

PostgreSQL:

- plural snake_case tables;
- snake_case columns.

Use Prisma `@map` / `@@map` where appropriate.

## IDs

Use opaque UUID v7 identifiers where practical.

Do not rely on UUID ordering alone for semantic chronology.

## Time

Persist instants in UTC.

Mutable canonical records generally include:

- `createdAt`;
- `updatedAt`.

Add semantic timestamps only when meaningful.

Do not add `deletedAt` to entities whose specification requires permanent deletion.

API instants use UTC ISO-8601. Date-only concepts remain date-only.

## Ownership

All user-owned persistence must be scoped to the authenticated owner.

V1 does not require PostgreSQL Row-Level Security; NestJS authorization + owner-scoped queries are the security boundary.

## Uniqueness

User-owned uniqueness is scoped to the owner.

Case-insensitive tag-like identity uses a normalized value while preserving display formatting.

## Migrations

Normal persistent schema evolution uses reviewed Prisma migrations.

Do not use `prisma db push` as the normal Aevum workflow.

- Development: create and review migrations.
- CI: validate migrations.
- Deployment: `prisma migrate deploy`.

No automatic fake personal seed data in real/personal environments.

## Deletion

Privacy-sensitive deletion is explicitly orchestrated by application services and transactions.

Do not rely broadly on implicit database cascades for domain/privacy semantics.

## Transactions

Use transactions where integrity-sensitive canonical writes must be atomic.

Never hold a transaction open during slow external network/provider calls.

## Optimistic Concurrency

Mutable resources carry a version/revision.

Stale writes return `409 Conflict`.

The exact transport mechanism must be consistent, documented in OpenAPI, and tested.

## Idempotency

Durable POST operations that could duplicate on retry support `Idempotency-Key`.

Scope:

- authenticated user;
- endpoint/operation;
- key.

Retention is configurable.

Retries must not create duplicate durable resources.
