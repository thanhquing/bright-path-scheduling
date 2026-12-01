# Code tour

How each feature works, end to end, for the next engineer (or agent) who picks this up.
One section per feature, added when the feature ships. Paths are clickable from the repo root.

## How to read the codebase

1. `AGENTS.md` — conventions and layout.
2. `docs/ARCHITECTURE.md` — the big picture: modules, data model, API.
3. Pick a feature below and follow its request flow file by file.

## <F-00> <feature title>

**User story:** <as a …, I want …, so that …>

**Request flow**

| Step | Where | What happens |
|---|---|---|
| 1 | `apps/web/src/features/<f>/<F>Page.tsx:<line>` | user submits the form; shared schema validates |
| 2 | `apps/web/src/features/<f>/api.ts:<line>` | mutation calls `POST /api/v1/<resource>` |
| 3 | `apps/api/src/modules/<f>/<f>.routes.ts:<line>` | Zod validates the body → service |
| 4 | `apps/api/src/modules/<f>/<f>.service.ts:<line>` | business rule …; emits `<event>` |
| 5 | `apps/api/src/modules/<f>/<f>.repository.ts:<line>` | Prisma insert into `<table>` |
| 6 | back in the web | query invalidated → list refetches → success state |

**Key decisions:** <why it is built this way; link ADRs>

**Proven by:** `<unit test>`, `<integration test>`, `e2e/tests/<f>.spec.ts`
