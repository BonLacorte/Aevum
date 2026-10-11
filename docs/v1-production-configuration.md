# V1 production configuration

Authority: DEC-756–815 and the Set 24 implementation amendment. Runtime defaults remain those approved in earlier phases. Never put secrets in NEXT_PUBLIC variables, terminal arguments, screenshots or logs.

Production consists of Next.js, NestJS and PostgreSQL/pgvector behind an operator-controlled HTTPS edge. Set `NODE_ENV=production` explicitly when starting the API. Next production build/start select production mode. `.env` loading does not replace environment variables already injected by the process supervisor. Keep server secrets out of the web build environment.

## Required configuration

| Setting                  | Component         | Production requirement                 | Secret / browser exposure                 | Validation                                                                                         |
| ------------------------ | ----------------- | -------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| DATABASE_URL             | API/Prisma CLI    | Required, no default                   | Secret, server only                       | PostgreSQL scheme, host and database; operator supplies TLS according to database trust boundary   |
| NODE_ENV                 | API/web launcher  | Explicit production                    | Public fact, not a browser secret         | development/test/production                                                                        |
| WEB_ORIGIN               | API auth          | Explicit HTTPS origin                  | Non-secret, server                        | Exact origin in allowlist                                                                          |
| WEB_ORIGINS              | API CORS/CSRF     | Explicit comma-separated HTTPS origins | Non-secret, server                        | No wildcard, credentials, query or path                                                            |
| PUBLIC_API_URL           | API auth          | Explicit HTTPS origin                  | Non-secret, server                        | Exact origin; callback appends /api/v1/auth/google/callback                                        |
| AUTH_SECRET              | API               | Required                               | Secret, server                            | 32 random bytes as 64 hex characters; obvious repeated-character placeholder rejected              |
| GOOGLE_CLIENT_ID         | API               | Required                               | Non-secret configuration, server          | Nonempty; operator registers exact callback                                                        |
| GOOGLE_CLIENT_SECRET     | API               | Required                               | Secret, server                            | Nonempty; never validated by calling Google at startup                                             |
| NEXT_PUBLIC_API_BASE_URL | Web build/runtime | Required HTTPS URL ending /api/v1      | Intentionally browser exposed; non-secret | No credentials, query or fragment                                                                  |
| OPENAI_API_KEY           | API               | Optional                               | Secret, server                            | Trimmed consistently; missing key preserves unavailable Chat/Memory and lexical retrieval behavior |

Google callback registration is an operator step; Set 24 makes no Google call. Web and API should share an origin, or use same-site HTTPS subdomains compatible with SameSite=Lax. A changed NEXT_PUBLIC_API_BASE_URL requires rebuilding web assets, not only restarting the process.

## Server tuning inventory

Every setting below is optional, non-secret, server-only, usable in dev/test/production. Invalid explicit values fail configuration validation. Numeric values must be finite safe integers unless listed as fractions. The settings do not become client-controlled. Worker flags accept exactly `true` or `false`; test mode forces workers off. Values are defaults, not recommendations to increase limits.

| Setting                                         | Default          | Validation / relationship                                              |
| ----------------------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| API_HOST / API_PORT                             | localhost / 3001 | Bind host syntax; port 1–65535; expose only private interfaces         |
| SESSION_IDLE_SECONDS / SESSION_ABSOLUTE_SECONDS | 604800 / 2592000 | Positive, representable expiry; idle ≤ absolute                        |
| OAUTH_FLOW_SECONDS / IDEMPOTENCY_SECONDS        | 600 / 86400      | Positive, representable expiry                                         |
| DEFAULT_PAGE_SIZE / MAX_PAGE_SIZE               | 20 / 100         | 1–100; default ≤ maximum                                               |
| AEVUM_READINESS_TIMEOUT_MS                      | 2000             | 1–60000; bounded connection/query probes                               |
| AEVUM_SHUTDOWN_MS                               | 75000            | Positive ≤3600000; production validates configured drain compatibility |
| AI_STREAM_STALL_TIMEOUT_MS                      | 30000            | Positive ≤3600000; abort blocked Chat writes                           |

