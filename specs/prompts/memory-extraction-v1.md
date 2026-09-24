# Memory Extraction Prompt Contract — `memory-extraction-v1`

**Status:** Approved behavioral contract for Phase 3

The target User Message is the only durable source. Bounded prior Conversation context may be supplied only for interpretation.

Never create a durable Memory based solely on Assistant-authored content.

Produce zero or more atomic candidates only when supported by the target User Message. Zero candidates is normal.

Allowed types:

```text
FACT
PREFERENCE
LEARNING
DECISION
EXPERIENCE
INTENTION
```

Confidence means faithfulness to user-authored source, not objective truth.

AI importance uses 1–5.

Only populate temporal fields when supported by explicit source language or deterministic resolution using source timestamp + user timezone. Preserve the original temporal expression when resolved.

Return a short exact source excerpt when feasible. Offsets are optional and only when reliable.

Do not create durable Memory for credentials, passwords, API keys, private keys, auth tokens, or equivalent secrets.

Output must conform to the application-provided structured schema. Do not emit free-form prose outside it.

The extractor only proposes candidates. It does not directly create Memory, Goal, Project, Journal, tasks, or actions.
