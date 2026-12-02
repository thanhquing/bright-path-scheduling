# DECISIONS — Bright Path scheduling

**TL;DR**
- **What hurts most:** the owner says "a student booked into two places at once … can never happen
  again". The same thing is in this week's export (L008). Second comes the confusion when something
  changes after a tutor was already told.
- **What I built:** booking and moving lessons with a conflict guard. A lesson that breaks a centre
  rule cannot be saved, and the reason is shown in plain words. Postgres enforces the clash rules, so
  no other code path can get round them. A move after the cut-off is recorded as a change
  (was → now), never as a quiet overwrite.
- **Pinned "now":** **Thursday 5 March 2026, 17:00 Da Nang time** (`APP_NOW`). That is after the
  16:00 cut-off, so Friday 6 March is already final. A change to Friday shows up as a post-cut-off
  change. A change to Saturday or later does not.

---

## 1 · Reading the situation

### What actually hurts, and what was only mentioned

| Pain | Who | Evidence | Weight |
|---|---|---|---|
| Double bookings reach families | Owner (the buyer) | "Twice last term"; L007/L008 on Wed 4 Mar | **Must stop.** "If the system allows it, the system is broken" |
| Changes after the tutor was told get lost | Receptionist, tutor | "I do not always know which one is real"; "driven in … Twice"; both export cancellations came after the cut-off | High |
| Only Mai understands the sheet | Owner | She is on leave in 8 weeks | The reason this has to exist now |
| Owner wants to "see today" | Owner | quote | A view. Cheap once the data is right |
| Tell the next family a slot opened | Receptionist | "tries to remember" | Mentioned, nice to have |

### Questions I would put to the owner first

1. **Exam pairs:** should two students with one tutor in one room count as one lesson, or as a clash
   to block? *If one lesson,* a lesson gets a second seat (this is what I built). *If block,* I drop
   seat 2, and Mai loses something she does every week that families like.
2. **The 6-per-day limit:** hard block, or can Mai go over it with a recorded reason the owner can
   see? *Hard block* is built. *An override* would add a reason field and a weekly owner report.
3. **Which row of each clashing pair really happened** (L007 vs L008, L033 vs L034), and was the
   Monday lesson (L032) real? *The answers* resolve the flagged rows and remove their exemption.
4. **"Visible as a change": visible where?** Is it enough that the change shows in the tool, or must
   the tutor be messaged? *If messaged,* notifications become the next feature, built on the change
   log that already exists.
5. **A tutor cancels inside the 4-hour window** (L017, "tutor sick"): is the family charged, and is
   the tutor paid? *The answer* sets the billing rules for the cancellation feature.
6. **What are "mid-morning" and "mid-evening" exactly?** *The answer* changes two constants. I read
   them from the export: 09:00–21:30.

I did not wait for answers: each question has a default below, written so a different answer changes
one constant or one table, not the design.

### Where the brief argues with itself, and the reading I chose

| Contradiction | My reading |
|---|---|
| Owner: "if the system allows it, it's broken". Mai: two students, one tutor, one room "on purpose". The brief also says lessons are "one-to-one" | A **lesson** has 1–2 seats. A room still holds one lesson at a time, so the owner's rule stands and Mai's exam pairs stay possible. Seat numbers in the DB cap it at two |
| The owner wants the 6/day limit enforced; Mai breaks it "when desperate" (T1 had **7** on Fri 6 Mar) | Enforced, because the owner pays and the rule protects tutors. The existing 7th lesson (L027) is flagged, not deleted |
| The export is "what actually ran", yet it breaks the rules: L008 student double-booked ("added by phone; family confirmed"), L032 on a **Monday** ("moved from Sunday at the family's request"), L033/L034 T1 in two rooms at once | Load it **as it happened** and flag each row that breaks a rule. Only rows that physically cannot coexist with another row are exempted (ADR-0003). Rewriting history would hide exactly what the owner needs to see |
| The cancellation rules assume the *family* cancels. L017 is the *tutor* cancelling, 80 minutes before the lesson | Billing is not modelled. Question 5 above |
| "Cancellations at night, I fix the sheet in the morning" plus a 16:00 cut-off | Almost every cancellation is a post-cut-off change. Both cancellations in the export are (L005 at 08:15 for 14:00, L017 at 14:40 for 16:00). So the change log is the right primitive |
| 12 tutors and six rooms, but the export has 3 tutors and rooms R1–R3 | It is an anonymised slice. The seed creates six rooms |
| The export has no "created at" time for rows | We can't tell which historical bookings were made after a cut-off. New bookings and moves record it |
| The PDF's copyable text layer says 7/day, closed Thursday, a 17:55 cut-off and seven rooms | Scrambled on purpose. I used the rendered page: 6/day, closed Monday, 16:00, six rooms |

### Assumptions I had to invent

- "Now" is Thu 5 Mar 2026, 17:00, UTC+7 (no daylight saving in Vietnam). Times are local
  wall-clock time.