Chat prefix `AI_`:

| Suffix                                            | Default                | Bounds                                          |
| ------------------------------------------------- | ---------------------- | ----------------------------------------------- |
| CHAT_MODEL / REASONING_EFFORT                     | gpt-5.6-terra / medium | Identifier ≤200; none/low/medium/high/xhigh/max |
| INPUT_TOKEN_BUDGET / MAX_OUTPUT_TOKENS            | 32768 / 32768          | 256–1000000 / 1–128000                          |
| FIRST_TEXT_TIMEOUT_MS / OVERALL_TIMEOUT_MS        | 30000 / 120000         | 1–3600000; first ≤ overall                      |
| PRE_OUTPUT_RETRIES / RETRY_BACKOFF_MS             | 2 / 500                | 0–5 / 1–10000                                   |
| PERSISTENCE_TIMEOUT_MS / PERSISTENCE_ATTEMPTS     | 10000 / 3              | 1–3600000 / 1–5                                 |
| ATTEMPT_DEADLINE_MS                               | 130000                 | Covers overall plus persistence                 |
| USER_CONCURRENCY                                  | 1                      | 1–10                                            |
| USER_ATTEMPTS_PER_MINUTE / USER_ATTEMPTS_PER_HOUR | 10 / 60                | 1–1000 / 1–10000                                |
| RECONCILE_INTERVAL_MS                             | 2000                   | 100–30000                                       |

Memory prefix `AEVUM_MEMORY_` (the actual reasoning setting is `REASONING`, not `REASONING_EFFORT`):

| Suffix                                   | Default                | Bounds                                    |
| ---------------------------------------- | ---------------------- | ----------------------------------------- |
| MODEL / REASONING                        | AI_CHAT_MODEL / medium | Model identifier and approved effort enum |
| WORKER_ENABLED                           | true                   | Exact boolean; off in test                |
| INPUT_TOKENS / MAX_OUTPUT_TOKENS         | 32768 / 32768          | 1–1000000                                 |
| MAX_CANDIDATES / MATCH_LIMIT             | 10 / 20                | 1–100                                     |
| CONTENT_LIMIT / EXCERPT_LIMIT            | 2000 / 1000            | 1–1000000                                 |
| CONTEXT_MESSAGES / CONTEXT_TOKENS        | 6 / 2048               | 0–100 / 0–1000000                         |
| POLL_MS / CONCURRENCY                    | 2000 / 1               | 1–1000000 / 1–10                          |
| LEASE_MS / HEARTBEAT_MS                  | 60000 / 15000          | Twice heartbeat < lease                   |
| PROVIDER_TIMEOUT_MS / ATTEMPT_TIMEOUT_MS | 120000 / 300000        | Provider ≤ attempt; 1–1000000             |
| MAX_ATTEMPTS                             | 3                      | 1–100                                     |
| RETRY_FIRST_MS / RETRY_LATER_MS          | 5000 / 30000           | 1–1000000                                 |
| SHUTDOWN_MS / RETRY_COOLDOWN_MS          | 10000 / 60000          | 1–1000000; shutdown must fit total drain  |

Embedding prefix `AEVUM_EMBEDDING_`: `ENABLED=false` (exact boolean), `MODEL=text-embedding-3-large`, `DIMENSIONS=1536`, `VERSION=memory-embedding-v1`. Invalid embedding-space identity retains the approved lexical degradation; it does not make unrelated persistence routes unavailable. No automatic threshold/model tuning occurs.

Search prefix `AEVUM_SEARCH_`:

