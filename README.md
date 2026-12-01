# <Project name>

<One or two sentences: the problem this solves and for whom.>

## Quick start (Docker only)

Requirements: Docker Desktop (or Docker Engine + Compose v2).

```bash
cp .env.example .env        # optional — every variable has a safe default
docker compose up --build   # first build ≈ 1 min
```

Open **http://localhost:8080**. The API is at http://localhost:8080/api/v1 (and directly on
http://localhost:3000). Stop with `Ctrl+C`, or `docker compose down` (add `-v` to wipe data).

Ports already in use? Set `WEB_PORT`, `API_PORT` or `POSTGRES_PORT` in `.env`.

## What it does

<Short walkthrough of the main flow, matching docs/DEMO.md.>

## Development

Requirements: Node.js 24 (`nvm use`), Docker.

```bash
make setup     # npm ci + .env
make dev       # Postgres in Docker; API :3000 and Web :5173 with hot reload
make test      # unit + integration (real Postgres) + web tests
make e2e       # Playwright against the running stack (make up first)
make verify    # lint + typecheck + tests + Docker build + e2e — run before handing off
make help      # every command
```

## Architecture

```mermaid
flowchart LR
  user([User]) --> web[Web · React SPA on nginx]
  web -->|/api/v1| api[API · Express modular monolith]
  api -->|Prisma| db[(PostgreSQL)]
```

- **Web:** React 19, Vite, React Router, TanStack Query, Tailwind CSS.
- **API:** Express 5, Zod validation, Prisma, pino structured logs with request ids.
- **Contract:** `packages/shared` holds the Zod schemas used by both the API and the Web.
- **Quality:** Biome, strict TypeScript, Vitest, Supertest, Testing Library, Playwright,
  husky + commitlint, GitHub Actions CI.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · decisions: [docs/adr/](docs/adr) ·
code walkthrough: [docs/CODE-TOUR.md](docs/CODE-TOUR.md) · security:
[docs/SECURITY.md](docs/SECURITY.md) · conventions for contributors and coding agents:
[AGENTS.md](AGENTS.md).

## Key decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| <decision> | <reason> | <what we give up> |

## Testing

<What is covered at each level, with counts, and how to run it.>

## What's next

1. <next step and why it matters>

## How this was built

<Honest note on time spent and AI usage.>
