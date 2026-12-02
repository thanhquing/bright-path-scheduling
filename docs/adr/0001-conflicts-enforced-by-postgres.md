# ADR-0001: Clashes enforced by Postgres exclusion constraints

- **Status:** Accepted
- **Date:** 2026-03-05 (pinned project date)

## Context

The owner: "if the system allows it, the system is broken" (R1, R2). A check in application code
alone has a race (two bookings in parallel both see a free slot) and can be bypassed by a script,
a future endpoint or a manual SQL fix.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| App-code overlap query only | simple, portable, nice messages | race conditions; every new write path must remember it |
| Triggers | DB-level | hand-written locking, easy to get wrong, hidden logic |
| Exclusion constraints (`btree_gist`, `tsrange` generated column) | DB guarantees no overlap under concurrency; declarative; indexed | Postgres-specific; Prisma cannot express them (raw SQL migration) |

## Decision

Room, tutor and student overlaps are `EXCLUDE USING gist` constraints. Students sit in
`lesson_students`, which carries a copy of the lesson's `slot` and `blocks_slot` kept in sync by a
composite foreign key with `ON UPDATE CASCADE` — moving or un-cancelling a lesson re-checks every
student without triggers. App code still runs the same checks first, to return all reasons in
plain words; a constraint violation that slips through (race) is mapped to `409 CONFLICT`.

## Consequences

- **Good:** a double booking is impossible whatever writes to the DB.
- **Bad / accepted trade-off:** locked to Postgres; the migration has hand-written SQL that
  Prisma does not model.
- **Revisit when:** never for correctness; only if the DB engine must change.
