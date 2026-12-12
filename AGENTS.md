# Working on c369 (Connect369): rules for every agent and person

Several AI agents (Claude Code, Codex and others) and people change this repository, sometimes on the same day.
These rules keep their work from colliding and keep every release on record. Rules marked **(checked)** are enforced
by `npm run release:check` in CI; a pull request that breaks them cannot merge.

## 1. What the project is

Connect369 is an online direct-selling platform that starts with domestic and international **tour packages** and
later adds products and services on the same checkout, order, attribution and ledger. Customers buy without joining
anything; Members earn published commissions only on attributed, verified retail sales; Freelancers earn separately
approved work fees. The design and build order are in `docs/specs/` (start with `docs/specs/Connect369-Phased-Build-Plan.md`);
current state and next steps are in `docs/progress.md`; settled choices are in `docs/DECISIONS.md`.

Stack (DEC-1): **Next.js** web (`apps/web`) · **NestJS** API (`apps/api`) · **PostgreSQL** with plain SQL migrations
(`db/migrations`) · shared schemas (`packages/contracts`) · **Caddy** for HTTPS · **systemd** on Ubuntu. TypeScript
everywhere, npm workspaces, Node.js version pinned in `.node-version`.

## 2. Sources of truth

| What | Where | Rule |
|---|---|---|
| Release version | `VERSION`, every `package.json`, `package-lock.json` | One value everywhere; set it with `npm run version:set -- x.y.z` **(checked)** |
| What each release did, who built it | `CHANGELOG.md` | One entry per release: `## [x.y.z] · YYYY-MM-DD · Agent: <name>` **(checked)** |
| Decisions | `docs/DECISIONS.md` (`DEC-n`) | Each ID defined once **(checked)** |
| Database schema | `db/migrations/NNNN_words.sql` | Applied in order, once; never edited, renamed or deleted after merge; new numbers above main's last **(checked)** |
| Progress and hand-over | `docs/progress.md` | Updated by every task: done, evidence, next, open questions |
| Business design | `docs/specs/` | Owner decisions beat the blueprint, which beats the build plan, which beats the original brief. Name conflicts; never pick silently |

## 3. How to make a change

1. **Start from the latest main on your own branch.** `git fetch origin && git switch -c <agent>/<topic> origin/main`,
   for example `claude/booking-holds` or `codex/catalog-api`. Never commit to `main` directly; never force-push it.
2. **One bounded task per branch** (one module slice, one migration with its tests, one screen with its states).
3. **Build with tests.** Write the failing test first where you can. Before a pull request run everything:
   `npm run typecheck && npm test && npm run build` (DB tests need `TEST_DATABASE_URL`, see README).
4. **Take numbers last.** Just before opening the pull request, merge `origin/main` into your branch, then take the
   next version above main's `VERSION` with `npm run version:set -- minor` (a feature) or `-- patch` (a fix), and the
   next free `DEC-n` and migration number. If main moved and now holds your number, renumber yours.
   Pre-1.0: MINOR for features and for any breaking change, PATCH for fixes. 1.0.0 is the first approved pilot release.
5. **Record the release in the same pull request:** a `CHANGELOG.md` entry (what changed, why, what was verified and
   what was not, what is next), `DEC-n` for any decision, and `docs/progress.md`.
6. **Check:** `npm run release:check -- --base origin/main` must print `OK`.
7. **Commits** use Conventional Commits (`feat(api): …`, `fix(web): …`, `docs: …`, `chore: …`, `test: …`,
   `refactor: …`) and end with a trailer naming the agent: `Agent: Claude` / `Agent: Codex` / `Agent: <person>`.
8. **Pull request:** title `x.y.z: summary`; fill in `.github/pull_request_template.md`. Merge only when CI is green
   and the branch is current with main (if main moved, merge it again, re-take numbers, re-run tests).
   Prefer squash merge. After merge, CI tags the commit `v<version>`.

## 4. Non-negotiable product rules

Legal and financial safety rules, not preferences (full text: `docs/specs/Connect369-Working-Instructions.md` §2).
Break one only with the owner's written approval and a recorded counsel sign-off.

1. Every earning traces to a verified retail sale (order line, payment evidence, fulfillment evidence, frozen attribution).
2. Enrollment, recruitment, headcount, placement, slots, entry or subscription fees, starter kits and mandatory
   purchases never create money or points and never unlock payouts. The code has no financial event type for them.
3. Customer purchases stay independent of Member enrollment.
4. Money is integer paise (`bigint`) or exact `numeric`, never floating point. Calculations are deterministic and
   record their inputs, rule version and reason.
5. Ledger journals are append-only and double-entry; corrections are new entries. Retries and webhooks are idempotent.
6. Separation of duties: nobody approves their own plan or releases their own payout batch. Drafts and simulations
   never write payable journals.
7. Agents never deploy to the server or run production migrations; the owner runs the deploy commands. Ask the
   owner first before any live payment or payout credential, real payout, destructive data action or new paid service.

## 5. Engineering guardrails

- Keep every agreed capability in scope (`docs/specs`); a later phase or a simple first screen does not remove one.
  Propose scope changes in one line (what, why, cost, phase) and continue the authorized task.
- Providers (payments, payouts, KYC, SMS/email, storage, suppliers, accounting, hosting) sit behind adapters.
- Migrations are forward-only and **additive first** (expand → deploy → contract in a later release), so the previous
  release still runs on the new schema and a code rollback is always safe.
- Times are stored in UTC (`timestamptz`) and shown in Asia/Kolkata.
- No secrets in code, fixtures, logs, screenshots or docs. Settings come from the environment (`.env.example`).
- Every source file starts with a short header comment: why it exists, what it must never do, who uses it.
- Claims are backed by tests or commands with output; say what was not verified.
- Keep it simple: no Kubernetes, message broker or cache until measured need (PostgreSQL outbox first).

## 6. Deploying (owner's Ubuntu server)

```
cd ~/c369 && git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh
```

First-time setup, rollback, status and restore: `docs/DEPLOY.md`.

## 7. Handing over

Another agent may continue tomorrow. Your `CHANGELOG.md` entry and `docs/progress.md` are the hand-over note: what
changed, evidence, what is next and what you could not verify.
