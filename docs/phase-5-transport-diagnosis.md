# Phase 5 transport diagnosis — 2026-09-26

Scope: diagnose the earlier live-smoke `ENOTFOUND` only. No OpenAI HTTP requests, provider operations, application startup, database work, credential changes, DNS configuration changes or smoke-ledger writes were performed. The diagnostic import graph explicitly blocks `fetch`.

## Conclusion

The historical failure is **not reproducible in the current equivalent runtime**. No exact root cause or corrective application change is established. An intermittent resolver/execution-environment failure is plausible, but remains an inference. The previous smoke log preserved `TypeError` / `ENOTFOUND`, without the underlying error hostname, syscall or address family; those historical details cannot be recovered from it.

Both SDK clients currently target `api.openai.com`. The smoke wrapper checked the exact `https://api.openai.com` origin before the earlier dispatch attempts. Embeddings explicitly set `https://api.openai.com/v1`; Chat uses the installed SDK default. `OPENAI_BASE_URL` is absent. No application base-URL override or custom DNS lookup/dispatcher was found.

## Environment comparison

| Check                                                                                                                                        | Root-directory control                                              | Smoke-equivalent process                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Node executable                                                                                                                              | `C:\Program Files\nodejs\node.exe`                                  | Same                                                              |
| Node / bundled Undici                                                                                                                        | v24.13.1 / 7.18.2; Windows x64                                      | Same                                                              |
| Working directory                                                                                                                            | `E:\code\Aevum`                                                     | `E:\code\Aevum\apps\api`                                          |
| TypeScript loader                                                                                                                            | None                                                                | `--import tsx`, same as smoke                                     |
| Imports/config                                                                                                                               | Plain diagnostic                                                    | Actual `search-fixture.ts` dependency graph, then `dotenv.config` |
| `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY`                                                                                         | All absent                                                          | All absent before and after dotenv                                |
| Lowercase proxy equivalents                                                                                                                  | All absent                                                          | All absent                                                        |
| Other environment names containing `proxy`                                                                                                   | None                                                                | None                                                              |
| `NODE_OPTIONS`, `NODE_USE_ENV_PROXY`, `NODE_EXTRA_CA_CERTS`, `NODE_TLS_REJECT_UNAUTHORIZED`, `RES_OPTIONS`, `LOCALDOMAIN`, `OPENAI_BASE_URL` | All absent                                                          | All absent                                                        |
| DNS result order / family selection                                                                                                          | `verbatim`; automatic family selection; 250 ms family attempt delay | Same                                                              |
| `dns.getServers()`                                                                                                                           | `127.0.0.1`                                                         | Same                                                              |
| `dns.lookup`, default and IPv4                                                                                                               | Success; two IPv4 addresses                                         | Same                                                              |
| `dns.lookup`, `ADDRCONFIG`                                                                                                                   | Success                                                             | Same                                                              |
| Forced IPv6 `dns.lookup`                                                                                                                     | `ENOENT`                                                            | Same                                                              |
| `dns.resolve4` / `dns.resolve6`                                                                                                              | `ECONNREFUSED`                                                      | Same                                                              |
| Default / IPv4 TLS                                                                                                                           | Certificate-verified success                                        | Same                                                              |
| Forced IPv6 TLS                                                                                                                              | `ENOENT`                                                            | Same                                                              |

The two returned IPv4 addresses were `162.159.140.245` and `172.66.0.243`. Windows `Resolve-DnsName` returned those A records and AAAA records `2a06:98c1:58::f3` and `2606:4700:7::f3`.

Windows DNS configuration differed from Node's direct-resolver list: interface 9 listed `1.1.1.1` and `1.0.0.3`; interface 13 listed `192.168.0.1`; several other interfaces listed IPv6 fallback addresses. This is a genuine direct-DNS versus Windows-resolver discrepancy, but **not a demonstrated cause of the smoke error**: the installed default Undici connector uses `tls.connect` and the Windows-backed `dns.lookup` path, not `dns.resolve4`/`resolve6`.

The default Undici agent had no custom connector, lookup or forced address family. Three TLS-only connections reproducing its installed connector options all succeeded. Each observed lookup was exactly `api.openai.com`, `all: true`, `hints: 0`; TLS negotiated `http/1.1`, verified the certificate and connected over IPv4. No HTTP bytes were sent.

The API `.env` contains no inspected networking/proxy/base-URL keys and changed none of them. Its ordinary application-variable values were never printed. The smoke's explicit runtime mutation changes `DATABASE_URL` to its isolated test database and restores it afterward; it does not affect networking. Configuration objects contain local overrides without mutating networking environment variables. No `process.chdir` exists in the harness. The imported configuration module loads dotenv before the harness's own `config` call; this ordering was reproduced.

## Diagnostic commands and results

Commands below refer to ignored diagnostic artifacts under `output/playwright/`. They never execute `rag-smoke.ts`.

From `E:\code\Aevum`:

```powershell
node output/playwright/phase5-network-diagnostic.mjs baseline
Get-DnsClientServerAddress -AddressFamily IPv4,IPv6
Resolve-DnsName api.openai.com -Type A
Resolve-DnsName api.openai.com -Type AAAA
Get-FileHash -Algorithm SHA256 output/playwright/phase5-smoke-budget.json
```

From `E:\code\Aevum\apps\api`:

```powershell
node --import tsx ../../output/playwright/phase5-network-diagnostic.mjs smoke-imports
node --import tsx ../../output/playwright/phase5-network-connector.mjs
```

Both Node diagnostics used the same escalated execution mode as the earlier smoke and successful connection checks. Safe JSON reports are `phase5-network-baseline.json`, `phase5-network-smoke.json` and `phase5-network-connector.json`. They contain runtime details, environment-variable names/presence, DNS results and TLS outcomes, never credentials, headers or provider payloads. Installed repository/SDK/Node transport source was also inspected for environment mutations, base-URL resolution and connector behavior.

The smoke ledger SHA-256 before and after was identical:

```text
F185B7E3D19527759DB58F605F2932EB2F79A4210866AB0901E2EC6D61089F14
```

## Safe fix and stopping point

No exact fix is justified while the relevant DNS/TLS path succeeds and the original failure is unreproduced. Do not change application behavior, force IPv4, hard-code an API IP, replace the base URL, bypass TLS verification, or overwrite system DNS on this evidence. The direct-DNS discrepancy alone does not justify such a change.

If the failure recurs, the safe next diagnostic is to repeat these credential-free checks in the same execution context and capture only the failing lookup's hostname, syscall, address family and sanitized error code. An environment-side resolver repair should follow a reproduced failure and identification of the responsible adapter/resolver. Live validation remains incomplete; the user's prohibition on further OpenAI requests remains in effect. No smoke rerun is authorized by this diagnosis.