| Suffix                                                   | Default              | Bounds                             |
| -------------------------------------------------------- | -------------------- | ---------------------------------- |
| WORKER_ENABLED                                           | true                 | Exact boolean; off in test         |
| DOCUMENT_TOKENS                                          | 8000                 | 1–8000                             |
| DOCUMENT_TIMEOUT_MS / QUERY_TIMEOUT_MS                   | 30000 / 5000         | 1–1000000                          |
| POLL_MS / LEASE_MS / HEARTBEAT_MS                        | 2000 / 60000 / 15000 | 1–1000000; twice heartbeat < lease |
| SHUTDOWN_MS                                              | 10000                | 1–1000000; fits total drain        |
| MAX_ATTEMPTS                                             | 3                    | 1–100                              |
| RETRY_FIRST_MS / RETRY_LATER_MS                          | 5000 / 30000         | 1–1000000                          |
| LEXICAL_CANDIDATES / SEMANTIC_CANDIDATES                 | 50 / 50              | 1–200                              |
| TOP_K                                                    | 10                   | 1–50                               |
| LEXICAL_THRESHOLD / HISTORICAL_LEXICAL_THRESHOLD         | 0.05 / 0.10          | Fractions 0–1                      |
| MIN_COSINE_SIMILARITY / HISTORICAL_MIN_COSINE_SIMILARITY | 0.5 / 0.65           | Fractions -1–1                     |
| CURSOR_TTL_MS                                            | 900000               | 1000–86400000                      |
| LEXICAL_WEIGHT / SEMANTIC_WEIGHT                         | 1 / 1                | Fractions 0–10; sum >0             |
| QUERY_CHARACTERS / QUERY_TOKENS                          | 2000 / 2048          | 1–2000 / 1–2048                    |
| SNIPPET_CHARACTERS                                       | 500                  | 1–2000                             |
| SQL_TIMEOUT_MS                                           | 2000                 | 1–1000000                          |
| EF_SEARCH / MAX_SCAN_TUPLES                              | 100 / 20000          | 1–1000 / 1–1000000                 |

Remaining prefixes:

| Setting                                              | Default       | Bounds                                  |
| ---------------------------------------------------- | ------------- | --------------------------------------- |
| AEVUM_RAG_MAX_ITEMS / AEVUM_RAG_EVIDENCE_TOKENS      | 8 / 6000      | 1–50 / 1–32768; validated at startup    |
| AEVUM_TODAY_GOALS_LIMIT / AEVUM_TODAY_PROJECTS_LIMIT | 5 / 5         | 1–20; recent Journal remains fixed at 3 |
| AEVUM_EXPORT_PAGE_SIZE                               | 25            | 1–100                                   |
| AEVUM_EXPORT_POOL_SIZE / AEVUM_EXPORT_CONCURRENCY    | 1 / 1         | 1–10                                    |
| AEVUM_EXPORT_ACQUIRE_MS                              | 5000          | 1–60000                                 |
| AEVUM_EXPORT_STATEMENT_MS / AEVUM_EXPORT_STALL_MS    | 15000 / 30000 | 1–300000                                |
| AEVUM_EXPORT_LIFETIME_MS                             | 300000        | 1–3600000                               |
| AEVUM_PRIVACY_LOCK_MS / AEVUM_PRIVACY_TRANSACTION_MS | 10000 / 60000 | 1–60000 / 1–300000                      |

Prisma pool: 5 connections, 5-second connection timeout. Readiness pool: 1 connection. Export pool: configurable (default 1). Budget database connection capacity for all API instances. Normal transactional retry defaults allow up to three attempts with 10-second acquisition and transaction limits. Privacy operations use one attempt with their configured transaction/lock bounds.

The total shutdown check covers the maximum privacy acquisition+transaction allowance, worker shutdown allowances, Chat persistence allowance, export acquisition+statement allowance and HTTP receipt window, plus 5 seconds for cleanup. External provider calls and streams are cancelled; their ordinary full lifetimes are not silently rewritten. If configuration cannot fit the shutdown window, increase it and the operator grace period, rather than shortening privacy guarantees.

Tooling-only settings: TEST_DATABASE_URL (secret, distinct disposable database), AEVUM_VALIDATION_PG_CONTAINER (default aevum-postgres-1), AEVUM_CHROMIUM_EXECUTABLE (independently installed binary). Local Compose uses POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, optional POSTGRES_PORT (5432), and fixed UTC TZ/PGTZ. Example credentials are development-only. No validation setting is a production bypass.
