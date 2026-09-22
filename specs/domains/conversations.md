# Conversation & Message Domain Specification

**Status:** Approved for Phase 1 persistence foundation

## Conversation

Every Conversation belongs to exactly one User.

Conceptual fields:

```text
Conversation
- id: UUIDv7
- userId
- title?
- titleSource?: GENERATED | USER
- version
- createdAt
- updatedAt
- lastActivityAt
- archivedAt?
```

A Conversation may begin untitled.

Titles are organizational metadata, not Memories or independent factual evidence.

## Conversation Lifecycle

V1 supports:

- active;
- archived;
- permanently deleted.

Archive retains Messages and may remain eligible for later retrieval. Archived Conversations reject new Messages until explicitly restored with `archived: false`; message attempts never restore them automatically.

New Messages update `lastActivityAt`, but do not increment the metadata `version`. Lists order by `lastActivityAt DESC, id DESC`, with active-only as the default and explicit archived/all filters.

Permanent delete removes Conversation/Messages and must later participate in Memory provenance cleanup.

## Message

Persisted roles:

- `USER`;
- `ASSISTANT`.

System/developer/application prompts are not normal Messages.

Conceptually:

```text
Message
- id: UUIDv7
- conversationId
- role
- content
- createdAt
```

Add fields required for deterministic ordering, idempotency, limited assistant metadata, and integrity.

## Immutability

Sent Messages are immutable in V1.

Historical corrections occur via a new User Message or later Memory correction.

## Message Deletion

USER Message deletion removes a source record and later triggers provenance cleanup.

ASSISTANT Message deletion removes response content/evidence references and does not directly delete user-derived Memories.

## Assistant Message Content

Persist:

- final Markdown response;
- limited provider/model metadata;
- provider request ID when available/appropriate.

Never persist hidden chain-of-thought or private model reasoning.

Do not persist complete raw prompt snapshots in V1.

## Evidence Foundation

Assistant evidence must eventually point to durable domain records, not only SearchDocument.

Later eligible evidence includes Memory, JournalEntry, Message, Goal, and Project.

Historical responses preserve the evidence version/content used at response time plus selection order.

Phase 1 must not invent premature Memory/Search schemas merely to implement evidence.

## Conversation Context

Later chat generation uses:

- recent current-thread context;
- separate long-term retrieved evidence.

Context limits are configurable.

Conversation summarization is not required initially.

## Title Generation

Title generation is asynchronous, non-blocking, and later uses the durable Job system.

Phase 1 does not implement LLM title generation.

## Ordering

Message history uses an authoritative, monotonically allocated per-conversation sequence, ascending. Timestamps remain metadata; concurrent submissions must receive distinct sequence numbers.

UUIDv7 alone is insufficient as the semantic ordering mechanism.

## Failed Assistant Generation

Later provider failure preserves the User Message and creates no fabricated Assistant Message.

Retry must attach the new assistant response to the existing user source rather than duplicate the User Message.

## Message Idempotency

Creating a USER Message requires idempotency protection.
