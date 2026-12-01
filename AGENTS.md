# AGENTS.md — Engineering Conventions

Single source of truth for every contributor: human engineers and coding agents
(Claude Code, Codex, Cursor, Copilot, Gemini…). If a rule here conflicts with habit, this
file wins. If the code and this file disagree, fix one of them in the same commit.

## 1. Stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 24 LTS (`.nvmrc`), TypeScript strict, ESM, npm workspaces |
| API | Express 5, Zod validation, Prisma ORM, PostgreSQL 17, pino logging |
| Web | React 19, Vite, React Router, TanStack Query, Tailwind CSS v4 |
| Contract | `packages/shared` — Zod schemas + inferred types used by API **and** Web |
| Tests | Vitest (unit, integration, web), Supertest, Testing Library, Playwright (e2e) |
| Quality | Biome (lint + format), TypeScript `--noEmit`, husky + lint-staged, commitlint |
| Runtime infra | Docker multi-stage images, Docker Compose (postgres default; `mongo`, `redis` profiles) |

Add a dependency only when it removes real work; note why in the commit body.

## 2. Repository layout

```
apps/api/src/
  app.ts                      express app factory (no listen) — imported by tests
  server.ts                   listen + graceful shutdown
  config.ts                   env parsed with Zod; app fails fast on bad config
  lib/                        logger, errors, db (prisma), events (domain event bus), http helpers
  modules/<feature>/
    <feature>.routes.ts       HTTP only: validate input → call service → shape response
    <feature>.service.ts      business rules; no req/res, no Prisma calls
    <feature>.repository.ts   data access only (Prisma)
    <feature>.service.test.ts       unit tests (fake repository)
    <feature>.routes.int.test.ts    integration tests (Supertest + real test DB)
apps/api/prisma/              schema.prisma, migrations/, seed.ts
apps/web/src/
  app/                        router, providers, layout shell
  components/ui/              shared primitives (Button, Input, Field, Card, EmptyState, ErrorState, Spinner)
  features/<feature>/         api.ts (query/mutation hooks), <Feature>Page.tsx, components/, *.test.tsx
  lib/api-client.ts           fetch wrapper → typed data or ApiError
packages/shared/src/          <feature>.ts (schemas/types), errors.ts (error codes), index.ts
e2e/tests/<feature>.spec.ts   Playwright, one spec per feature, mirrors its acceptance steps
docs/                         BRIEF, ARCHITECTURE, features.json, PROGRESS, adr/, DEMO
```

Module boundaries (modular monolith): a module never imports another module's repository.
Cross-module calls go through the other module's service, or through a domain event on
`lib/events.ts` when the caller does not need an answer.

## 3. Naming

- Files: `kebab-case.ts`; React components `PascalCase.tsx`; role suffixes as in §2.
- Code: `camelCase` variables/functions, `PascalCase` types/components, `UPPER_SNAKE` constants.
- Tests: `*.test.ts(x)` unit/web, `*.int.test.ts` integration, `*.spec.ts` e2e.
  Test names read as behavior: `it("rejects a title longer than 120 chars")`.
- DB: tables `snake_case` plural (`@@map`), columns `snake_case` (`@map`), UUID primary keys,
  `created_at` / `updated_at` on every table.
- HTTP: `/api/v1/<plural-kebab-nouns>`, JSON bodies `camelCase`, timestamps ISO-8601 UTC.
- Error codes: `UPPER_SNAKE` from `packages/shared/src/errors.ts`.

## 4. API contract

- Single item `200 { data }`; created `201 { data }`; deleted `204`.
- List `200 { data: [], page, limit, total }` with `?page=1&limit=20` (limit max 100).
- Error (every non-2xx) `{ error: { code, message, details?, requestId } }`.

| Status | code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | malformed JSON / unparsable request |
| 401 / 403 | `UNAUTHORIZED` / `FORBIDDEN` | auth missing / not allowed |
| 404 | `NOT_FOUND` | resource does not exist, is not yours, or the id is malformed |
| 409 | `CONFLICT` | duplicate or invalid state transition |
| 413 | `PAYLOAD_TOO_LARGE` | body over 100kb |
| 422 | `VALIDATION_ERROR` | schema failure; `details` = field issues |
| 429 | `RATE_LIMITED` | rate limit hit |
| 500 | `INTERNAL_ERROR` | anything unexpected; never leak stack/SQL |
| 503 | `SERVICE_UNAVAILABLE` | a dependency (DB) is down — readiness check |

