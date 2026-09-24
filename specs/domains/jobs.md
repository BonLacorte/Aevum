# Durable Job Domain Specification

**Status:** Approved for Phase 3

Phase 3 uses PostgreSQL-backed asynchronous Jobs. No Redis/BullMQ.

## Enabled Type

```text
EXTRACT_MEMORIES
```

Do not prematurely implement later job types.

## State

```text
PENDING
PROCESSING
COMPLETED
FAILED
```

## Conceptual Fields

```text
Job
- id: UUIDv7
- userId
- type
- status
- sourceMessageId?
- promptVersion?
- model?
- candidateCount?
- outcomeSummary?
- affectedMemoryId?
- affectedMemoryVersionId?
- attemptCount
- maxAttempts
- availableAt
- lockedAt?
- lockExpiresAt?
- lastErrorCode?
- startedAt?
- completedAt?
- createdAt
- updatedAt
```

Do not persist raw prompts, hidden reasoning, or arbitrary provider payloads.

Logical uniqueness: at most one active/successful extraction for user + source Message + extraction prompt/version.

Claim with safe transactional PostgreSQL locking such as `FOR UPDATE SKIP LOCKED`. PROCESSING Jobs use leases and can be reclaimed after lease expiry.

The worker runs inside NestJS in V1. Poll cadence is configurable.

Default maximum: 3 total attempts, configurable. Use bounded backoff. Retry transient provider/DB/schema-output failures where appropriate; do not endlessly retry deterministic invalid source/business states.

After exhaustion, mark FAILED. Chat remains intact and no fake Memory is created.

User-facing processing state is only PENDING/PROCESSING/COMPLETED/FAILED. Failed processing may be explicitly requeued within the same logical lineage.
