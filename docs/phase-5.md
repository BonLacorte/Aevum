# Phase 5 — RAG, evidence and Sources

Authority: DEC-372–455 and the [approved implementation amendment](../specs/decisions/phase-5-implementation-amendment.md). This phase adds Chat personal context and Sources only.

Each new eligible Attempt uses the complete current USER Message as its retrieval query. Phase 4's 2,000-character/2,048-token bounds still apply: larger valid Chat messages continue intact with UNAVAILABLE/NONE and RETRIEVAL_QUERY_TOO_LARGE. Query construction is a later limitation; there is no rewriting, truncation, classifier or multi-query retrieval.

Provider order is conversation-v2 trusted instructions/retrieval state, approved profile, bounded Conversation history, personal-context-v1 evidence, then current USER input. Conversation context gets packing priority. Memory evidence is exact immutable version content; Message evidence is the bounded Phase 4 snippet. JSON delimiter escaping is deterministic and lossless. SHA-256 hashes cover the original logical UTF-8 text, with no normalization.

## Configuration

| Setting                   | Default | Bounds                                    |
| ------------------------- | ------- | ----------------------------------------- |
| AEVUM_RAG_MAX_ITEMS       | 8       | 1–50                                      |
| AEVUM_RAG_EVIDENCE_TOKENS | 6000    | 1–32768, subordinate to Chat input budget |

Evidence packing drops lowest-ranked whole items. Database safeguards enforce E1–E50, 50 items maximum, 64 KiB per text and 1 MiB per Attempt. Evidence rows are immutable except deletion. Diagnostics stay server-side.

Preparation, including at most one pre-dispatch reprepare, has a separate maximum 10-second allowance within the Attempt deadline. Retrieval reserves time for persistence; provider first-text and overall-generation timers begin on first dispatch. Provider retries reuse the frozen manifest and revalidate it. Explicit Retry creates new retrieval/evidence; same-key replay performs neither.

## Persistence and privacy

The single additive migration is `20260926000000_generation_evidence`. It adds typed owner-preserving relationships, enums, nullable Attempt context metadata, indexes and SQL-only safeguards. No old response is backfilled. Executable conversation-v1 remains available.

Finalization validates the original manifest's IDs, labels, ordinals, hashes, count and canonical owner/version/lifecycle/role under the owner lock. Missing evidence is failure, not a smaller successful set. AI_CONTEXT_CHANGED is retryable before completion; complete output rejected by the final fence is generated_but_not_saved. Ambiguous commits retain Phase 2 reconciliation behavior.

Memory/Message/Conversation deletion, unsupported-version pruning and last-source deletion remove snapshots before restrictive source deletion and attempt in-flight cancellation. Completed Assistant prose survives source deletion. Supported historical versions retain exact response evidence. Deleting the Assistant removes its evidence and clears Phase 5 context metadata while preserving Phase 2's completed/no-Regenerate record.

## API and UI

`GET /api/v1/messages/:assistantMessageId/sources` is session-owned through the Assistant's Conversation, returns no-store and uses owner-safe 404, unauthenticated 401, malformed-ID 422 and sanitized persistence-error 503. Valid legacy/zero-evidence responses return an empty list.

History DTOs expose current surviving sourceCount and nullable retrievalStatus/retrievalMode. Evidence bodies load only when Sources is expanded; closing discards the local evidence and reopening fetches anew. No localStorage evidence cache exists. No Sources control is shown for transient/unsaved output.

The nonterminal NDJSON context event contains status/mode and preparedEvidenceCount only. That count describes preparation; persisted/reloaded sourceCount is authoritative. Deliberately disabled embeddings and no eligible Memories are successful lexical-only cases; unexpected semantic coverage failure is DEGRADED; retrieval failure is UNAVAILABLE. Indicators appear outside Assistant prose.

Source links navigate to the exact Memory version or Conversation Message through existing APIs. Automatic locating is capped at 20 pages of 100 records, with a retained cursor and an explicit load-more path. Focus moves to the target. Sources describe supplied context, not claim-level attribution.

