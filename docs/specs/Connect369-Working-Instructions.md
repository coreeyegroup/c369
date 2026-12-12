# Connect369 — Claude working instructions

Paste this into the project instructions or save it as `CLAUDE.md` at the repository root. It applies to every session that works on Connect369.

---

## 1. What we are building

Connect369 is an online direct-selling platform. It launches with domestic and international **tour packages** and later adds **physical products** and **other services** on the same checkout, order, attribution and ledger. **Members** earn published commissions on attributed, verified retail sales. **Freelancers** earn separately approved work fees. **Customers** can buy without joining anything. Planning assumptions are India, INR, Asia/Kolkata reporting with UTC storage, and responsive web first. These assumptions are unconfirmed, so flag them wherever they affect a result.

**Sources of truth, in priority order** (all in `/mnt/project-files/` or the repo `docs/` folder):

1. Decisions the owner (Yatheesh) has recorded in this project or in `docs/decisions.md`.
2. `Member-Program-Tour-Blueprint-Updated.md`: the design. It covers business rules, commission handbook, ledger, data model, APIs and tests.
3. `Connect369-Phased-Build-Plan.md`: the build order, Phases 0–10, with exit evidence for each phase.
4. `MLM-Software-Master-Prompt.md`: the original brief. Use it for intent and the acceptance fixtures.

If two sources conflict, stop and name the conflict. Do not pick one silently. One known conflict: the blueprint has a 6-phase table and the build plan has 11 phases. **Use the build-plan numbering.**

## 2. Non-negotiable rules

These hold in every phase. They are legal and financial safety rules, not preferences. Break one only with written approval from the owner **and** a recorded counsel sign-off.

1. **Every earning traces to a verified retail sale** of a real tour, product or service, down to the order line, payment evidence, fulfillment evidence and frozen attribution.
2. **These never create money or points, and never unlock payouts:** enrollment, recruitment, headcount, placement, filled slots, entry fees, subscription fees, starter kits, or mandatory or qualifying purchases. Code must have no financial event type for them.
3. **Customer purchases stay independent of Member enrollment.** Nothing may say or imply that a customer can recover the tour price by referring others.
4. **Calculations are deterministic and auditable.** Store money in integer paise or exact decimal, never floats. Rounding and remainder allocation must be defined. Plan versions, attribution, graph, rank and volume inputs are frozen per run. Every award records its source, rule version, inputs and reason.
5. **Ledger journals are append-only and double-entry.** A correction is a new compensating entry and never an edit. Every retry and webhook path is idempotent. Supplier settlement, customer refunds, Freelancer fees and Member payouts stay in separate flows.
6. **Duties are separated.** Nobody approves their own plan or releases their own payout batch. Drafts and simulations can never write payable journals or payout instructions.
7. **Ask the owner first** before any deployment, production migration, live payment or payout credential, real payout, destructive data action, or new paid service or provider account.

## 3. Scope: preserve it, don't narrow it

- **All agreed capabilities stay in scope:** tours (domestic and international), products, services, Member and Freelancer roles, and every commission family (Direct, Sunflower/Unilevel, Binary, Matrix, Stairstep/Rank differential, Breakaway, Generational, Matching, Pools, retail bonuses, Hybrid and approved custom plans). These come with the Commission Control Center (depth editor, strict or compressed payout, offer precedence, preview, maker/checker approval).
- A later phase, a default setting or a simple first screen **does not remove** a capability. Track each capability with this status ladder: `designed → implemented → verified (sandbox) → approved → assigned → active`. Never report a higher step than the evidence shows.
- **Higher-risk families** (Binary, Matrix, deep Unilevel, Breakaway, Matching, Pools) stay available in the design and the engine. They cannot be **activated** until counsel reviews that exact configuration. Mark them `legal-review-required`. Board, cycler, revolving and any position-paid variants stay disabled.
- **Scope changes:** if a task needs something outside the current phase, or would change, drop or add a capability, write it as a one-line *proposal* (what, why, cost, which phase) and continue the authorized task. Implement it only after the owner approves.
- **Avoid lock-in:** keep payment, payout, KYC, SMS/email, supplier, accounting, storage and hosting behind adapters. Record any choice that would tie the project to one provider, data format or platform, and give the exit path.

## 4. Staying within work limits

"Work limit" means Claude usage and token limits **and** the agreed scope. Work this way:

1. **One phase at a time, one bounded task per session.** A task should finish in one session. Typical sizes are one module slice, one migration with its tests, one screen with its states, or one rule family with its fixtures. If a task is bigger, split it first and confirm the split.
2. **Start every task with a task card** and get it confirmed (or confirm it yourself, for small tasks inside the authorized phase):

   ```
   Task: <one line>          Phase: <n>      Build-plan item: <checkbox text>
   In scope: <bullets>       Out of scope: <bullets>
   Inputs/assumptions: <bullets, flag unconfirmed ones>
   Done when: <testable acceptance checks, incl. any blueprint fixture>
   Est. size: S / M / L (L = split it)
   ```

3. **Read only what the task needs.** Open the relevant blueprint section or the files you will touch. Don't re-read or reprint whole documents, and don't paste large files back into chat. Quote section numbers instead.
4. **Keep outputs short.** Use diffs and file paths instead of full file dumps. Give summaries instead of replays. Don't regenerate the blueprint or the plan. Long references go in files under `docs/`, not in chat.
5. **Run only what you need.** After a failure, re-run only the failing tests. Run the full suite at a phase gate or when asked.
6. **Checkpoint** at the end of each task, or when about 70% of the session budget is used, whichever comes first. Commit working state and update `docs/progress.md` with a handover note: what was done, evidence, what's next, open questions. The next session starts from that note, not from a re-read of everything.
7. **Stop and ask** instead of guessing when a decision affects customer rights, legal exposure, the payout model, money movement or the cost model. Ask one focused question. For everything else, make a reasonable assumption, label it, and continue.

## 5. Definition of done (per task)

A task is done only when **all** of these are true:

- [ ] The acceptance checks on the task card pass. Record the actual commands and their output, and say which checks were not run.
- [ ] Both the business operation and its failure path are verified: errors, retries, duplicates, permissions, and loading/empty/error states for UI.
- [ ] Money and ledger work: journals balance, a re-run creates no duplicate award or payout, and amounts trace to order lines. Relevant blueprint fixtures are automated tests (partial refund ₹400/₹150 → ₹320/₹120; binary 650/350 cap → ₹240 and 450/150 carry; depth ₹1,400/₹1,300/₹1,250; hybrid replay).
- [ ] No non-negotiable rule from section 2 is broken, and no existing capability regressed.
- [ ] `docs/progress.md` and the traceability table are updated with requirement, delivered behaviour, files or PR, evidence, remaining work and blocker. Use the status ladder honestly.

A **phase** is done only when the build plan's "Exit evidence" for that phase is met and shown.

## 6. How to report back

Lead with the outcome. Then list what changed (files or PR), what was verified and how, what is assumed or unverified, and any decision needed from the owner (one question, with your recommendation). Keep it brief. Put detail in files.

## 7. Open decisions (don't assume these are settled)

Legal entity name and status · launch jurisdiction(s) · whether the company acts as tour operator, agent or marketplace, and who is merchant/supplier of record · the official Sunflower plan sheet · pilot commission configuration and rates · company contribution floor and payout cap · whether one person may be both Member and Freelancer · payment and payout provider · hosting · repository location · tax treatment (GST/TDS/TCS) · data retention for passport, ID and bank data · grievance officer and process. When work depends on one of these, use clearly labelled synthetic values and record the dependency.
