# Phase 5 supplemental live authorization — 2026-09-26

Explicit user approval supplements, and does not reset, the original Phase 5 allowance.

- Additional authorization: 1 Chat Responses HTTP request, 3 embedding HTTP requests, 4 combined.
- Lifetime caps: 5 Chat, 8 embedding, 13 combined.
- Existing immutable consumption: 1 Chat, 3 embedding, 4 combined; conservative embedding input bound 36 tokens. Preserve `output/playwright/phase5-smoke-budget.json` exactly.
- Available allowance for the fresh four-scenario run: 4 Chat, 5 embedding, 9 combined. Failures/cancellations count. The lifetime embedding-input limit remains 1536 tokens.
- Record the supplemental authorization immutably and reserve each additional dispatch durably in a separate append-only accounting file before dispatch. Never modify or reinterpret the original ledger.
- Before any provider dispatch, use the same Node/import/dotenv environment to check default resolution of the exact API hostname, certificate-verified TLS, absent active OpenAI base-URL override, and proxy-variable presence without values. Any preflight failure means zero provider requests and stop.
- Improve sanitized transport diagnostics: error class/code, syscall, hostname, network phase and request ordinal/type only. Never log credentials, headers, bodies, personal content, provider payloads or full environment values.
- Run the complete four scenarios from scenario 1 using synthetic fixtures and the isolated test database: cross-thread recall/Sources, current-statement override, insufficient personal context, and truthful unavailable-retrieval behavior. Verify reload, historical versions, privacy deletion, surviving source counts and no resurrection without extra provider calls where possible.
- Preserve normal Chat model/reasoning/output ceiling; embeddings remain text-embedding-3-large / 1536 dimensions; SDK and generation automatic retries are disabled.
- Do not change DNS/resolver/proxy/Node networking/base URL/system settings. The original ENOTFOUND remains unconfirmed transient/environmental failure.
- Stop if failures leave insufficient allowance to finish the intended run. No self-authorized additional calls. Update actual results and stop after Phase 5; no later scope.
