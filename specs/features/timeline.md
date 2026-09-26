# Timeline — Set 20

Authority: DEC-573–575.

Timeline V1 is deliberately truthful and limited. The current schema does not contain immutable Goal/Project event history, so Timeline must never present itself as a complete audit log.

## Eligible derived entries

For each surviving Goal/Project, Timeline may derive:

- creation entry from `createdAt`;
- current lifecycle/status entry from `statusChangedAt` and current status.

When `createdAt` and the initial `statusChangedAt` represent the same initial state, implementation may avoid duplicate presentation so long as the resulting entry remains truthful.

## Excluded pseudo-events

Do not infer or fabricate:

- prior status transitions;
- title/description edits;
- Goal reassignment history;
- Memory relation changes;
- targetDate as an event;
- deletion tombstones.

## API/UI

Provide an owner-scoped read-only Timeline API and responsive view. Entries are chronological, identify Goal vs Project, label the known lifecycle state and navigate to the current canonical record.

A richer life-history Timeline requires a later specification for immutable domain events/status history.
