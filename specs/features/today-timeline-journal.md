# Today & Timeline — Journal Integration

## Today

Add provider-free Recent Journal, maximum 3 entries, ordered entryDate DESC, updatedAt DESC, id DESC. Show only user-authored title/date and a bounded safe preview with navigation. No AI summary, sentiment, prioritization, mood inference, reminder, or insight generation.

Quick Capture remains Chat. A separate Write in Journal action may navigate to Journal create UI but creates nothing until explicit Save.

## Timeline

Add exactly one derived Journal event per surviving JournalEntry. It represents the current entryDate/current saved content identity. Historical JournalEntryVersions do not become separate timeline events.

Journal events have date precision only. Do not fabricate a clock time. Within a calendar date, timestamped events may sort ahead of date-only Journal events; Journal ties are updatedAt DESC, id DESC. DTO/UI must retain precision so no fake time-of-day is displayed.

A material date change moves the derived event. Tags-only saves do not create an additional event. Permanent deletion removes the derived event because Timeline remains derived and has no tombstone model.
