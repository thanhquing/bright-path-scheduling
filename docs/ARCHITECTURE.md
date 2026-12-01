# Architecture

> Kept true to the code. If the code changes a contract, update this file in the same commit.

## 1. Scope — story map

| Activity → | <activity 1> | <activity 2> | <activity 3> |
|---|---|---|---|
| **Slice 0 — walking skeleton** | | | |
| **Slice 1 — MVP** | | | |
| **Slice 2** | | | |
| **Out of scope** | | | |

Features and acceptance criteria: [`features.json`](features.json).

## 2. System context and containers (C4 L1–L2)

```mermaid
flowchart LR
  user([User]) -->|HTTPS| web[Web · React SPA served by nginx]
  web -->|/api/v1 JSON| api[API · Express modular monolith]
  api -->|Prisma| db[(PostgreSQL)]
```

## 3. Modules and events

| Module | Owns | Publishes | Consumes |
|---|---|---|---|
| | | | |

Modules talk through services or domain events (`lib/events.ts`), never through another
module's repository.

## 4. Domain model

```mermaid
erDiagram
  EXAMPLE {
    uuid id PK
    string name
    timestamptz created_at
  }
```

| Entity | Invariants / rules |
|---|---|
| | |

## 5. API contract

Conventions: AGENTS.md §4 (envelopes, pagination, error codes).

| Method | Path | Request | Response | Errors | Feature |
|---|---|---|---|---|---|
| GET | `/api/health/ready` | — | `{ status }` | 503 | infra |

## 6. UI

| Screen | Route | Purpose | States |
|---|---|---|---|
| | | | loading · empty · error · success |

## 7. Non-functional requirements

| NFR | Target | How it is met now | Next step at scale |
|---|---|---|---|
| Latency | p95 < 300 ms for API reads | indexed queries, pagination | caching, read replicas |
| Availability | single node (demo) | healthchecks, restart policy | multi-AZ, rolling deploys |
| Security | OWASP basics | see [SECURITY.md](SECURITY.md) | auth, WAF, audit log |
| Observability | request-id structured logs | pino JSON logs | OpenTelemetry traces, alerts |

## 8. Deployment view

Now: `docker compose` (web nginx → api → postgres), one command, see README.

Production target: <e.g. AWS ECS Fargate (web + api) behind an ALB, RDS PostgreSQL, Secrets
Manager, CloudWatch; CI (GitHub Actions) builds images → ECR → deploy with migrations as a
one-off task.>

## 9. Decisions

| ADR | Decision | Status |
|---|---|---|
| [0001](adr/0001-<slug>.md) | | Accepted |

## 10. Known limitations

| Limitation | Impact | Next step |
|---|---|---|
| | | |
