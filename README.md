# Bright Path — conflict-guarded booking

An internal scheduling tool for Bright Path Learning Centre (Da Nang). Mai, the receptionist, books
or moves a lesson; the tool refuses anything that breaks the centre's rules — a student, tutor or room
in two places at once, a 7th lesson for a tutor, a Monday, outside 09:00–21:30 — and says why. A move
after the 16:00 cut-off is shown as a change ("was 09:00 R1"), never a silent overwrite.

![Friday 6 March on the day board, after moving L018 (blue). Amber blocks are rows the seed flagged.](docs/screenshot-day.png)

**Read first:** [DECISIONS.md](DECISIONS.md) — what hurts, what I chose to build and why, the design,
and an honest reflection.

| Read | What it is | Kind |
|---|---|---|
| [DECISIONS.md](DECISIONS.md) | The four phases the brief asks for | **Submission** |
| This README | How to run it, what I saw, how it was built | **Submission** |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/adr/](docs/adr) | Data model, API, decisions with alternatives | Engineering docs |
| [docs/SECURITY.md](docs/SECURITY.md), [docs/CODE-TOUR.md](docs/CODE-TOUR.md) | Threat model and checks; request flow file by file | Engineering docs |
| [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md), `.claude/` | Conventions and guard-rails for human and AI contributors | Engineering docs |
| [docs/BRIEF.md](docs/BRIEF.md), [docs/features.json](docs/features.json), [docs/PROGRESS.md](docs/PROGRESS.md), [docs/DEMO.md](docs/DEMO.md) | Kickoff notes, acceptance criteria, progress log, demo script | Process notes, kept for transparency; in a real project they would live in the tracker and wiki |

**Pinned clock:** the app believes it is **Thu 5 March 2026, 17:00** (Da Nang) — inside the seed week,
after Thursday's cut-off, so Friday 6 March is final. Change it with `APP_NOW` in `.env`.

## Run it (Docker only)

Requirements: Docker Desktop, or Docker Engine with Compose v2.17+ (for `--wait`). No `.env`, Node or
database setup needed; every setting has a default.

```bash
git clone <this repo> && cd <repo>
docker compose up --build -d --wait      # or: make up   — first build ≈ 1–2 min
open http://localhost:8080               # Linux: xdg-open, or just paste the URL
```

The API container applies migrations and loads `apps/api/prisma/seed-data/lessons_export.csv`
on start (idempotent). Wipe and reload: `docker compose down -v && docker compose up --build -d --wait`.
Stop: `docker compose down`.

**Port already in use** (8080 web, 3000 API, 5432 Postgres)? Override any of them:
`WEB_PORT=8090 API_PORT=3010 POSTGRES_PORT=5433 docker compose up --build -d --wait`.

API: http://localhost:8080/api/v1 — e.g. `curl 'localhost:8080/api/v1/schedule?date=2026-03-04'`.

### Quick check (for reviewers and AI agents)

Run after `docker compose up`; each line should print what the comment says.

```bash
curl -s localhost:8080/api/health/ready                         # {"status":"ok","checks":{"database":"ok"}}
docker compose logs api | grep -i "seed"                        # first start: Seeded 3 tutors, 6 rooms, 6 students, 33 lessons from 34 export rows
                                                                #  later starts: Lessons already present, skipping seed
curl -s 'localhost:8080/api/v1/schedule?date=2026-03-04' | grep -o '"sourceRef":"[^"]*"'
#   L007, L008, L009+L010, L011, L012   (the exam pair is one lesson)
curl -s -X POST localhost:8080/api/v1/lessons -H 'content-type: application/json' -d '{}' | head -c 80
#   {"error":{"code":"VALIDATION_ERROR",...
```

Full test suite (needs Node 24, starts its own Postgres in Docker): `npm ci && make test`.
Browser tests: `make setup && make up && make e2e`. Everything at once: `make verify`.
This was checked from a fresh clone with no `.env` before submitting.

## What I saw

On a fresh `docker compose up`, the API log prints the seed's audit of the old spreadsheet:

```
Seeded 3 tutors, 6 rooms, 6 students, 33 lessons from 34 export rows
Rows that broke a centre rule (6):
  L008      EXEMPT  Le Minh Chau already has a lesson 09:00–10:00 (R3, Le Thu) [clashes with L007]
  L022      FLAGGED Same student with the same tutor twice this day (L021) — check it is not a duplicate entry
  L025      FLAGGED Same student with the same tutor twice this day (L018) — check it is not a duplicate entry
  L027      FLAGGED Ngoc Anh already has 6 lessons on 2026-03-06 (limit 6)
  L032      EXEMPT  The centre is closed on Mondays
  L034      EXEMPT  Ngoc Anh is already teaching 09:00–10:00 in R1 [clashes with L033]
Cancellations (2) — slot freed; billing not modelled:
  L005      cancelled 5h45 before start · free (≥ 4 h before) · after cut-off · "family cancelled"
  L017      cancelled 1h20 before start · inside 4 h (late) · after cut-off · "tutor sick"
```

34 rows → 33 lessons because L009 + L010 (the exam pair) become one lesson with two students.
`EXEMPT` rows cannot coexist with another row, so they are kept as history but do not block their
slot in the database; `FLAGGED` rows stay under every rule. Booking against the seeded week:

```
POST /api/v1/lessons  Pham Duc · R2 · Tran Bao Long · Sat 7 Mar 10:00 · 60
409 {"code":"CONFLICT","details":[{"rule":"STUDENT_BUSY",
     "message":"Tran Bao Long already has a lesson 09:00–10:30 (R3, Le Thu)", ...}]}

POST /api/v1/lessons  … Mon 9 Mar 21:00 · 60
409 details: CLOSED_DAY "The centre is closed on Mondays"
             OUTSIDE_HOURS "Lessons run between 09:00 and 21:30; this one is 21:00–22:00"
```

