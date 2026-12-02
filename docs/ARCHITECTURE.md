# Architecture

> Kept true to the code. If the code changes a contract, update this file in the same commit.
> Product decisions and their reasoning live in [`../DECISIONS.md`](../DECISIONS.md).

## 1. Scope — story map

The one feature: **conflict-guarded booking** — Mai books or moves a lesson and the system refuses
anything that breaks the centre's scheduling rules, saying why.

| Activity → | See the day | Book a lesson | Change a lesson |
|---|---|---|---|
| **Slice 0 — walking skeleton** | Day view for a date, seeded from the export (rooms × lessons, import issues flagged) | | |
| **Slice 1 — MVP** | | Book: tutor, room, 1–2 students, date, start, 60/90 min. Refused with reasons on student / tutor / room clash, tutor > 6/day, closed day, out of hours, past | |
| **Slice 2** | Changes made after the cut-off are marked on the lesson (was → now) | | Move a lesson (time / room / tutor) with the same guard; a change after the cut-off is recorded as a change, never an overwrite |
| **Out of scope** | Owner's "today at a glance" dashboard polish, tutor-facing view | Waitlist / "tell the next family" | Cancel & no-show UI, late-cancellation billing, notifications (WhatsApp/SMS), auth |

Pinned clock: `APP_NOW=2026-03-05T17:00:00+07:00` (Thu 5 Mar, after today's 16:00 cut-off, so
Fri 6 Mar is final and any change to it is a post-cut-off change). Features and acceptance
criteria: [`features.json`](features.json).

## 2. System context and containers (C4 L1–L2)

```mermaid
flowchart LR
  mai([Mai · receptionist]) -->|browser| web[Web · React SPA served by nginx]
  web -->|/api/v1 JSON| api[API · Express modular monolith]
  api -->|Prisma + typed raw SQL| db[(PostgreSQL 17 · btree_gist)]
  seed[[prisma seed · lessons_export.csv]] --> db
```

## 3. Modules and events

| Module | Owns | Publishes | Consumes |
|---|---|---|---|
| `directory` | tutors, rooms, students (read-only lists for the form) | — | — |
| `scheduling` | lessons, lesson_students, lesson_changes; booking rules; day view | `lesson.booked`, `lesson.moved` | — |
| `health` | liveness / readiness | — | — |

Future consumers of `lesson.moved` (not built): tutor notification, "slot opened" waitlist.

## 4. Domain model

```mermaid
erDiagram
  TUTOR ||--o{ LESSON : teaches
  ROOM ||--o{ LESSON : hosts
  LESSON ||--|{ LESSON_STUDENT : "seat 1..2"
  STUDENT ||--o{ LESSON_STUDENT : attends
  LESSON ||--o{ LESSON_CHANGE : "history (append-only)"
  TUTOR { uuid id PK
    string code UK "T1"
    string name
    string subject }
  ROOM { uuid id PK
    string code UK "R1..R6" }
  STUDENT { uuid id PK
    string full_name UK }
  LESSON { uuid id PK
    uuid tutor_id FK
    uuid room_id FK
    timestamp starts_at "local wall clock, Asia/Ho_Chi_Minh"
    int duration_min "60 | 90"
    enum status "booked | cancelled | no_show"
    tsrange slot "GENERATED from starts_at + duration"
    bool blocks_slot "GENERATED: status <> cancelled AND NOT exempt_from_rules"
    string source_ref "L001 / L009+L010"
    string note
    string import_issue "why the seed flagged it"
    bool exempt_from_rules "seed only; requires import_issue"
    int revision }
  LESSON_STUDENT { uuid lesson_id PK
    smallint seat PK "1 or 2"
    uuid student_id FK
    tsrange slot "copied via FK ON UPDATE CASCADE"
    bool blocks_slot "copied via FK ON UPDATE CASCADE" }
  LESSON_CHANGE { uuid id PK
    uuid lesson_id FK
    enum kind "booked | moved | cancelled"
    jsonb before
    jsonb after
    bool after_cutoff
    string reason
    timestamptz changed_at }
```

| Entity | Invariants / rules | Enforced in |
|---|---|---|
| lesson | room holds one lesson at a time (`room_free` EXCLUDE gist on room_id, slot) | DB |
| lesson | tutor in one room at a time (`tutor_free` EXCLUDE on tutor_id, slot) | DB |
| lesson_student | student in one place at a time (`student_free` EXCLUDE on student_id, slot) — slot kept in sync by composite FK `(lesson_id, slot, blocks_slot) → lessons ON UPDATE CASCADE`, so a move or un-cancel re-checks every student | DB |
| lesson_student | at most two students (exam pair): PK `(lesson_id, seat)`, `seat IN (1,2)`; same student not twice in a lesson | DB |
| lesson | duration 60 or 90; not on Monday; starts ≥ 09:00 and ends ≤ 21:30 same day (CHECKs) | DB + Zod (friendly message) |
| lesson | `exempt_from_rules` only with an `import_issue` (CHECK) — new bookings can never be exempt | DB |
| lesson | a tutor has at most 6 non-cancelled lessons per local day (exam pair counts once) | code, in a transaction holding `SELECT … FOR UPDATE` on the tutor row |
| lesson | no booking or move into the past (relative to the pinned clock) | code |
| lesson_change | append-only by code path (no DB trigger yet); written in the same transaction as the lesson change; `after_cutoff` = now ≥ 16:00 the day before the old or new date | code |
| status | cancelled frees the slot (`blocks_slot` false); no_show keeps it | DB (generated column) |

## 5. API contract

