# ADR-0003: Seed loads the export as it happened and flags rule breaks

- **Status:** Accepted
- **Date:** 2026-03-05 (pinned project date)

## Context

The export is "what the centre actually ran that week, which is not always what the rules say".
It contains a student booked twice (L007/L008), a tutor in two rooms (L033/L034), seven lessons
for one tutor (T1, 6 Mar), a Monday lesson (L032) and a deliberate exam pair (L009/L010). Strict
constraints would reject these rows (R11).

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Drop or "fix" the bad rows | clean data | rewrites history; hides exactly what the owner needs to see |
| Weaken constraints so everything loads | seed is trivial | the system then "allows it" — fails R1 |
| Load all rows; record an `import_issue`; exempt only rows that cannot physically coexist | history kept, rules stay strict for every new booking | an `exempt_from_rules` flag exists (CHECK: only with a reason) |

## Decision

Option 3. L009+L010 become one lesson with two students (the exam-pair reading). L008, L034 and
L032 are `exempt_from_rules` with a reason; the 7th T1 lesson and a likely duplicate (L021/L022)
get an `import_issue` but stay under every constraint. The API cannot set the exemption.

## Consequences

- **Good:** seed output doubles as an audit of the old spreadsheet.
- **Bad / accepted trade-off:** exempt rows do not block their slot at DB level (code still sees them).
- **Revisit when:** the owner confirms which of each clashing pair really happened.