Tests on that run: 26 API unit, 24 API integration (real Postgres), 19 web, 7 Playwright e2e — all
green, and the e2e suite passes a second time on the same database.

## Try it

| Do | Expect |
|---|---|
| Open `/?date=2026-03-04` | L008 flagged: "Le Minh Chau already has a lesson 09:00–10:00 (R3, Le Thu) [clashes with L007]"; R1 11:00 is one exam-pair lesson with two students |
| Open `/?date=2026-03-06` | Friday is *final*; L027 flagged as Ngoc Anh's 7th lesson |
| `/?date=2026-03-07` → Book: Pham Duc, R2, Tran Bao Long, 10:00, 60 min | Refused: "Tran Bao Long already has a lesson 09:00–10:30 (R3, Le Thu)" |
| Same at 13:00 | Booked |
| `/?date=2026-03-06` → Move Vu Ha My 09:00 R1 → 14:30 R3, reason "family asked" | Saved and marked "Changed after cut-off — was 09:00 R1" |
| Book anything on Mon 9 Mar, or at 21:00 for 60 min | Refused: closed / outside hours |

## Development and tests

Requirements: Node.js 24 (`nvm use`), Docker.

```bash
make setup     # npm ci + .env
make dev       # Postgres in Docker; API :3000 and Web :5173 with hot reload
make test      # unit + integration (real Postgres) + web tests
make e2e       # Playwright against the running stack (make up first)
make verify    # lint + typecheck + tests + Docker build + e2e
make db-reset  # fresh local DB, migrate, seed
```

| Level | What it proves |
|---|---|
| Unit — `scheduling.rules.test.ts`, `scheduling.service.test.ts` | every rule and message; cut-off maths; moves record before/after; tutor locks |
| Integration — `scheduling.routes.int.test.ts` (real Postgres) | API contract and status codes; **the database itself refuses** overlapping rooms, tutors and students and Monday lessons when the application is bypassed; the rule constraints still exist |
| Web — `apps/web/src/features/schedule/*.test.tsx` | day view, refusal messages, booking request |
| E2E — `e2e/tests/*.spec.ts` | the three acceptance flows in a real browser against Docker |

## Layout

```
apps/api/prisma/                 schema.prisma, migrations/ (hand-written rule constraints), seed.ts, seed-data/
apps/api/src/modules/scheduling  rules (pure) → service → repository → routes
apps/api/src/modules/directory   tutors, rooms, students (reference lists)
apps/web/src/features/schedule   time-grid day board, book sheet, move popover
packages/shared/src/scheduling.ts  Zod contract + centre rules shared by API and web
docs/                            ARCHITECTURE, adr/, BRIEF, PROGRESS
```

Conventions for contributors and coding agents: [AGENTS.md](AGENTS.md). Architecture:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisions with alternatives: [docs/adr/](docs/adr).

## Architecture and key decisions

```mermaid
flowchart LR
  mai([Mai · receptionist]) --> web[Web · React SPA on nginx]
  web -->|/api/v1 JSON| api[API · Express modular monolith]
  api -->|Prisma + typed raw SQL| db[(PostgreSQL 17 · btree_gist)]
```

| Decision | Why | Trade-off |
|---|---|---|
| Clashes (room, tutor, student) are Postgres **exclusion constraints**, not only app checks ([ADR-0001](docs/adr/0001-conflicts-enforced-by-postgres.md)) | "If the system allows it, the system is broken": must hold under concurrency and for any future code path | Postgres-specific; hand-written SQL Prisma does not model |
| Exam pair = **one lesson with two seats** | keeps "a room holds one lesson at a time" absolute while allowing Mai's deliberate pairs | one family of a pair cannot cancel alone yet |
| Current-state row + **append-only change log** ([ADR-0002](docs/adr/0002-changes-as-append-only-history.md)) | a post-cut-off move is visible as "was → now", never a silent overwrite | two writes per change (one transaction) |
| Seed keeps history **as it happened** and flags rule breaks ([ADR-0003](docs/adr/0003-seed-keeps-history-and-flags-violations.md)) | the export is evidence; rewriting it would hide the problem | a narrow `exempt_from_rules` escape hatch, CHECK-guarded |
| No `PUT /lessons/:id`; a move is a named action with a reason | full replace is exactly how the spreadsheet loses information | — |

Security: Zod on every input, helmet + CSP, CORS allowlist, 100 kb body limit, rate limit, error
envelope without internals, non-root containers, no secrets in git; no auth (internal tool, documented
gap). Measured results: [docs/SECURITY.md](docs/SECURITY.md).

## What's next

1. **Cancel / no-show with the 4-hour rule** — Mai's worst daily pain; the model already supports it.
2. **Tutor notifications from the change log** — ends "which message is real?".
3. **Resolve flagged history with the owner**, then remove the exemption escape hatch.
4. Login, week view.

Weaknesses I know about are listed honestly at the end of [DECISIONS.md](DECISIONS.md).

## How this was built

- **Time:** within the 2.5-hour box (09:41–12:11 on the day), reading included; the history shows the
  order of work.
- **AI:** Claude Code throughout, with a structured delivery workflow (brief → shape → build →
  independent review), plus DeepSeek for a second opinion on the brief. The repository starter
  (Express/Prisma/React skeleton, Docker, Makefile, lint/test setup — first commit) was prepared before
  the assessment; everything after it was written for this brief. I made the product and design
  decisions and reviewed the diffs. Details in [DECISIONS.md](DECISIONS.md) §4.

