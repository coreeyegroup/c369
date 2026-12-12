# Changelog

One entry per release, newest first. Heading: `## [x.y.z] · YYYY-MM-DD · Agent: <name>`. Each entry is the hand-over
note for the next agent or person: what changed, decisions (DEC), what was verified and what was not, what is next.
Rules: `AGENTS.md`.

## [0.1.0] · 2026-12-12 · Agent: Claude
- **Repository foundation** (build plan Phase 1, first slice): npm workspaces with `apps/web` (Next.js 16, React 19),
  `apps/api` (NestJS 12), `packages/contracts` (zod schemas shared by both), `db/migrations` (plain SQL). Node.js
  26 LTS pinned in `.node-version` (DEC-1, DEC-4).
- **API:** `GET /api/health` (liveness, version, commit) and `GET /api/ready` (database reachable, no pending or edited
  migrations; 503 otherwise). Request ids (`x-request-id`) and one JSON log line per request, without bodies or query
  strings. Listens on 127.0.0.1 only.
- **Database:** forward-only migration runner (one transaction per file, advisory lock against concurrent deploys,
  refuses to run when an applied file was edited). `0001_foundation`: append-only `audit_event` table and the
  reusable `forbid_update_delete()` guard for later ledger tables (DEC-3).
- **Web:** status home page (web, API, database and schema state) and `/healthz`; marked `noindex` until the pilot.
- **Server scripts** for Ubuntu: `server-install.sh` (one-time, idempotent: packages, pinned Node, PostgreSQL re-use,
  Caddy re-use, `c369` system user, database and password, settings, systemd units, Caddy site with HTTPS),
  `server-deploy.sh` (release folders, database backup, migrations, atomic switch, health check, automatic rollback),
  `server-rollback.sh`, `server-status.sh`. The Caddy site goes between marker lines so other sites in the shared
  Caddyfile are not touched; every change is validated and restored on failure (DEC-2, DEC-5, DEC-6, DEC-7).
- **Multi-agent versioning:** `AGENTS.md` (read by Codex and Claude Code; `CLAUDE.md` imports it), branch naming
  `<agent>/<topic>`, Conventional Commits with an `Agent:` trailer, one version everywhere (`npm run version:set`),
  `npm run release:check` (versions, changelog, migration numbering and immutability, unique DEC ids), PR template,
  CI (typecheck, tests with PostgreSQL, build, smoke test, shellcheck, release check) and automatic `v<version>` tags
  (DEC-8).
- **Docs:** `README.md`, `docs/DEPLOY.md` (server runbook), `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`,
  `docs/progress.md`; the specs are copied into `docs/specs/` so every agent reads the same design.
- Verified: see `docs/progress.md` (tests, build, smoke test, and a simulated server run of install → deploy →
  redeploy → failed deploy with automatic rollback → manual rollback).
- Not verified: the scripts on the real server (core-node) and the public HTTPS certificate for c369.coreeye.in;
  the first real run is the owner's (commands in `docs/DEPLOY.md`).
- Next: Phase 1 remainder: sign-in, sessions, roles and record authorization; browser smoke test (Playwright);
  seeded demo roles; separate test/staging data. Phase 0 business decisions stay with the owner.
