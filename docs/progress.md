# Progress and hand-over

Status ladder per capability: `designed → implemented → verified (sandbox) → approved → assigned → active`.
Never report a higher step than the evidence shows.

## Current: v0.1.0 · Phase 1 (engineering foundation), first slice

| Build-plan item (Phase 1) | Status | Evidence |
|---|---|---|
| Workspace: apps/web, apps/api, packages/contracts, migrations, tests | implemented, verified locally | `npm run build`, `npm test` |
| Health/readiness, PostgreSQL connection, migrations, logs with request ids | implemented, verified locally | `apps/api/test/*.test.ts` (12 tests, real PostgreSQL 16) |
| Seeded demo roles | not started | |
| Sign-in, sessions, roles, record authorization, MFA for privileged roles | not started | |
| CI: type checks, unit + PostgreSQL integration tests, build, smoke | implemented | `.github/workflows/ci.yml` (browser smoke with Playwright: not started) |
| Separate local / test / staging / production data and credentials | partly: local + test databases; production on server | staging not set up |
| Storage adapter for private documents | not started | |
| Docs: local run, decisions, first schema; empty-database dry run | implemented | README, DECISIONS, `0001_foundation`, migration tests on an empty database |
| Server install / deploy / rollback | implemented, verified in a simulated server | real server run pending (owner) |

Phase 0 (business decisions: sample offers, margin sheets, roles, legal and financial register) is owned by the
business and is not started in this repository. Open decisions: `docs/specs/Connect369-Working-Instructions.md` §7.

## Next tasks (one per branch)
1. Identity: accounts, sessions (secure cookies), roles from build plan Phase 1, record-level authorization, audit.
2. Seeded demo roles and synthetic data; forbidden cross-account access test.
3. Playwright browser smoke test in CI.
4. Phase 2 starts after Phase 1 exit evidence.

## Hand-over notes
- 0.1.0 (Claude): foundation and deploy workflow. Not verified on core-node yet; first run commands are in `docs/DEPLOY.md`.
