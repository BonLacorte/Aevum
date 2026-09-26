# Phase 6 / Set 19 implementation amendment

Status: Explicitly approved by the user, 2026-09-26. Applies to DEC-456–515 and supersedes conflicting earlier Goal/Project wording. The implementation plan is approved with these required clarifications.

## Mandatory hierarchy

Every Project always belongs to exactly one same-owner Goal. Project.goalId is required and non-nullable, including during reassignment. Goal deletion fails with GOAL_HAS_PROJECTS while any Project references it, regardless of status. Never cascade-delete or detach Projects. Reassignment directly and atomically changes the parent without changing either Goal.

## Archived restoration

An ARCHIVED Project accepts only a status-only PATCH restoring it explicitly to ACTIVE, PAUSED or COMPLETED. Reject simultaneous title, description, Goal reassignment or other edits. Manual Memory linking/unlinking is rejected while archived. Permanent deletion remains allowed. Restore increments Project version exactly once and updates updatedAt and statusChangedAt. Do not persist a hidden previous status.

## Independent Memory relation sets

PUT ensures membership; DELETE ensures absence. Both require authenticated ownership and CSRF, but neither X-Resource-Version nor Idempotency-Key. Neither changes Goal/Project versions or Memory version, reconciliation revision, content or authority. Operations are naturally idempotent. Archived Projects reject manual relation operations, while privacy/deletion cleanup remains permitted in every lifecycle state.

## Project creation receipts

An active projects:create receipt references both the created Project and its original parent Goal. Reassignment does not change the original Goal reference, fingerprint or creation response. While both original resources survive, same-key/same-payload replay returns the original creation response. Deletion of either referenced resource retires and scrubs the receipt under existing retention rules. Deleting an original Goal after reassignment must not delete, detach, modify or version-bump the surviving Project.

## Implementation and validation boundary

Implement only canonical Goals/Projects, mandatory hierarchy, explicit lifecycle, Goal target date, typed manual Memory relationships, REST/OpenAPI, creation idempotency, resource versions and responsive UI. Use the approved additive schema, transaction, pagination, test and migration plan. Preserve existing data/migrations; no database resets. Run fresh and populated Phase 5 upgrade validation and the complete Phase 1–5 regression suite. Maintain CODEX_PROGRESS.md and stop after the Set 19 completion report.

No new dependencies or infrastructure are required. No SearchDocument indexing, Chat RAG participation, Today, Timeline, unified Search, Tasks, milestones, subgoals, AI mutation, reminders, agents, automations, Set 20 or later work. No real provider/OpenAI calls are authorized or required.
