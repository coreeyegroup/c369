# c369 · Connect369

Online platform for domestic and international tour packages (later products and services), with Customer checkout,
Member retail-sale commissions and Freelancer work fees on one auditable ledger. Design: `docs/specs/`. Status:
`docs/progress.md`. Rules for every agent and person: **`AGENTS.md`**.

| Part | Technology | Folder |
|---|---|---|
| Web (storefront, workspaces) | Next.js 16, React 19, TypeScript | `apps/web` |
| API and workers | NestJS 12, TypeScript | `apps/api` |
| Shared payload schemas | zod | `packages/contracts` |
| Database | PostgreSQL (16+), plain SQL migrations | `db/migrations` |
| HTTPS and routing | Caddy | `deploy/Caddyfile` |
| Server | Ubuntu, systemd | `scripts/server-*.sh`, `deploy/systemd` |

## Run it locally

Needs Node.js 26 (`.node-version`) and PostgreSQL 16 or newer.

```
# once: database user and two databases (one is wiped by the tests)
sudo -u postgres psql -c "CREATE ROLE c369 LOGIN PASSWORD 'c369'"
sudo -u postgres createdb -O c369 c369 && sudo -u postgres createdb -O c369 c369_test
cp .env.example .env

npm ci
npm run build          # contracts, API, web
npm run db:migrate     # apply db/migrations
npm run dev            # API on :4100 (restarts on change), web on :3100
```

Open http://localhost:3100. Checks: `npm run typecheck`, `npm test` (set `TEST_DATABASE_URL` for the database tests,
as in `.env.example`), `npm run smoke` (against running services), `npm run release:check`.

## Server

Operator guide (step by step, for the owner and staff): `docs/OPERATOR-GUIDE.md`. Runbook: `docs/DEPLOY.md`. Update the live site:

```
cd ~/c369 && git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh
```

## Working on it (Claude Code, Codex, people)

Branch `<agent>/<topic>` from the latest `main` → build with tests → merge main again → `npm run version:set -- minor`
(or `patch`) → CHANGELOG entry naming the agent → `npm run release:check -- --base origin/main` → pull request →
merge when CI is green → CI tags `v<version>` → owner deploys. Details: `AGENTS.md`.