- Opening hours: a lesson starts at 09:00 or later and ends by 21:30 the same day.
- A **no-show keeps the slot** (it blocks clashes). A **cancelled** lesson frees it. Both come
  straight from the rules.
- Tutor load counts non-cancelled lessons per tutor per day. An exam pair counts as one booking.
- A lesson can't be booked or moved into the past, and a lesson that has started can't be moved.
- Students are matched by full name. The export has no student id, so two students with the same
  name would merge.
- There is one user (Mai) on the centre's own network, so there is no login.
- Tutor phone numbers are not imported, because booking doesn't need them.

---

## 2 · Choosing what to build

The tool will need these features:

1. **Conflict-guarded booking and moving:** clashes for student, tutor or room, the 6/day limit,
   opening days and hours. ← **chosen**
2. **Cancel and no-show:** the 4-hour late-cancellation rule, freeing the slot.
3. **Tutor's day:** one current schedule per tutor, with post-cut-off changes highlighted.
4. **Notifications:** tell the tutor about a post-cut-off change, and tell the next family a slot
   opened (Zalo/WhatsApp).
5. **Owner's "today" board:** rooms × hours on one screen, plus a week view.
6. **Spreadsheet audit:** load Mai's sheet and list every rule it breaks, before she leaves.

**Why #1 is worth more than the others right now:**
- It is the only failure the owner calls unacceptable. It reached families twice last term, and it
  is in this week's data.
- Every other feature writes or reads the same lessons. Cancelling, a today board and notifications
  are only safe on a model that cannot hold a clash. Building any of them first would mean building
  them on sand.
- **Moving** is included because a move is where clashes and post-cut-off confusion meet. A move is
  checked like a new booking and recorded as a change. That exercises the model the brief asks for
  ("a booking cancelled or moved after the tutor was told") inside the one feature.
- It replaces the part of Mai's head that answers "is this possible?". That is what disappears in
  eight weeks.

**What I leave broken by choosing it:**
- **Cancellations, Mai's own worst pain, are untouched.** There is no cancel button, no late fee and
  no "slot opened" message. The data model handles them (status plus change log), but the workflow
  still runs on WhatsApp.
- Tutors still get their day by message. Changes are visible in the tool, but nothing reaches the
  tutor yet.
- The owner gets the same day board as Mai (rooms × hours, one screen, no scrolling), because the
  booking feature needs a view anyway. There is no week view and no owner-specific summary.
- There is no login.

---

## 3 · Design of the chosen feature

### Data model (the part this feature needs)

```
tutors · rooms · students                       reference data (seeded)
lessons          id, tutor_id, room_id, starts_at (local), duration_min (60|90), status,
                 slot (GENERATED tsrange), blocks_slot (GENERATED: status<>'cancelled' AND NOT exempt),
                 revision, source_ref (L001 / L009+L010), note, import_issue, exempt_from_rules
lesson_students  (lesson_id, seat 1|2) → student_id, + a copy of slot/blocks_slot kept in sync by FK
lesson_changes   append-only (by code path; no DB trigger yet): kind (booked|moved|cancelled), before, after (JSON), after_cutoff, reason, changed_at
```

**A booking cancelled or moved after the tutor was told.** The `lessons` row is always the current
truth. Every booking, move or cancellation adds a row to `lesson_changes` in the same transaction,
with a `before` and `after` snapshot. `after_cutoff` is true when the change happened after 16:00 on
the day before the old *or* the new date. Nothing is overwritten silently:
- *"What was the tutor told?"* is the current row with the post-cut-off changes rolled back.
- The day view shows "↻ changed after cut-off: was 09:00 R1".
- `revision` counts the versions.
- A cancellation is a status change, not a delete. `blocks_slot` turns false, which frees the room.
  A no-show keeps it.

### Rules: database or code, and why

| Rule | Where | Why |
|---|---|---|
| Room holds one lesson at a time | **DB**: `EXCLUDE USING gist (room_id =, slot &&) WHERE blocks_slot` | The owner's "never". Has to hold under concurrent writes and for any future code path |
| Tutor in one room at a time | **DB**: same, on `tutor_id` | Same |
| Student in one place at a time | **DB**: exclusion on `lesson_students`. The seat's copy of `slot` follows the lesson via a composite FK `ON UPDATE CASCADE`, so moving or un-cancelling a lesson re-checks every student, without triggers | The core pain |
| At most two students per lesson | **DB**: PK `(lesson_id, seat)`, `seat IN (1,2)` | Free once seats exist |
| 60/90 minutes, closed Monday, 09:00–21:30 | **DB** CHECKs, plus code for the wording | Cheap, never changes per request |
| Exemptions only with a written reason | **DB** CHECK. The API has no field to set it | Stops the seed's escape hatch being used for new bookings |
| Max 6 per tutor per day | **Code**, inside a transaction that locks the tutor row (`FOR UPDATE`) | A count across rows can't be a CHECK or EXCLUDE. The lock removes the race |
| …but a move within the same tutor's same day is never refused for the limit | **Code** | It adds no load. Without this, T1's over-full Friday from the export could not even be untangled (found by the e2e test) |
| Not in the past; `after_cutoff` | **Code** | Depends on the pinned clock, which is configuration, not data |

