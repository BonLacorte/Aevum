# Goals & Projects Lifecycle and Integrity

## Ownership boundary

All reads and writes are scoped from the authenticated user. Client identifiers may identify a resource but never establish ownership.

A Project and its Goal must have the same owner. The database should enforce this with owner-preserving foreign-key structure consistent with prior Aevum phases, not merely application checks.

## Transactional invariants

The following operations must be atomic:

1. Goal creation plus idempotency receipt/state required by the existing creation convention.
2. Project creation plus verification/reference to a same-owner Goal.
3. Project reassignment from one same-owner Goal to another.
4. Goal deletion precondition check plus deletion and relation cleanup.
5. Project deletion plus relation cleanup.
6. Memory link/unlink set operations.

Provider/network work is not part of Set 19 and must not be introduced into these transactions.

## Optimistic concurrency

Goal and Project use resource versioning consistent with the existing Aevum `X-Resource-Version` pattern.

Mutations that change canonical Goal/Project state require a current version. A successful canonical mutation increments version exactly once. Stale writes fail with the repository's established conflict semantics.

Creation is idempotent through the repository's existing Idempotency-Key behavior.

An active projects:create receipt retains both the created Project and its original Goal, original fingerprint and creation response across reassignment. Deletion of either referenced resource retires and scrubs the receipt until its existing expiry. Deleting the original Goal after reassignment does not mutate the surviving Project. Memory relation PUT/DELETE are independent idempotent sets and require neither mutation header nor resource-version changes. See the [approved implementation amendment](../decisions/phase-6-set-19-implementation-amendment.md).

## Goal deletion

Goal deletion must be refused if any Project still references it.

Conceptually:

```text
BEGIN
  lock/validate owned Goal + resource version
  if any owned Project references Goal:
      fail GOAL_HAS_PROJECTS
  remove MemoryGoalRelation rows
  remove Goal
  retire/scrub idempotency metadata as required by existing conventions
COMMIT
```

No Project is deleted, detached, or reassigned implicitly.

## Project reassignment

Conceptually:

```text
BEGIN
  lock/validate owned Project + version
  validate destination Goal belongs to same user
  update Project.goalId atomically
  increment Project.version
  update Project.updatedAt
COMMIT
```

`goalId = null` is never a valid state.

## Archived Project integrity

An ARCHIVED Project is readable and can be permanently deleted. Its only allowed PATCH is status-only restoration to ACTIVE, PAUSED or COMPLETED, incrementing version once and updating updatedAt/statusChangedAt. Simultaneous edits and manual relation link/unlink are rejected. Privacy cleanup remains allowed. The implementation must not create hidden draft/unarchive states or persist previous status.

## Relation integrity

MemoryGoalRelation and MemoryProjectRelation must have database-enforced same-owner integrity and uniqueness. Link creation is idempotent; unlinking an absent relation is idempotent.

Lifecycle state does not remove relations automatically.

## Derived values

Counts such as number of Projects under a Goal or number of linked Memories are derived response data. They are not canonical mutable counters in Set 19.
