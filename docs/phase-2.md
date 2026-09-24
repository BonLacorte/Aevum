# Phase 2 operations and contracts

The [approved amendment](../specs/decisions/phase-2-implementation-amendment.md) refines the original Phase 2 specifications. This phase adds basic AI conversation only. Existing Google login/session, owner isolation and CSRF rules still apply.

## Configuration

Keep `OPENAI_API_KEY` server-side in `apps/api/.env`. Restart the API after changes; leave it blank to disable generation. The API starts and login, profile, conversation/message persistence and history remain available without it. Generation returns `503 AI_PROVIDER_UNAVAILABLE` before streaming. Provider credentials are never sent to the web app.

| Variable                      | Default         | Meaning                                                   |
| ----------------------------- | --------------- | --------------------------------------------------------- |
| `AI_CHAT_MODEL`               | `gpt-5.6-terra` | Server-selected Responses model                           |
| `AI_REASONING_EFFORT`         | `medium`        | Server-selected reasoning effort                          |
| `AI_INPUT_TOKEN_BUDGET`       | `32768`         | Conservative input/context budget                         |
| `AI_MAX_OUTPUT_TOKENS`        | `32768`         | Provider ceiling including reasoning, not a length target |
| `AI_FIRST_TEXT_TIMEOUT_MS`    | `30000`         | First visible text, including retries                     |
| `AI_OVERALL_TIMEOUT_MS`       | `120000`        | Overall provider deadline                                 |
| `AI_PRE_OUTPUT_RETRIES`       | `2`             | At most three provider calls per admitted Attempt         |
| `AI_RETRY_BACKOFF_MS`         | `500`           | Exponential base with up to 20% jitter                    |
| `AI_PERSISTENCE_TIMEOUT_MS`   | `10000`         | Bounded final save/reconciliation budget                  |
| `AI_PERSISTENCE_ATTEMPTS`     | `3`             | Maximum final transaction attempts                        |
| `AI_ATTEMPT_DEADLINE_MS`      | `130000`        | Persisted recovery deadline from admission                |
| `AI_USER_CONCURRENCY`         | `1`             | Active generation limit per owner                         |
| `AI_USER_ATTEMPTS_PER_MINUTE` | `10`            | Rolling admission limit                                   |
| `AI_USER_ATTEMPTS_PER_HOUR`   | `60`            | Rolling admission limit                                   |
| `AI_RECONCILE_INTERVAL_MS`    | `2000`          | Active-state checks                                       |

First-text timeout must not exceed overall timeout. Persisted deadline must cover overall generation plus persistence. Per-conversation concurrency is always one. Failed/cancelled Attempts count toward limits; internal provider retries do not create extra Attempts. Deleting a conversation removes its rate history, as explicitly approved; this is not a billing-grade quota system.

## API

1. `POST /api/v1/conversations/:id/messages` persists the USER Message with the existing idempotency contract.
2. `POST /api/v1/conversations/:id/generations` accepts only `{ "userMessageId": "UUID" }`. Requires session, allowed Origin, CSRF and `Idempotency-Key`; no resource-version header. Ownership is checked before generation state is disclosed. Only the latest unanswered USER Message is eligible. Archived conversations require explicit restoration.
3. `GET /api/v1/conversations/:id/generation-state` returns active/latest relevant terminal Attempt summaries, eligible USER ID, eligibility reason and reconciliation interval. No prompt, text or provider payload is exposed.

Before stream headers, errors are Problem Details (401/403/404/409/422/429/503 as applicable). Unknown fields, missing/invalid idempotency keys and invalid IDs are rejected. Same-key replay never calls the provider: active replay returns 409, terminal replay identifies the existing result. Explicit Retry uses a new key/Attempt for the same USER Message. A completed source remains answered after its Assistant is deleted; no Regenerate.

The response is `application/x-ndjson`, one JSON object per line, with `requestId` and `generationAttemptId` on every event:

| Event                     | Additional fields / meaning                                                          |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `started`                 | `userMessageId`                                                                      |
| `text_delta`              | `text`, transient only                                                               |
| `completed`               | `assistantMessageId`, confirmed durable commit (nullable on replay after deletion)   |
| `failed`                  | Sanitized `code`, `retryable`; no durable partial Assistant                          |
| `cancelled`               | USER retained; no durable partial Assistant                                          |
| `generated_but_not_saved` | `ASSISTANT_PERSIST_FAILED`, confirmed non-commit                                     |
| `save_status_unconfirmed` | `ASSISTANT_SAVE_STATUS_UNCONFIRMED`, commit outcome unknown; reconcile state/history |