## Validation and manual smoke

Run `pnpm test`, `pnpm test:integration`, `pnpm search:evaluate`, `pnpm rag:validate-migrations`, lint, format, typecheck and build. Normal tests use fake providers only.

From apps/api, `node --import tsx test/manual/rag-smoke.ts --browser` starts synthetic fake-provider browser fixtures on port 3001 using TEST_DATABASE_URL. The ignored output/playwright/phase5-auth.json holds its temporary browser state. Creating output/playwright/phase5-browser.stop requests orderly fixture cleanup.

Live validation is complete. The [supplemental authorization](../specs/decisions/phase-5-live-supplemental-authorization.md) added 1 Chat / 3 embedding / 4 combined requests to the original allowance, giving lifetime caps of 5 Chat / 8 embedding / 13 combined and an unchanged 1536-token aggregate embedding-input limit. Failed/cancelled attempts count. Both SDK and generation retries are disabled. Do not run additional provider requests after this completed validation.

The original output/playwright/phase5-smoke-budget.json is preserved exactly, retaining its prior 1 Chat / 3 embedding attempts and 36-token conservative input bound. Its SHA-256 remains F185B7E3D19527759DB58F605F2932EB2F79A4210866AB0901E2EC6D61089F14. Separate phase5-smoke-supplement-authorization.json is write-once and checked before each event; phase5-smoke-supplement-events.jsonl appends and syncs each reservation before dispatch. A process lock prevents concurrent runners. Never reset/delete/replace the original ledger or supplemental records, or reuse the exhausted Phase 4 allowance.

Live smoke uses the configured normal Chat model, reasoning effort and output ceiling; it does not impose 4096 output tokens or promise a 16,384-token aggregate output budget. Actual usage is recorded. Synthetic recall, current-user override, insufficient context and unavailable retrieval are followed by historical-version and privacy checks without further provider calls.

The supplemental harness requires the complete fresh run from scenario 1. Before any real dispatch, it performs default DNS lookup of api.openai.com, certificate-verified TLS, an absent-base-URL-override check and proxy-variable presence reporting in the same Node/tsx/import/dotenv process. Failed preflight means zero provider calls. Transport diagnostics contain only safe error class/code, syscall, hostname, network phase and request ordinal/type, or HTTP status. No request bodies, credentials or provider payloads are logged. No DNS/proxy/resolver/Node networking/base-URL/system changes were made.

On 2026-09-26, credential-free preflight passed and all four live Chat scenarios completed successfully: recall with persisted Sources; current USER preference overriding older Memory; unsupported history acknowledging insufficient context; and truthful unavailable retrieval. Reloaded source counts/status, exact historical MemoryVersion display data, source deletion, retained Assistant prose, zero surviving count and same-key replay without evidence resurrection all passed without extra provider calls. All five Sources UI tests passed as well; desktop/mobile browser verification passed earlier.

The fresh run used **4 Chat + 4 embedding = 8 requests**, all returning HTTP 200. Including unchanged prior attempts, lifetime usage is **5 Chat + 7 embedding = 12 requests**. The Chat cap is exhausted. Lifetime conservative embedding-input accounting is **115 / 1536 tokens**. Actual provider usage returned for the successful run is **1743 Chat input / 56 Chat output / 0 reasoning tokens**, plus **64 embedding input tokens**. Prior failures returned no usage and are not treated as zero. Per-scenario usage and commands are recorded in [CODEX_PROGRESS.md](../CODEX_PROGRESS.md).

Cleanup verification confirmed all twelve personal/derived tables in the isolated test database empty; temporary authentication and lock files are absent. Phase 5 is complete with 153 passing automated tests and the successful live smoke. The earlier ENOTFOUND remains an unconfirmed transient/environmental failure, documented in the historical transport diagnosis. No further Phase 5 work is required; stop before later scope.

No new packages or infrastructure were added. Global Search, Journal/Goal/Project retrieval, Message embeddings, web search, agents, automations, query rewriting and claim-level citations remain excluded.
