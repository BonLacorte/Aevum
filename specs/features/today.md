# Today — Set 20

Authority: DEC-566–572 and DEC-575.

Today is a derived read-only composition. It has no canonical database model and performs no provider call.

## Sections

### Active Goals

Show ACTIVE Goals ordered:

1. targetDate ASC NULLS LAST
2. updatedAt DESC
3. id DESC

Default presentation limit: 5. Goals with zero Projects are valid and visible.

### Recent Projects

Show ACTIVE and PAUSED Projects ordered updatedAt DESC, id DESC. Default presentation limit: 5. Every Project visibly links to its required parent Goal.

### Quick Capture

Retain Quick Capture into Chat. It does not automatically create a Goal, Project or Memory relation.

## Target-date labels

Today may derive neutral presentation labels using the user's profile timezone, including Today, Upcoming and Past target date. These labels do not mutate status, create reminders, score urgency or trigger AI.

## Non-goals

No daily plan generation, prioritization, scoring, notifications, reminders, agents or automation.
