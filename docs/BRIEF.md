# Brief

> Written at kickoff from the assignment (Synergie Global take-home 01, Bright Path Learning Centre).
> Source of truth for scope. Every requirement traces to the source; every guess is an assumption.
> The PDF text layer is scrambled on purpose — all rules below come from the rendered pages.

## Customer & problem

- **Who:** Bright Path, a tutoring centre in Da Nang — 12 tutors, ~200 families, 6 rooms, one-to-one
  lessons of 60 or 90 min. Users: Mai (receptionist, books everything), the owner (buyer), tutors.
- **Job to be done:** put a lesson in the schedule (or change it) and be sure it is real and possible.
- **Pain today:** one shared spreadsheet + WhatsApp. Nothing stops a clash: "Twice last term we had a
  student booked into two places at once… if the system allows it, the system is broken." Changes
  after the tutor was told get lost: tutors receive corrections and "do not always know which one is
  real", and have "driven in for a lesson that was called off the night before. Twice."
- **Why now:** Mai is the only person who understands the sheet and goes on leave in eight weeks.

## Goal

A small internal booking tool, seeded from the real export, where a lesson that breaks the centre's
scheduling rules cannot be saved, and the reason is shown in plain words.

## Success criteria (pilot plan)

| Baseline today | Success measure | How we verify it in this delivery |
|---|---|---|
| Clashes caught only when a family turns up (2× last term) | 0 clashes can be saved — student, tutor, room | DB constraints + integration tests + e2e: booking L008's clash is refused |
| Tutor-load rule broken "when desperate" (T1 had 7 on 6 Mar) | 7th booking for a tutor/day refused | unit + e2e test |
| Bookings on a closed day happen (L032 on a Monday) | Monday / out-of-hours booking refused | unit + e2e test |
| The export's own violations are invisible | Seed loads all 34 rows and flags the ones that break rules | seed run output in README |

- **First slice to ship:** day view for a pinned date + "book a lesson" form → API → Postgres, with
  the conflict guard (room, tutor, student overlap) enforced in the database.
- **First users:** Mai, on day one: books and moves lessons without being able to create a clash.

## Requirements

| ID | Requirement | Priority | Source |
|---|---|---|---|
| R1 | A student can never be booked into two places at once | MUST | Owner quote |
| R2 | A room holds one lesson at a time; a tutor is in one room at a time | MUST | Rules · Rooms |
| R3 | No tutor gets more than 6 bookings in a day — enforced | MUST | Rules · Tutor load |
| R4 | Lessons only Tue–Sun (closed Monday), mid-morning to mid-evening | MUST | Rules · Opening days |
| R5 | Lessons are 60 or 90 minutes | MUST | The client |
| R6 | Exam pairs (two students, one tutor, same room and slot, on purpose) keep working | SHOULD | Receptionist quote |
| R7 | Data model represents a booking cancelled or moved after the tutor was told (after 16:00 cut-off for tomorrow), visible as a change, not an overwrite | MUST (model + write-up) | Rules · Cut-off; Phase 3 |
| R8 | Cancellation ≥4 h before is free; later is charged + tutor paid; cancel frees the slot, no-show does not | SHOULD (model) | Rules · Late cancellation |
| R9 | Owner opens the laptop and sees today without scrolling | NICE (out of the chosen feature beyond a basic day list) | Owner quote |
| R10 | Tell the tutor's next family that a slot opened | NICE (out) | The client |
| R11 | Load the export as seed data; README has run commands and what we saw | MUST | Phase 3 |
| R12 | `DECISIONS.md` at repo root covering all four phases | MUST | Your assignment |
| R13 | Pin "today" to a date inside the seed week and say which | MUST | Practical details |
| R14 | GitHub repo, full history, atomic commits, no squash | MUST | Practical details |

## Constraints

- **Stack:** free choice ("the stack you are quickest in") → starter: TS, Express 5, Prisma, Postgres 17, React 19.
- **Time:** 2.5 h including reading — hard stop, "please do not exceed it". Clock 09:41 → 12:11.
- **Deliverables & format:** GitHub repo link (public or private + invite); `DECISIONS.md`; README with seed/run commands.
- **Must run with:** Docker + README only.
- **Scope:** exactly ONE feature, built end to end. "One feature that works beats three that half-work."

## Evaluation criteria

