# Code tour

How each feature works, end to end, for the next engineer (or agent) who picks this up.
One section per feature, added when the feature ships. Paths are clickable from the repo root.

## How to read the codebase

1. `AGENTS.md` — conventions and layout.
2. `docs/ARCHITECTURE.md` — the big picture: modules, data model, API.
3. Pick a feature below and follow its request flow file by file.

## F-01 / F-02 Book or move a lesson behind the conflict guard

**User story:** as Mai, I want the system to refuse a booking or move that breaks a centre rule, so
that a family never turns up to a double-booked lesson and a tutor can tell which version is real.

**Request flow — booking**

| Step | Where | What happens |
|---|---|---|
| 1 | `apps/web/src/features/schedule/components/BookLessonForm.tsx:21` | form submits through `useBookLesson` |
| 2 | `apps/web/src/features/schedule/api.ts:56` | `POST /api/v1/lessons`; on success the `["schedule"]` query is invalidated |
| 3 | `apps/api/src/modules/scheduling/scheduling.routes.ts:54` | `bookLessonSchema` (shared Zod) validates → service |
| 4 | `apps/api/src/modules/scheduling/scheduling.service.ts:114` | loads tutor/room/students via the directory service (404s) |
| 5 | `apps/api/src/modules/scheduling/scheduling.service.ts:136` | opens a transaction locking the tutor row (`repository.ts:248`, `FOR UPDATE` at :253) |
| 6 | `apps/api/src/modules/scheduling/scheduling.rules.ts:112` | `evaluate` returns every broken rule in plain words → 409 with `details` |
| 7 | `apps/api/src/modules/scheduling/scheduling.repository.ts:207` | inserts the lesson, then each seat copying the lesson's generated `slot` |
| 8 | `apps/api/prisma/migrations/20261202025159_init/migration.sql:151-164` | Postgres re-checks: room/tutor/student exclusion constraints, CHECKs; a race → `ruleViolationOf` (`repository.ts:96`) → 409 |
| 9 | `scheduling.service.ts:149` | appends a `booked` change (after_cutoff via `rules.ts:84`), emits `lesson.booked` |

**Move:** `routes.ts:61` → `service.ts:166`. A no-op move returns early (`:180`). Both tutors are
locked (`:189`), the lesson is re-read, `evaluate` runs with `from` so a same-day move never trips
the daily limit (`rules.ts:156`), the `before` snapshot is taken before the write, and a `moved`
change is appended (`:240`). The seat's slot follows via the composite FK (`apps/api/prisma/migrations/20261202025159_init/migration.sql:161`).

**Day view:** `SchedulePage.tsx:17` → `GET /api/v1/schedule` (`routes.ts:48`) → `service.ts:100`
→ `repository.ts:170` (lessons with seats and post-cut-off changes).

**Key decisions:** DB-enforced clashes ([ADR-0001](adr/0001-conflicts-enforced-by-postgres.md)),
change log ([ADR-0002](adr/0002-changes-as-append-only-history.md)), seed keeps history
([ADR-0003](adr/0003-seed-keeps-history-and-flags-violations.md)).

**Proven by:** `scheduling.rules.test.ts`, `scheduling.service.test.ts`,
`scheduling.routes.int.test.ts` (incl. "database rules (bypassing the application)"),
`apps/web/src/features/schedule/*.test.tsx`, `e2e/tests/{schedule,book-lesson,move-lesson}.spec.ts`.
