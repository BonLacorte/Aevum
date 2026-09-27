# Phase 7 / Set 21 — Journal Domain & Capture Architecture

## Objective

Ship a canonical, user-authored Journal with explicit Save semantics, immutable saved versions, Journal-local tags, and privacy-correct integration into the existing Memory extraction/provenance system.

## Included

- JournalEntry and immutable JournalEntryVersion persistence;
- exact current-version semantics;
- date/title/body/tags validation;
- explicit Save;
- signed pagination and date/tag filtering;
- create idempotency;
- resource-version concurrency;
- responsive `/journal` UI;
- version-history inspection;
- permanent deletion;
- Journal as a user-authored Memory source;
- version-specific Memory provenance;
- stale-support cleanup on material edit;
- stale Job/provider fencing;
- processing status/retry behavior;
- additive migration(s) only as justified by existing repository convention;
- complete regression and migration validation.

## Excluded

- direct Journal SearchDocument indexing;
- unified Search Journal result cards;
- Journal as Chat RAG/GenerationEvidence source;
- Journal Sources navigation;
- Today/Timeline Journal integration;
- autosave;
- persistent local drafts;
- standalone/global Tag domain;
- AI Journal writing/editing;
- Journal prompts/templates;
- mood/streak/habit features;
- attachments/media;
- reminders;
- Tasks;
- agents;
- automations;
- StoryOfMe;
- Set 22/later work.

## Required validation gate

Implementation is not complete until all applicable checks pass:

- Prisma validation/generation;
- additive migration deployment/status/drift;
- fresh install validation;
- populated Set 20 upgrade validation;
- owner isolation;
- strict DTOs;
- Idempotency-Key create replay/conflict/concurrency behavior;
- X-Resource-Version edit/delete conflicts;
- no-op save;
- immutable history;
- material edit cleanup before new async extraction;
- tags-only edit without extraction;
- Journal version provenance;
- last-source Memory deletion;
- rapid edit coalescing/staleness;
- provider-result stale fence;
- permanent deletion privacy;
- existing Message extraction regressions;
- Phase 1–6 regressions;
- deterministic fake-provider tests only;
- responsive browser validation;
- lint/format/typecheck/build;
- git diff --check.

No live OpenAI/provider call is authorized by this set.

## Stop boundary

After Set 21 completion, stop. Do not begin direct Journal retrieval integration or any later feature without a new SDD gate.