| Criterion | Stated or inferred | How we address it |
|---|---|---|
| Problem reading — what hurts vs merely mentioned; where the brief argues with itself | stated | DECISIONS §1: contradictions table with chosen reading; export violations listed |
| Prioritisation — one feature, why the rest wait | stated | DECISIONS §2 |
| Data model — rules hard to break; survives a booking changing after the fact | stated | Postgres exclusion constraints + CHECKs; append-only `lesson_changes` |
| API and code — runs, sensible boundaries, honest names, pick-up-able Monday | stated | modular monolith per AGENTS.md, tests, `make up` |
| Communication & reflection — busy reader, honest about weakness | stated | short bullets, DECISIONS §4 |
| Runs from README with Docker | inferred | clean-room test before handoff |
| Owns the code (explain it and change it live) | stated | small codebase, clear module boundaries, `docs/CODE-TOUR.md` |
| Honest AI use | stated | DECISIONS §4 |

## Assumptions

| # | Assumption | Why | Impact if wrong |
|---|---|---|---|
| A1 | "Now" is pinned to **Thu 2026-03-05 17:00 Asia/Ho_Chi_Minh** (env `APP_NOW`) — after today's 16:00 cut-off, so Fri 6 Mar (T1 overloaded) is final and any change to it is a post-cut-off change | brief says pin a date in the week; this one makes cut-off + overload demoable | only config changes |
| A2 | Exam pair = **one lesson with up to two students**; two separate lessons in one room still clash | reconciles owner ("never allow") with Mai ("on purpose") | if they want a block: drop the 2nd student seat; if a free-for-all: weakens R2 |
| A3 | Tutor load is a **hard block** (count of non-cancelled lessons per tutor per local day; an exam pair counts once) | owner "wants it enforced" | override-with-reason would add a field + audit |
| A4 | Opening hours = lessons start ≥ 09:00 and end ≤ 21:30 | "mid-morning to mid-evening" is vague; the export runs 09:00–21:30 | constant change |
| A5 | A no-show still occupies the slot (blocks clashes); a cancelled lesson does not | Rules · Late cancellation | constraint predicate change |
| A6 | Seed loads **all 34 rows as they happened**; rows breaking rules keep an `import_issue`; only rows that physically collide (L008, L034) or sit on a closed day (L032) are also `exempt_from_rules` | "they are what the centre actually ran" — history must not be rewritten | dropping rows would hide the evidence the owner needs |
| A7 | Tutor ill → cancellation is not charged to the family (L017) | fairness; brief only covers family cancellations | billing field, not core to the chosen feature |
| A8 | No auth: single internal user (Mai) on the centre's network | "smallest thing"; no budget | add auth before any outside access |
| A9 | Students are identified by name in the export; we create a `students` table keyed by UUID, unique by name for the seed | export has no student id | duplicate names would merge |

## Open questions

| # | Question | Blocking? | Default if no answer |
|---|---|---|---|
| Q1 | Exam pair: one lesson with two students, or block it like any clash? | no | A2 |
| Q2 | Tutor load: hard block, or override with a recorded reason? | no | A3 |
| Q3 | Post-cut-off change: is "visible in the tutor's schedule" enough, or must the tutor be notified? | no | visible + recorded, no notification |
| Q4 | Rule-breaking rows in the export: keep and flag, rather than drop or fix? | no | A6 |

(Sent at kickoff. The assessor replied that the answers are in the instructions, so every default
above is read from the brief itself: Q1 "a room holds one lesson at a time" + Mai's deliberate pairs;
Q2 "the owner wants it enforced"; Q3 "visible as changes rather than quietly overwriting";
Q4 "they are what the centre actually ran". No further questions sent.)

## Risks & traps

- **Scrambled PDF text layer** — any copy-paste gives wrong rules (7/day, closed Thursday, 17:55, 7 rooms).
- **Seed vs constraints** — the export violates the very rules we enforce (L007/L008 student clash,
  L009/L010 exam pair, T1 ×7 on 6 Mar, L032 Monday, L033/L034 tutor in two rooms). Seeding naively
  either fails or forces weak constraints. Must be designed, not discovered at the end.
- **Scope creep** — "see today", cancellations, notifications are all tempting. One feature only.
- **Time zones** — times are local; `cancelled_at` is `+07:00`. Store local date + start time as
  wall-clock in Asia/Ho_Chi_Minh to keep Monday/hours checks immutable in SQL.
- **Prisma and exclusion constraints** — need `btree_gist` + raw SQL in the migration; Prisma
  surfaces violations as a generic error → map Postgres `23P01` to `409 CONFLICT` with a reason.
- **DECISIONS.md is half the grade** — budget real time for it, write phases 1–2 early.

## Time plan

| Step | Budget | Ends at |
|---|---|---|
| Kickoff & brief | 15 min | 09:56 |
| Shape + DECISIONS §1–2 draft | 15 min | 10:11 |
| Walking skeleton (schema, seed, list day) | 30 min | 10:41 |
| Slice: conflict-guarded booking (+ move) | 50 min | 11:31 |
| DECISIONS §3–4, README, verify, ship | 30 min | 12:01 |
| Buffer | 10 min | 12:11 |
