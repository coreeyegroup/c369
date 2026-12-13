# Changelog

One entry per release, newest first. Heading: `## [x.y.z] · YYYY-MM-DD · Agent: <name>`. Each entry is the hand-over
note for the next agent or person: what changed, decisions (DEC), what was verified and what was not, what is next.
Rules: `AGENTS.md`.

## [0.3.0] · 2026-12-13 · Agent: Claude
- **Three dashboards as the owner defined them** (owner, 13 Dec: "1. developer login: super admin … 2. admin login:
  with control login (office staff) 3. member login: website login page, member login page"):
  - **Developer** (`/developer`, sign-in `/developer/sign-in`): system status (web, API, database, schema), links to every
    dashboard and sign-in page, every account and role including Admin and Developer, the audit log, and planned panels
    (staff MFA, background jobs, backups).
  - **Admin** (`/admin`, sign-in `/admin/sign-in`): office staff controls. Create accounts (one-time password shown once to
    hand over), give and remove roles, disable and enable accounts, find accounts, audit log (latest 50, IST times),
    role catalogue; planned panels for travel operations (Phase 2–3), Commission Control Center (5), approval queue
    (5–6), finance (6) and grievance cases (4–6).
  - **Member** (`/member`, sign-in `/member/sign-in`, separate from the website sign-in `/sign-in`): status plus every
    Member workspace panel from the blueprint (enrolment and agreement, approved offers, link and code, attributed
    bookings, earnings, adjustments, payout statements, disputes) with the phase that brings each; the retail-only
    earnings rule is stated on the page.
  - Customer and Freelancer dashboards are kept (`/customer`, `/freelancer`) with their blueprint panels; `/dashboard`
    lists the dashboards an account can open. Each sign-in page refuses accounts without that dashboard's role.
- **Developer role above Admin** (migration `0003_developer_role`, DEC-13): only a Developer, or the server command line,
  grants or removes Admin and Developer and changes an Admin's or Developer's account. Office admins manage everyone
  else. Nobody changes their own roles; the last active Admin and the last active Developer cannot be removed or
  disabled. Developers may open every dashboard (as a preview when they lack the role); Admins every one but Developer.
- **API:** `POST /api/admin/accounts` (create with roles and a reason; returns the one-time password once),
  `GET /api/admin/audit?limit=&before=` (Developer, Admin, Auditor, Compliance).
- **Tests:** 34 API tests (7 new: concurrent last-Developer changes, server-side search and summary, unknown role codes; create with one-time password, audit log access and paging, the Developer/Admin
  hierarchy, last Developer), 8 browser tests on desktop and mobile (new: Developer creates an Admin and a Member from the
  website, each signs in on their own page and lands on their dashboard, Admin cannot change the Developer or grant
  Admin, Member and Customer get 404 on staff pages, a Customer is refused on the Member sign-in page).
- **Review fixes (Codex):** changes that could remove the last active Admin or Developer are serialised with a
  transaction lock (test: two Developers disabling, then revoking, each other at once leaves one active; it fails without
  the lock); account search runs on the server across every account (`GET /api/admin/accounts?q=&limit=`) and the
  dashboard counts come from `GET /api/admin/accounts/summary`, so nothing is hidden past the newest 200; screens skip
  role codes they do not know, so future rollbacks stay usable. Rolling back to 0.2.0 needs the Developer role removed
  first (docs/DEPLOY.md, "Roll back").
- Not done yet: MFA for staff roles (next), "view as" another account (proposal below), live data in later-phase panels.
- Proposal (not built): read-only, audited "view as" for Developers to see exactly what one account sees; Phase 1 or 2.

## [0.2.0] · 2026-12-13 · Agent: Claude
- **Sign-in, sessions and roles** (build plan Phase 1). Migration `0002_identity`: `role` (12 roles: the Phase 1 list
  plus supplier operator, compliance and administrator from the original brief), `app_user`, `user_role`,
  `user_session`. Passwords use scrypt (N=2^17, r=8, p=1, Node's built-in crypto); sessions are random 256-bit tokens
  in an HttpOnly, SameSite=Lax cookie (Secure in production), and only their SHA-256 is stored. Sessions end after
  12 hours idle or 7 days; sign-out and disabling an account end them at once (DEC-10).
- **API:** `POST /api/auth/register` (always Customer only), `/login`, `/logout`, `GET /api/auth/me`, `GET /api/roles`,
  `GET /api/accounts/:id`, `GET /api/admin/accounts`, `POST|DELETE /api/admin/accounts/:id/roles`,
  `POST /api/admin/accounts/:id/status`. Every route is denied unless it is public or the caller is signed in with a
  required role (global guard). Another person's record answers 404, like a missing one (DEC-11). One generic answer
  for a wrong password or unknown email; five failures lock the account for 15 minutes. Administrators cannot change
  their own roles or status, the last administrator cannot lose the role, and every grant, revoke, status change and
  sign-in is audited with its reason in the same transaction. Cross-site POSTs are refused by an Origin check.
- **Server:** `bash scripts/server-admin.sh` creates the first administrator (password generated and shown once),
  lists accounts, grants and revokes roles, resets passwords and disables accounts. `seed-demo` creates one demo
  account per role outside production.
- **Web:** sign-in, register and account pages with loading and error states, keyboard use and mobile layout; the
  header shows who is signed in. In development `/api/*` is proxied to the API so the browser sees one origin.
- **Review fixes:** sign-in re-checks the password hash under a row lock before creating the session, so a reset or disable that lands mid-sign-in wins; the post-sign-in redirect only accepts same-site paths (`safeNext`, unit-tested, plus a browser test with `?next=/\evil.example`).
- **Tests:** 27 API tests (15 new: register, lockout, sign-out replay, cross-account 404, role checks, grant/revoke
  audit, self-grant refusal, last admin, disable, idle expiry, cross-site POST) and a Playwright browser test on
  desktop and mobile (register → account → sign out → refused → wrong password → sign in), now in CI.
- Not done yet (next): MFA for privileged roles, which the build plan requires before production use of staff
  roles; password change and reset by email (needs an email provider adapter); per-IP rate limiting at Caddy.
- Housekeeping: `apps/api/dist-test/` (compiled tests) was committed by mistake in 0.1.0; removed and ignored.
- Not verified: the real server; run the update commands in `docs/DEPLOY.md`.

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
