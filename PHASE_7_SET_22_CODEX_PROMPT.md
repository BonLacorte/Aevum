# Codex Planning Prompt — Aevum Phase 7 / Set 22 Journal Retrieval Integration

This is a planning-only gate. Do not implement Set 22 yet. Do not edit repository files, create migrations, install dependencies, call a real provider, or start Set 23/later work.

## Read first

Read AEVUM_SDD.md, AGENTS.md, CODEX_PROGRESS.md, the Set 22 decision/architecture/feature/domain/phase specs, then inspect Set 21 Journal implementation, Set 20 Search/RAG/Today/Timeline, Phase 4 retrieval foundation, Phase 5 GenerationEvidence/Sources, relevant tests, and migrations. Verify Set 21 spec and implementation commits and working-tree state.

## Required planning output

1. Verify baseline: HEAD, clean tree, migration count, test counts, current SearchDocument/Job/GenerationEvidence source shapes, Today/Timeline contracts, prompt versions, operator search tooling, stale docs.

2. Propose exact Prisma/SQL changes for Journal SearchDocument, any search Job typing, GenerationEvidence, partial evidence offsets/flags, indexes, same-owner composite FKs, source-shape checks, uniqueness, deletion constraints, HNSW eligibility, and Timeline query support. Prefer one additive migration if correct; explain any need for more. No historical migration rewrites or migration-time backfill/provider calls.

3. Specify exact Journal search projection, content hash/revision, source version/materialRevision, tags-only behavior, material edit behavior, entryDate-only vector reuse, and deterministic oversize embedding handling that prevents repeated futile attempts.

4. Plan search scheduling/races: initial save, material edit, tags-only save, rapid edits, stale reindex claims, stale embedding responses, delete vs reindex/embedding, vector reuse. Provider calls remain outside transactions.

5. Extend unified Search contracts: Journal source type, result DTO, canonical hydration, snippet generation, current tags, stale-hit discard, hybrid/lexical-only behavior, existing cursor/candidate semantics, no new global Journal date/tag filters.

6. Define PERSONAL_CONTEXT Journal eligibility, current-material fencing, authority metadata, temporal framing, expected lexical-only handling, unexpected degradation, no historical Journal-version candidates, no provenance expansion/boost/suppression. Explain how authority and temporal applicability are represented without hard-sorting unrelated evidence by authority tier.

7. Specify deterministic evidence packing. For full body: logical payload, token counting, 3000-token and 48 KiB caps, interaction with 6000 total budget and 64 KiB DB hard bound. For partial excerpts: exact lexical tokenization/matching, case/Unicode matching normalization, mapping normalized matches back to exact original body code-point offsets, deterministic window growth/shrink, Markdown/punctuation behavior, multiple matches, byte/token enforcement, and no-anchor exclusion. Escalate if “first validated lexical overlap” is materially ambiguous.

8. Define Journal GenerationEvidence schema/persistence: exact entry/version/materialRevision, full/partial, offsets, evidence hash/text, manifest/final checks, duplicate-source uniqueness, sourceCount, deletion cleanup. Analyze tags-only and material-edit races before/after dispatch/finalization, delete races, same-key replay, explicit Retry. Preserve one unsent reprepare and frozen provider retries.

9. Plan conversation-v4 and personal-context-v3; retain older executable versions. Journal framing must say dated user writing, not automatically current truth, and must preserve current USER authority and untrusted-evidence delimiters.

10. Plan Sources UI for full/partial Journal evidence, exact snapshot, partial disclosure, changed indicator by materialRevision only, current/exact-version navigation, deletion privacy, accessibility/mobile.

11. Plan Today Recent Journal: max 3, ordering, safe preview, Write in Journal action, no AI interpretation. Prefer existing Today surface architecture unless there is a material reason not to.

12. Plan Timeline: one date-only event per JournalEntry, event identity/navigation, current entryDate/content identity, tags-only/material/date-change/deletion behavior, pagination, mixed timestamp/date ordering, precision DTO. If current cursor assumes timestamps only, identify exact implications instead of coercing DATE to midnight.

13. Give ordered deletion/privacy orchestration covering direct evidence, search index/vector, search Jobs, Journal extraction Jobs, Journal Memory provenance, unsupported Memories/derived artifacts, Journal versions/entry, receipts, and active generation/reindex/embedding/extraction races.

14. Extend search:backfill/search:rebuild for Journal with dry-run default, owner/all-users scopes, batches/cursors, disabled embeddings, deterministic oversize, repeatability/idempotency, vector reuse, and no direct provider call from maintenance commands.

15. Specify tests/evaluation for Journal SearchDocument identity, tags-only stability, material reindex, entryDate vector reuse, oversize lexical-only, no repeated oversize embedding attempts, Search result/filtering, owner isolation, stale hydration, PERSONAL_CONTEXT current-only behavior, authority/temporal framing, independent direct Journal and derived Memory qualification, exact full/partial evidence, offset correctness, semantic-only oversized exclusion, injection containment, evidence fencing, Sources, deletion, Today, Timeline precision/order, migration fresh/upgrade/repeat/drift, prior regressions, zero leaks, desktop/mobile. Fake providers only.

16. List expected files and dependencies. Default expectation: no new dependency. Any dependency requires approval.

17. Call out material ambiguities, especially: Journal SearchDocument typed-FK shape; durable representation of deterministic embedding oversize; exact lexical-anchor algorithm and normalized-match-to-original-offset mapping; GenerationEvidence partial/start/end storage; Timeline mixed DATE/timestamp cursor; Today DTO shape; sourceCount/current-surviving evidence semantics. Do not implement around unresolved material ambiguity.

18. Give ordered implementation and validation sequence. End by stating implementation has not started, no real provider calls are authorized, and no Set 23/later work is authorized. Stop after the planning report.
