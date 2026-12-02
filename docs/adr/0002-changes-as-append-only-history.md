# ADR-0002: Post-cut-off changes as an append-only lesson_changes log

- **Status:** Accepted
- **Date:** 2026-03-05 (pinned project date)

## Context

"Tomorrow's schedule is final at 16:00 today. Changes after the cut-off still happen, but they must
be visible as changes rather than quietly overwriting what the tutor was already told." (R7).
Tutors today "do not always know which one is real".

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Overwrite the lesson row | simplest | exactly the spreadsheet's problem |
| Immutable versions (new lesson row per change, `superseded_by`) | full history in one table | every constraint and query must filter "current version"; harder to read |
| Current-state row + append-only `lesson_changes` (before/after JSON, `after_cutoff`) | constraints stay simple on the current row; history is explicit and queryable | two writes per change (one transaction) |

## Decision

The lesson row holds the current truth (and a `revision` counter). Every booking, move or
cancellation appends a `lesson_changes` row in the same transaction, with `before`/`after`
snapshots and `after_cutoff = now ≥ 16:00 on the day before the old or the new date`. The day view
shows post-cut-off changes as "was → now".

## Consequences

- **Good:** "what was the tutor told?" is answerable: the state as of the cut-off is the lesson
  minus the changes after it.
- **Bad / accepted trade-off:** history is only as complete as the write paths that log it —
  enforced by keeping all writes in one service.
- **Revisit when:** tutors get their own view or notifications — they read the same log.
