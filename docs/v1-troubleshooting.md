# V1 troubleshooting

Use generated request IDs, stable error codes and metadata logs. Never paste credentials, full request bodies, exports or database connection strings into diagnostics.

| Symptom                          | Safe checks / recovery                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API startup exits                | Check mandatory production variable names, HTTPS origins, exact booleans and shutdown-bound compatibility. Do not dump values.                                                                   |
| Live but not ready               | Verify PostgreSQL reachability, role access, pgvector and migration status. Restore connectivity or deploy pending migrations explicitly. Health never repairs the database.                     |
| Sign-in/cookie failure           | Compare configured public API/web origins and exact Google callback registration. Verify HTTPS edge and host-only Secure cookie behavior. No wildcard or proxy-trust workaround.                 |
| CSRF rejected                    | Refresh Session/CSRF token and verify exact Origin. Export's form exception does not apply to other mutations.                                                                                   |
| Chat/Memory unavailable          | Missing OpenAI key is supported at startup. The UI must report unavailable/retry state; do not use liveness to assert provider availability.                                                     |
| Search lexical-only              | Check approved embedding enablement/model/dimension/version identity and indexing coverage. Never mix embedding spaces or infer success from empty results after a database error.               |
| Job backlog                      | Inspect state/error-code/lease metadata without source content. Check enabled workers, ready database and retry limits. Use existing explicit operator commands only; startup does not backfill. |
| Export stops                     | A file lacking completion is incomplete. Check configured capacity, acquisition, statement, stall/lifetime bounds and live Session. Retry explicitly.                                            |
| Privacy request disconnects      | Outcome may be committed. Recover Session/account state; do not claim rollback or invent a replay receipt.                                                                                       |
| Shutdown deadline exceeded       | Review configured transaction/worker bounds and supervisor grace. Do not shorten a privacy transaction to hide the failure.                                                                      |
| Restore fails                    | Keep the fresh target isolated. Verify tool/extension versions and archive integrity. Never rerun against a live database or reset Docker volumes.                                               |
| CSP violation                    | Reproduce with production build and per-response nonce. Do not add unsafe-eval/wildcards. Record the exact Next constraint and seek approval if policy must weaken.                              |
| Audit infrastructure unavailable | Record incomplete validation. Do not call the dependency tree clean.                                                                                                                             |

Current non-product operational limits: Chromium is the formal browser gate, no HA/SLA certification, no automated backup service, no user-facing import, no hosted telemetry, and no automatic post-restore privacy reconciliation. Relevant unresolved DEC-814 issues block readiness rather than being relabeled as limitations.
