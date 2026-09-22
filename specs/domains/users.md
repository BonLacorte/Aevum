# User Domain Specification

**Status:** Approved for Phase 1

## User

Conceptual fields:

```text
User
- id: UUIDv7
- email
- displayName?
- avatarUrl?
- timezone
- locale
- status: ACTIVE | DISABLED
- version
- createdAt
- updatedAt
```

## Identity

`User.id` is the canonical Aevum identity.

Email is profile/contact data, not authentication authority.

Stable Google identity resolves through `AuthIdentity.providerAccountId`.

## First Login

Verified Google profile data may seed email, display name, and avatar.

After creation:

- user-edited display name/avatar belong to Aevum;
- do not overwrite them automatically on every login;
- verified email may refresh without creating a second User.

## Timezone

Store an IANA timezone identifier.

Persistent timestamps remain UTC; user-visible chronology uses the user's timezone.

## Locale

Persist locale (for example `en-US` or `en-PH`).

It may be seeded from available context and edited later.

## Status

`ACTIVE`: account may authenticate/use Aevum.

`DISABLED`: session creation/use is blocked; data is not automatically deleted.

## Isolation

Any verified Google account may create an isolated personal account.

This does not authorize shared workspaces, collaboration, teams, organizations, or billing.

## Profile Update

Use `PATCH`.

Reject unknown fields.

Use optimistic concurrency; stale writes return `409`.

## Seed Data

Do not create fake personal Journals, Memories, Goals, Projects, or Conversations automatically.
