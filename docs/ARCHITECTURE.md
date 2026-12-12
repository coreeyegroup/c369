# Architecture (foundation)

```
Browser ──HTTPS──▶ Caddy (443, certificates) ──┬─ /api/*  ──▶ c369-api  127.0.0.1:4100  (NestJS) ──▶ PostgreSQL
                                               └─ else    ──▶ c369-web  127.0.0.1:3100  (Next.js) ──(server-side)──▶ API
```

| Folder | What goes there |
|---|---|
| `apps/api/src/<module>/` | One NestJS module per business area from blueprint §6: identity, catalog, commerce, payments, attribution, compensation, ledger, support. Controllers stay thin; rules live in plain functions that tests call directly. |
| `apps/api/src/db/` | Pool, migration runner. |
| `apps/web/app/` | Next.js App Router: public storefront, then role workspaces (`/member`, `/freelancer`, `/ops`, `/finance`). |
| `packages/contracts/` | zod schemas for every API payload, used by both sides. |
| `db/migrations/` | Numbered SQL files. Never edited after merge. |
| `scripts/` | Server scripts (`server-*.sh`), release tools, smoke test. |
| `deploy/` | Caddy site and systemd unit templates. |

Principles: money as integer paise; UTC storage; append-only journals (`forbid_update_delete()` guard from
`0001_foundation`); idempotency keys on every external event; background work through a PostgreSQL outbox before any
queue product; providers behind adapters; configuration from environment variables.

Health: `GET /api/health` (process alive), `GET /api/ready` (database and migrations; 503 when not ready),
`GET /healthz` (web alive). The deploy requires all three, with the new commit, before it keeps a release.
