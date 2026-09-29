# Journal UI — Phase 7 / Set 21

## Route

Primary route: `/journal`.

## Required user flows

### Journal list

- newest entryDate first, then updatedAt, then id;
- date-range filters;
- tag filters;
- pagination using existing cursor behavior;
- clear empty/loading/error states;
- create-entry action.

### Create

- optional title;
- entryDate, defaulted by server semantics;
- required Markdown body;
- 0–20 tags;
- explicit Save button;
- no server autosave;
- no AI-generated content;
- no persistent local draft storage.

### Detail

- render title/date/body/tags;
- safe Markdown;
- show current processing state;
- show version history;
- edit and permanent delete actions.

### Edit

- preserve an unsaved in-memory draft while the editor is mounted;
- explicit Save;
- X-Resource-Version concurrency handling;
- stale-version error must not silently overwrite server state;
- warn on dirty navigation where practical;
- exact no-op Save must not manufacture a version or Job.

### Version history

- list immutable saved versions with saved timestamp/ordinal;
- permit inspection of historical snapshots;
- no editing/deleting of historical versions;
- no special Revert action in Set 21.

### Delete

- explicit permanent-deletion confirmation;
- explain that the Journal entry and its saved versions are removed;
- do not expose internal provenance/Job mechanics in ordinary confirmation copy.

## Processing state

Journal UI should reuse the existing Memory-processing concepts and error vocabulary where compatible.

A successfully saved Journal entry remains saved even if extraction fails later.

The UI must clearly distinguish:

- saving the Journal entry,
- asynchronous Memory processing.

Retry, if surfaced, applies only to the current valid Journal source under existing bounded retry rules.

## Tags

Tag entry is manual.

No AI suggestions.

The UI should present tags as a set.

Duplicate handling must match the approved server normalization behavior.

## Responsive and accessibility requirements

Validate:

- desktop and mobile layouts;
- keyboard focus;
- dialogs;
- no horizontal overflow;
- sanitized Markdown;
- dirty-navigation warning behavior where supported;
- stable form contents after validation/server errors.

## Explicit exclusions

No:

- templates/prompts;
- mood tracking;
- streaks;
- habits;
- gratitude modes;
- calendar heatmaps;
- attachments/files/photos/voice/PDFs;
- handwriting;
- Journal Search/RAG/Today/Timeline integration in this set.
