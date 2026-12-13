# Progress and hand-over

Status ladder per capability: `designed → implemented → verified (sandbox) → approved → assigned → active`.
Never report a higher step than the evidence shows.

## Current: v0.3.0 · Phase 1 (engineering foundation), third slice

| Build-plan item (Phase 1) | Status | Evidence |
|---|---|---|
| Workspace: apps/web, apps/api, packages/contracts, migrations, tests | implemented, verified locally | `npm run build`, `npm test` |
| Health/readiness, PostgreSQL connection, migrations, logs with request ids | implemented, verified locally | `apps/api/test/*.test.ts` (12 tests, real PostgreSQL 16) |
| Seeded demo roles | implemented | `server-admin.sh seed-demo` / `npm run users -- seed-demo` (refused in production) |
| Sign-in, sessions, roles, record authorization | implemented, verified locally | `apps/api/test/identity.test.ts`, `e2e/account.spec.ts` |
| Dashboards: Developer, Admin, Member (+ Customer, Freelancer) with separate sign-in pages | implemented, verified locally | `e2e/dashboards.spec.ts` |
| MFA for privileged roles (required before production use of staff roles) | not started | next task |
| CI: type checks, unit + PostgreSQL integration tests, build, smoke, browser smoke | implemented | `.github/workflows/ci.yml` |
| Separate local / test / staging / production data and credentials | partly: local + test databases; production on server | staging not set up |
| Storage adapter for private documents | not started | |
| Docs: local run, decisions, first schema; empty-database dry run | implemented | README, DECISIONS, `0001_foundation`, migration tests on an empty database |
| Server install / deploy / rollback | implemented, verified in a simulated server | real server run pending (owner) |

Phase 0 (business decisions: sample offers, margin sheets, roles, legal and financial register) is owned by the
business and is not started in this repository. Open decisions: `docs/specs/Connect369-Working-Instructions.md` §7.

## Next tasks (one per branch)
1. MFA (TOTP) for privileged roles, enforced at sign-in; recovery codes.
2. Password change in the account page; storage adapter for private documents.
3. Staging environment (separate database and settings) on the same server.
4. Phase 1 exit review, then Phase 2 (tour catalog, departures, quote and hold).

## Hand-over notes
- 0.3.0 (Claude): dashboards per the owner's definition. Later-phase panels list their phase; give the owner's own account
  the Developer role with `server-admin.sh grant <email> developer`. Account search is server-side; last-Admin and
  last-Developer checks are serialised with an advisory lock. Rolling back to 0.2.0 needs the Developer role removed
  first (docs/DEPLOY.md, "Roll back").
- 0.2.0 (Claude): identity and access. Staff roles can be granted, but MFA is not built yet: grant staff roles only to
  people who need them until 0.3.0.
- 0.1.0 (Claude): foundation and deploy workflow. Not verified on core-node yet; first run commands are in `docs/DEPLOY.md`.