Conventions: AGENTS.md §4. Lesson times are **local wall-clock** (`date` `YYYY-MM-DD`,
`startTime` `HH:mm`) because the centre lives in one time zone (UTC+7, no DST); audit timestamps
(`changedAt`) are ISO-8601 UTC.

| Method | Path | Request | Response | Errors | Feature |
|---|---|---|---|---|---|
| GET | `/api/v1/schedule?date=YYYY-MM-DD` | `scheduleQuerySchema` | `200 { data: DaySchedule }` (rooms, lessons with students, issues, post-cut-off changes, `now`) | 422 | F-00, F-02 |
| GET | `/api/v1/tutors` · `/rooms` · `/students` | `?page&limit` | `200 { data: [], page, limit, total }` | 422 | F-01 |
| POST | `/api/v1/lessons` | `bookLessonSchema` `{ tutorId, roomId, studentIds[1..2], date, startTime, durationMin }` | `201 { data: Lesson }` | 409 `CONFLICT` `details: RuleViolation[]`, 422, 404 | F-01 |
| POST | `/api/v1/lessons/:id/move` | `moveLessonSchema` `{ date, startTime, durationMin?, roomId?, tutorId?, reason }` | `200 { data: Lesson }` | 409, 422, 404 | F-02 |

`RuleViolation = { rule: STUDENT_BUSY | TUTOR_BUSY | ROOM_BUSY | TUTOR_DAY_FULL | CLOSED_DAY | OUTSIDE_HOURS | IN_THE_PAST | LESSON_CANCELLED, message, conflictingLessonId? }`

**Rejected endpoint:** `PUT /api/v1/lessons/:id` (replace a lesson). A full replace is exactly the
spreadsheet's failure mode — the old version silently disappears. A move is a named action that
writes a `lesson_changes` row. Also rejected: `DELETE /lessons/:id` (cancelling is a status, the
row is history).

## 6. UI

| Screen | Route | Purpose | States |
|---|---|---|---|
| Day schedule | `/?date=YYYY-MM-DD` | lessons for the day grouped by room; prev/next day; badges for import issues and post-cut-off changes | loading · empty (closed day / no lessons) · error · success |
| Book panel | on the day screen | form: tutor, room, student(s), date, start, duration; shows each rule violation | idle · submitting · refused (list of reasons) · booked |
| Move panel | on a lesson row | new date/time/room/tutor + reason | idle · submitting · refused · moved |

```
┌ Bright Path · Schedule ───────────── now: Thu 5 Mar 17:00 (pinned) ┐
│ ◀  Fri 6 Mar 2026  ▶                           [+ Book a lesson]   │
│ R1 │ 09:00–10:00 Vu Ha My · Ngoc Anh                    [Move]     │
│    │ 11:30–12:30 Tran Bao Long · Ngoc Anh  ⚠ possible duplicate    │
│    │ 20:30–21:30 Bui An Nhien · Ngoc Anh   ⚠ 7th lesson for tutor  │
│ R2 │ 09:00–10:00 Le Minh Chau · Pham Duc   ↻ changed after cut-off │
│    │                                         was 08:30 R1          │
│ R3 │ —                                                             │
└────────────────────────────────────────────────────────────────────┘
Refused: ✕ Le Minh Chau already has a lesson 09:00–10:00 (R3, Le Thu)
         ✕ Ngoc Anh already has 6 lessons on Fri 6 Mar
```

## 7. Non-functional requirements

| NFR | Target | How it is met now | Next step at scale |
|---|---|---|---|
| Integrity | zero double bookings under concurrency | exclusion constraints; tutor-row lock for the daily limit | same (DB-native) |
| Latency | p95 < 300 ms | gist indexes back every overlap check; a day is < 100 rows | — |
| Availability | single node (demo) | healthchecks, restart policy | managed Postgres, 2 API tasks |
| Security | OWASP basics, no auth (internal) | see [SECURITY.md](SECURITY.md) | SSO before exposure |
| Observability | request-id structured logs | pino JSON logs, no student names logged | traces, alert on 5xx |

## 8. Deployment view

Now: `docker compose` (web nginx → api → postgres), `make up`, see README. Migrations run on API
start; seed loads `apps/api/prisma/seed-data/*.csv`.

Production target: one small VM or AWS ECS Fargate + RDS PostgreSQL behind the centre's VPN —
an internal tool for ~3 users does not need more.

## 9. Decisions

| ADR | Decision | Status |
|---|---|---|
| [0001](adr/0001-conflicts-enforced-by-postgres.md) | Clashes enforced by Postgres exclusion constraints, not only app code | Accepted |
| [0002](adr/0002-changes-as-append-only-history.md) | Post-cut-off changes as an append-only `lesson_changes` log | Accepted |
| [0003](adr/0003-seed-keeps-history-and-flags-violations.md) | Seed loads the export as it happened and flags rule breaks | Accepted |

## 10. Known limitations

| Limitation | Impact | Next step |
|---|---|---|
| Lesson status is per lesson, not per student | one family of an exam pair cannot cancel alone | per-seat status |
| Rows flagged `exempt_from_rules` do not block slots in the DB (code still reports them) | a new booking could overlap a flagged legacy row if code were bypassed | resolve flagged rows with the owner, then clear the exemption |
| No auth | anyone on the network can book | SSO / session cookie |
| `lesson_changes` append-only only by convention | a future code path could edit history | trigger rejecting UPDATE/DELETE |
| No-op move answers 200 and the UI says "Moved" | misleading notice | return a distinct "nothing changed" result |
| Invalid `?date=` in the web shows a generic error | confusing, retry cannot help | validate the param client-side, fall back to today |