Schemas live in `packages/shared`; the API validates with them and the Web reuses them for
forms and response typing. Change a contract = change the shared schema first.

## 5. Delivery workflow (vertical slices)

Work one feature at a time from `docs/features.json`, highest priority first, end to end:

1. Contract — confirm acceptance criteria + test steps in `features.json` before coding.
2. Shared schema → 3. DB migration → 4. repository/service + unit tests →
5. routes + integration tests → 6. UI (loading / empty / error / success states) + web test →
7. e2e spec from the acceptance steps → 8. run it for real (browser) →
9. set `"passes": true`, append `docs/PROGRESS.md`, commit.

Never start the next feature while the current one is red. Never build all tables, then all
endpoints, then all screens.

## 6. Definition of Done (per feature)

- [ ] Acceptance criteria met in the running app (`docker compose up`), checked as a user
- [ ] Unit + integration + web + e2e tests for it pass; `npm run verify` green
- [ ] Inputs validated by shared schema; errors follow §4
- [ ] UI handles loading, empty, error, success; labels on inputs; keyboard usable
- [ ] No secrets, no `console.log`, no dead code, no TODO without a `docs/PROGRESS.md` entry
- [ ] `features.json` + `PROGRESS.md` updated; Conventional Commit made

## 7. Testing rules

- Test behavior through public interfaces, not private details.
- Service rules → unit tests with a fake repository. Endpoints → integration tests against
  the real Postgres test DB (`app_test`): happy path + validation + not-found/conflict.
- Every feature's acceptance steps → one Playwright spec.
- **Never delete, skip, or weaken a test to make it pass.** Fix the code, or record a
  decision in `docs/PROGRESS.md` and ask.

## 8. Security rules

Backend: validate every input with Zod at the route; Prisma only (no string-built SQL);
helmet headers; CORS allowlist from `CORS_ORIGINS`; body limit 100kb; rate limit on
`/api`; UUIDs (no enumerable ids); check ownership on every by-id access once auth exists;
errors never expose internals; logs never contain secrets, tokens, passwords or PII
(transcripts, audio, emails).

Frontend: no `dangerouslySetInnerHTML`; nothing secret in `VITE_*` vars (they ship to the
browser); show generic error text, details go to the console only in dev; no tokens in
`localStorage` once auth exists (httpOnly cookie).

AI/LLM features: provider keys server-side only; treat model output as untrusted input
(validate, never execute or render as HTML); keep system and user content separated;
wrap providers behind an interface with a fake for tests.

Secrets: only in `.env` (git-ignored); `.env.example` lists every variable with a safe default.

## 9. Commands (identical for every contributor)

| Command | Does |
|---|---|
| `make up` | build + start the full stack in Docker → http://localhost:8080 |
| `make dev` | Postgres in Docker, API + Web on host with hot reload (web :5173, api :3000) |
| `make test` | unit + integration + web tests |
| `make e2e` | Playwright against the running stack |
| `make verify` | lint + typecheck + test + docker build + e2e — must pass before handoff |
| `make fix` | Biome auto-fix |
| `make db-migrate name=<x>` / `make db-reset` | new migration / recreate local DB volume + migrate + seed |

npm script names (root): `dev, build, lint, fix, typecheck, test, test:unit, test:int,
test:web, e2e, verify`.

## 10. Scale seams — fast now, cheap to change later

Ship the simplest thing that works, but never close these doors (each costs minutes now
and saves a rewrite later). Anything bigger goes in ARCHITECTURE §7 "Next step at scale",
not in code.

| Seam | Rule now | Opens the way to |
|---|---|---|
| Stateless API | no in-memory session/state; config only from env | horizontal scaling behind a load balancer |
| Module boundaries | service/event calls only across modules (§2) | extracting a module into a service |
| Domain events | side effects via `lib/events.ts` | swapping in a real bus/queue (SQS, Redis, Kafka) |
| Contract | shared Zod schemas, versioned `/api/v1` | new clients, OpenAPI, non-breaking evolution |
| Data | migrations only, indexes for every filter/sort, paginated lists | read replicas, partitioning, large tables |
| External providers | behind an interface with a fake | switching vendors (LLM, STT, payments) |
| Runtime | 12-factor: env config, logs to stdout with request id, health endpoints, one image per app | containers on ECS/Kubernetes, tracing, autoscaling |

## 11. Git

Conventional Commits: `feat(notes): create and list notes`, `fix(api): …`, `test(web): …`,
`docs: …`, `chore: …`. One feature per commit where possible; body says what and why.
Never `--no-verify`, never commit `.env`, never rewrite pushed history.