Disconnect/Cancel aborts upstream work where possible. A commit that already won remains authoritative. There is no cancel endpoint or stream resumption. Expired active Attempts become FAILED opportunistically at startup or relevant requests; no queue/worker exists.

## Provider, context and privacy

`AIProvider` takes Aevum instructions/messages/configuration and an AbortSignal, and emits normalized text/result events. Only `OpenAIProvider` knows the SDK. Responses requests use `store:false`, streaming, no tools, no provider conversation/previous-response state, and SDK automatic retries disabled. Only transient failures before visible output may retry. Refusal, incomplete output, invalid input/model/auth and post-output failure never silently restart.

`conversation-v1` is repository-owned. It receives only display name, timezone, locale and bounded persisted current-thread history plus the triggering USER once. Instructions/current input are mandatory; excessive mandatory input returns `422 AI_CONTEXT_TOO_LARGE` while preserving the USER. The local tokenizer uses supported model mappings with margin; unknown models use a conservative UTF-8 byte estimate, which may retain less history. Provider-reported usage is stored separately as factual usage, never estimated dollar cost. Profile/history are untrusted context, not application authority.

Logs contain safe IDs, model/provider, latency, usage and normalized error categories. They omit prompts, content, credentials, raw SDK exceptions, reasoning and raw provider payloads. Browser Markdown is sanitized; raw HTML and remote image loading are disabled, and link protocols are restricted.

## Persistence

Migration `20260923000000_generation_attempts` is additive and transactional. It adds GenerationAttempt, composite ownership relations, a nullable unique Assistant association, persisted deadlines, usage/lifecycle checks, and partial unique indexes for one active Attempt per conversation and one completed Attempt per surviving USER source. Existing messages are not backfilled into Attempts.

Per-user PostgreSQL locks serialize admission and final persistence across instances. Provider calls never hold a transaction. Assistant creation, sequence allocation, activity update and Attempt completion commit together. Metadata version/updatedAt remain unchanged by activity. The same Attempt is rechecked before each save retry to handle lost commit acknowledgements.

Archive or any Message deletion cancels active generation first. USER deletion clears source links but preserves separately saved Assistants/minimal Attempt metadata; Assistant deletion clears the result link but retains COMPLETED. Conversation deletion removes Attempts/messages and scrubs/retire receipts. Late output cannot recreate deleted data.

## Validation and explicit smoke tools

Normal `pnpm test` / `pnpm test:integration` use deterministic fake providers or local OpenAI-shaped transport fixtures; they never spend API credits. Integration tests require the dedicated `TEST_DATABASE_URL` ending in `_test`. Run root validation commands sequentially because each may regenerate Prisma output.

For an explicitly authorized real-provider smoke test, from the repository root:

```text
pnpm db:up
pnpm db:test:setup
pnpm --filter @aevum/api exec tsc -p tsconfig.test.json
pnpm --filter @aevum/api exec node .test-dist/test/manual/chat-smoke.js --live
```

The last command makes paid OpenAI calls with non-sensitive test content: successful streaming/usage/history, cancellation after visible output, and explicit Retry of the same USER. It also restarts a test API without the key and checks 503 plus working non-AI routes. It creates only dedicated test fixtures and removes them on completion. It does not edit the saved key or run in CI.

For repeatable browser verification, stop a development API on port 3001, then run the same manual harness with `--browser` and `pnpm dev:web` in separate terminals. This starts a test-only fake provider on port 3001, creates a one-hour test session and writes Playwright storage state to ignored `output/playwright/phase2-auth.json`. Load that state into an isolated Playwright session, open localhost:3000, and check create/send/history, rename/archive/restore/delete and 390px/desktop layouts. Press Enter in the harness terminal to clean up fixtures/state and stop gracefully. No fixture authentication endpoint or fake-provider switch is shipped in the production app.

The complete validation suite also includes frozen install, lint, format, typecheck, production builds, Prisma validate/generate/deploy/status/drift, fresh database migration, raw custom-index/check verification, OpenAPI and `git diff --check`. Actual outcomes are recorded in `CODEX_PROGRESS.md`.

Run `pnpm --filter @aevum/api exec node scripts/check-phase2-database.mjs` to verify the migration history, extension, partial indexes, CHECK constraints and ownership foreign keys on the configured development/test databases. It also creates a uniquely named temporary test database, deploys all migrations there, verifies it, and removes only that temporary database. Existing databases and volumes are preserved.