The code runs every check first so it can return **all** the reasons in one `409`. If a constraint
still fires (because another booking won a race), the API maps it to `409 CONFLICT` with "that slot
was just taken".

### API shape

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/schedule?date=YYYY-MM-DD` | The day: rooms, lessons with students, import flags, post-cut-off changes, the pinned `now`, `isFinal` |
| GET | `/api/v1/tutors` · `/rooms` · `/students` | Paginated reference lists for the form |
| POST | `/api/v1/lessons` | `{tutorId, roomId, studentIds[1..2], date, startTime, durationMin}` → `201`, or `409 {details: [{rule, message, conflictingLessonId}]}` |
| POST | `/api/v1/lessons/:id/move` | `{date, startTime, roomId?, tutorId?, durationMin?, reason}` → `200`, or `409`. A reason is required |

**Endpoint I rejected:** `PUT /api/v1/lessons/:id`. A full replace is exactly how the spreadsheet
fails: the old version vanishes and nobody knows what the tutor was told. A move is a named action
that must carry a reason and always leaves a `lesson_changes` row. For the same reason there is no
`DELETE /lessons/:id`: cancelling is a status change, and the row stays as history.

---

## 4 · Reflection

**With another week:**
1. **Cancel and no-show** on the same model: the 4-hour rule computes `charged` and `tutor_paid`,
   and the slot frees itself. This is Mai's worst daily pain.
2. **Tutor's day view and notifications**, driven by the `lesson.booked` / `lesson.moved` events the
   service already emits (plus a `lesson.cancelled` event with item 1), so "which message is real?"
   disappears.
3. **Resolve the flagged history** with the owner, then remove the `exempt_from_rules` escape hatch.
4. Login (Mai and the owner), and a week view.

**What I know is weak:**
- Status lives on the lesson, not the seat. One family of an exam pair cannot cancel alone.
- Exempted history rows don't block their slot at DB level. The code still sees them, but a raw SQL
  insert could overlap one.
- Prisma does not model the exclusion constraints. A future `prisma migrate dev` would propose
  dropping the composite FK. There is a warning in `schema.prisma`, and an integration test fails if
  any rule constraint goes missing, but it is still a trap.
- "Possible duplicate entry" (same student, same tutor, same day) is a crude heuristic. It flags
  L025, which is probably legitimate.
- `lesson_changes` is append-only because no code path updates or deletes it. The database does not
  forbid it yet; a trigger rejecting UPDATE/DELETE would make that a guarantee.
- A move to the exact same place returns 200 with the unchanged lesson. The UI then says "Moved",
  although nothing changed. An invalid `?date=` shows a generic error instead of falling back to today.
- Time handling assumes one zone with no daylight saving. That is true for Vietnam, but hard-coded.
- The UI has not been tested with Mai. The time grid assumes a laptop screen; on a phone it scrolls
  sideways.

**Where my AI assistant helped:** I used Claude Code throughout, and DeepSeek for a second opinion.
- Claude read the brief from the rendered page, after noticing the scrambled text layer. It drafted
  this document and the architecture notes, and wrote most of the code to my design.
- Smaller sub-agents built the React screens from specs I wrote: first a list view, then the time
  grid. Another clicked through the happy paths in a real Chrome.
- An independent evaluator agent reviewed the delivery. Its findings are fixed or listed under
  "What I know is weak".
- The repository starter (the first commit: Express/Prisma/React skeleton, Docker, Makefile,
  lint and test setup) was prepared before the assessment. Everything after it was written for this
  brief.
- I chose the feature and the rules split, checked the constraint design on a throwaway Postgres
  first, and reviewed the code.
- The tests caught two real bugs: the "before" snapshot of a move was taken after the write (unit
  test), and the daily limit refused every same-day move on a day already over the limit (e2e test).

**A suggestion I threw away:** DeepSeek's review said a hard 6-per-day limit and a hard Monday
closure are bugs. Its argument: Mai breaks the limit when desperate, and L032 shows a Monday lesson
did happen. So it wanted both rules made soft, with an override reason logged. I kept them hard. The
brief says the owner "wants it enforced", and the owner is paying. An override button would rebuild
the exact habit the owner is trying to stop, on the first busy morning. History still loads (L032 and the
7th T1 lesson are kept and flagged). A logged override is listed as a question for the owner, not
built by default. A smaller one I also dropped: storing the exam pair as two lessons sharing a room
behind an `exam_pair` flag. That turns "a room holds one lesson at a time" into "unless a flag says
otherwise". Two seats in one lesson keep the rule absolute.
