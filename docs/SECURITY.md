# Security

## Threat model

| Asset | Trust boundary | Threat | Mitigation | Status |
|---|---|---|---|---|
| User data in PostgreSQL | API ↔ DB | Injection | Prisma parameterized queries, Zod validation | done |
| API | Browser ↔ API | Abuse / brute force | Rate limit on `/api`, body limit 100kb | done |
| Web | Browser | XSS / clickjacking | React escaping, CSP, `frame-ancestors 'none'` | done |
| Secrets | Repo ↔ runtime | Leak in git or image | `.env` git-ignored, env injected at runtime | done |
| Schedule integrity | API ↔ DB | Double booking via race or a new write path | exclusion constraints + CHECKs in Postgres (ADR-0001) | planned |
| Rule exemption | API ↔ DB | Client sets `exempt_from_rules` to bypass rules | not in any request schema; CHECK requires `import_issue`; only the seed sets it | planned |
| Change history | API ↔ DB | Silent overwrite of what a tutor was told | no PUT/DELETE; moves append `lesson_changes` in the same transaction (ADR-0002) | planned |
| Student/family PII (names) | API → logs | Names leak into logs | pino logs ids + rule codes only, never request bodies | planned |
| Internal tool, no auth | Network ↔ API | Anyone on the network can book | documented gap; run behind the centre's network/VPN; SSO next | accepted |

## Checks run

| Check | Command | Result |
|---|---|---|
| Dependency audit | `npm audit --omit=dev --audit-level=high` | |
| Secret scan (files + history) | see fde-security | |
| Security headers | `curl -sI localhost:8080` | |
| CORS deny unknown origin | `curl -sI -H 'Origin: https://evil.example' localhost:3000/api/health/live` | |
| Error envelope, no internals | malformed JSON / oversize / unknown id | |
| Containers run as non-root | `docker compose exec api id -u` | |

## Known gaps & next steps

| Gap | Risk | Next step |
|---|---|---|
| No authentication (out of scope) | anyone with network access can use the API | OIDC / session cookies, ownership checks |
