# Codex Prompt — Aevum Phase 1 Planning Gate

Read these files completely before changing code:

1. `AEVUM_SDD.md`
2. `AGENTS.md`
3. `CODEX_PROGRESS.md`
4. `specs/decisions/phase-1-decisions.md`
5. `specs/architecture/authentication.md`
6. `specs/architecture/database-conventions.md`
7. `specs/architecture/api-conventions.md`
8. `specs/domains/users.md`
9. `specs/domains/conversations.md`
10. `specs/phases/01-identity-core-persistence.md`

Do not modify files, install dependencies, create migrations, or begin implementation yet.

First produce a Phase 1 implementation plan covering:

- Prisma models and migration strategy;
- Google OIDC/PKCE integration;
- opaque Session design and token hashing;
- CSRF design;
- owner-scoped authorization;
- optimistic concurrency;
- idempotency;
- API endpoints/contracts;
- `localhost:3001` transition;
- test strategy;
- validation commands;
- every proposed new dependency and the specified problem it solves;
- any ambiguity/conflict requiring approval.

Do not add Redis, BullMQ, WebSockets, Memory/RAG/LLM functionality, a generic Job worker, or other later-phase features.

After presenting the plan, stop and wait for explicit approval before changing the repository.
