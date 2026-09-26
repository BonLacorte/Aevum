# Goals & Projects UI — Phase 6 / Set 19

## Goal experience

Provide responsive user flows for:

- Goal list with default ACTIVE view;
- create Goal;
- Goal detail;
- edit title/description/target date;
- explicit status change/reactivation;
- permanent delete with current resource version;
- display Projects belonging to the Goal;
- create a Project from a Goal with that Goal preselected/required;
- manually link/unlink existing Memories.

Goal deletion must not offer silent cascade deletion. If Projects remain, surface the conflict and guide the user to reassign or delete the Projects first.

## Project experience

Provide responsive user flows for:

- Project list with default ACTIVE + PAUSED view;
- Goal filter;
- create Project with required Goal selection;
- Project detail;
- edit title/description when not ARCHIVED;
- explicit status changes;
- atomic reassignment to another same-owner Goal when not otherwise read-only;
- archive/restore;
- permanent delete;
- manually link/unlink existing Memories.

The UI must visually communicate the parent Goal. Project creation must never allow a blank Goal.

## Example hierarchy

```text
Goal: Build Aevum V1

Projects
- Authentication foundation
- Memory system
- Retrieval and RAG
- Goals and Projects
```

A Goal with no Projects is valid and should not be treated as incomplete data.

## Memory linking

Memory linking is manual. The UI should let the user choose existing owned Memories and remove links without editing Memory content.

Do not imply causal/support semantics; label the relationship neutrally as related Memories.

## Safe rendering

Descriptions use the existing safe Markdown rendering pipeline. Titles are plain text.

## Error behavior

Use existing Aevum error/retry conventions. Required cases include:

- malformed input;
- stale resource version;
- foreign/not-found owner-safe resource lookup;
- duplicate/idempotent create replay;
- Goal deletion blocked by existing Projects;
- archived Project edit rejection;
- invalid/foreign destination Goal during Project reassignment.

## Explicit exclusions

The UI does not add Tasks, progress bars, AI planning/recommendations, reminders, timeline widgets, Today widgets, global Search, or Chat/RAG controls for Goals/Projects in Set 19.
