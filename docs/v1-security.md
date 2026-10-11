# V1 security boundary

Nest owns authentication, authorization, CSRF, persistence and provider orchestration. Next remains a presentation client. Every personal operation is session-owner scoped. Retrieved text is untrusted evidence, not instruction. No production test-login endpoint exists.

Production requires HTTPS at the operator edge. Express does not trust arbitrary proxies. Cookies derive Secure/__Host semantics from the validated public API origin, retain HttpOnly, SameSite=Lax, Path=/ and no Domain. Callback destinations are fixed configuration, not forwarded Host headers. CORS and mutation Origin checks use exact allowlists. Set 23's single-field form-CSRF alternative exists only for export.

The edge owns HSTS (recommended max-age=31536000). Ordinary HTTP localhost must not emit HSTS. Do not add includeSubDomains/preload without reviewing every covered host.

## Headers and content

Production Next HTML uses a fresh random nonce for script/style CSP; request-time rendering is required. No production unsafe-eval, wildcard script/connect origin, or broad CSP exception is allowed. CSP restricts connections/forms to self and the configured HTTPS API, denies objects/framing/base changes/workers, and upgrades insecure requests. Application HTML and personal API responses are no-store; versioned static assets retain immutable caching. API additionally uses no-sniff, DENY frame protection, no-referrer and denied camera/microphone/geolocation/payment/USB permissions. Raw API documents have default-src none.

Markdown omits raw HTML, sanitizes output, restricts links and replaces embedded images with text. Sources/snippets remain data. Export preserves canonical content as an NDJSON attachment, not executable HTML. No file upload or source-map ingestion feature exists.

## Transport bounds

Node maxHeaderSize is a **64 KiB total parsed request-line/header envelope**, not a per-header limit. Application middleware separately limits the URL to 32 KiB, aggregate raw header fields to 16 KiB, count to 100, and Cookie bytes to 8 KiB. Node maxHeadersCount permits one extra field so middleware can reject count overflow instead of silently accepting a truncated set. Duplicate/raw fields count toward limits. Edge limits must accommodate the full maximum percent-encoded Search query.

Headers have a 10-second receipt timeout and request bodies 30 seconds, checked on a one-second server interval; scheduling may add that interval. Advertised idle keepalive is 5 seconds (Node also adds its one-second socket safety buffer). These are receipt/connection controls, not artificial Chat generation duration limits. JSON is 1 MiB; export form parsing is 2 KiB and 10 parameters. Compressed body encodings are rejected before decompression; unsupported mutation media types are rejected. Chat uses abortable backpressure and a configurable 30-second write stall; export retains its separate acquisition/statement/stall/lifetime limits.

## Logs and secrets

OperationalLogger emits allowlisted structured metadata only: timestamps, levels, request IDs, bounded codes/events/methods/status/duration and provider/model classes. Raw framework free text and errors are redacted. Do not log bodies, raw URLs, queries, cookies, email, entity IDs, SQL parameters, evidence, exports or environment dumps. Request IDs are generated independently of user IDs. Client Problem Details suppress provider/SQL/filesystem details; streaming failures never append incompatible JSON after headers.

Run `node scripts/check-secrets.mjs` after a production build. It scans locally, reports locations/categories only, and uploads nothing. Review synthetic fixtures explicitly. The pattern scan is not a comprehensive credential-discovery guarantee. See v1-dependency-audit.md for actual advisory applicability; audit counts alone are not a clean-bill-of-health claim.

Never expose next dev outside a trusted development boundary. The committed Next version has a documented low-severity development MCP-origin advisory; avoid browsing untrusted sites alongside that dev server. Production uses next start. Any targeted dependency update requires separate approval.
