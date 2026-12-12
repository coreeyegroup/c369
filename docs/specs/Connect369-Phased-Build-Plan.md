# Connect369 Implementation Plan

**Goal.** Build Connect369 as an online business for domestic and international tour packages, with configurable Member commissions, separately accounted Freelancer work, and a shared platform for future products and services.

**Architecture.** Use a modular application with a web storefront and role-based workspaces, one business API, and durable background jobs. Offer, booking, payment, fulfillment, attribution and ledger records are linked by stable IDs. Different offer types have their own fulfillment rules and share checkout and financial controls.

**Proposed stack.** Next.js, React and TypeScript for the web, NestJS and TypeScript on a supported Node.js LTS for the API and worker, PostgreSQL, private S3-compatible document storage, hosted payment collection, Docker, CI and operational monitoring. Use PostgreSQL for durable events initially. Choose supported runtime versions and provider integrations against official documentation during Phase 1. Hosting, providers and deployment accounts remain open decisions.

**Source design.** [Member-Program-Tour-Blueprint-Updated.md](https://chatgpt.com/library?file_id=libfile_35746cc3e32c8191bbab0ec15a43b842&account_id=personal). This plan puts that design in build order. Connect369 is the project name. Verify the registered entity name and status before using a legal suffix in production.

**Working assumptions.** India, INR and a responsive web launch. Start engineering with synthetic fixtures and provider sandbox accounts. Start live commerce with a controlled set of tours, then expand. Confirm the date and time zone of each departure and store event timestamps in UTC. Keep Customer purchases independent of Member enrollment. Operate the Member and Freelancer program online. No public program gatherings are part of this scope.

## Delivery sequence

| Phase | Working outcome | Depends on |
|---|---|---|
| 0. Business and release decisions | Pilot offer inputs, user journeys, commercial decisions and prioritized acceptance tests | Blueprint |
| 1. Engineering foundation | Reproducible local system with deployed test environments subject to approval | Repository destination and access |
| 2. Tour storefront and reservations | Customer can select a departure, reserve capacity and recover an expired hold | Phase 1 and sample offers |
| 3. Payment, fulfillment and aftercare | Pay, confirm, deliver, amend, cancel, refund and reconcile in sandbox | Phase 2 and sandbox capability |
| 4. Member and Freelancer workspaces | Attribute eligible sales and track separately approved work fees | Phases 1–3 |
| 5. Commission Control Center | Configure, preview, approve and assign plans with independent depth controls | Phase 4 contracts and Phase 0 policies |
| 6. Finance and production readiness | Close a complete simulated payout period and prove operational recovery | Phases 3–5 |
| 7. Controlled pilot | Serve real customers under separately approved releases | Phase 6 and actual supplier, provider and company approvals |
| 8. Advanced commission families | Each agreed advanced type is selectable through the same controls when verified and approved | Phase 5 foundation; can start in parallel with pilot preparation |
| 9. Products and services | Fulfill all three offer types, including mixed orders and partial refunds | Stable tour checkout and finance flows |
| 10. Full release and handover | Accepted end-to-end operations across activated channels and production support | Applicable prior gates |

The pilot can use whichever verified configuration the business approves. Direct and Sunflower/Unilevel are early test cases, not a predetermined pilot choice. If the business selects Binary, Matrix or a richer Hybrid for the pilot, that family’s Phase 8 gate becomes a prerequisite for pilot payouts.

## Phase 0. Confirm the commercial and operating inputs

**Owners.** Founder/product owner, tour operations, finance/CA, and counsel.

- [ ] Select two domestic and two international sample offers. Record dates, seat/room allotments, supplier commitments, what’s included, price currency and FX exposure, traveler cancellation terms, and supplier refund terms. Mark assumed figures as synthetic until quotes are received.
- [ ] For each offer, determine who contracts with the buyer, collects the payment, issues invoices or credit notes, settles suppliers and handles disputes. Define refund ownership for each sales channel.
- [ ] Create an offer margin sheet with customer receipts, supplier and payment costs, support and risk allowances, contribution before commission, and a company retention floor. Compare hypothetical 20%, 25%, and 30% combined compensation scenarios.
- [ ] Review Customer, Member, and Freelancer terms as distinct roles. Define who may hold multiple roles, who can earn, how an eligible retail event is evidenced, and who approves overrides.
- [ ] Decide pilot fulfillment evidence and payment holds. Review commercial, privacy, tax, payout and grievance responsibilities before the relevant live feature is enabled.
- [ ] Agree launch metrics and support coverage. Define how to approve new offers and changes to plans or payout instructions.

**Exit evidence.** Four margin sheets with source or assumption recorded, approved pilot assumptions, a legal and financial decision register, and an acceptance backlog. Real quotes can arrive while engineering uses synthetic data. Record the decisions requiring formal approval before accepting public bookings or releasing money.

## Phase 1. Build the engineering foundation

**Owners.** Technical lead, platform engineer and QA.

- [ ] Inspect the designated repository and follow its instructions. For a new repository, propose a workspace with apps/web for customer and staff screens, apps/api for the business API and worker entry points, packages/contracts for validated boundary schemas, PostgreSQL migrations, and tests for integration and browser flows. Adapt paths to an existing repository.
- [ ] Implement basic application health/readiness, PostgreSQL connection, migrations, seeded demo roles and operational logs with request IDs. Keep runtime secrets in environment or secret management.
- [ ] Establish sign-in, session controls, role and record authorization. Cover Customer, Member, Freelancer, booking operator, support, plan author, finance preparer, independent approver and read-only auditor. Require privileged MFA before production.
- [ ] Add CI for lint/type checks, unit and PostgreSQL integration tests, build and a browser smoke test. Use separate local, test, staging and production data and credentials. Use storage adapters for private evidence and operational documents.
- [ ] Document local run commands, decisions, error handling and the first schema. Dry-run database setup against an empty instance.

**Exit evidence.** A new developer can run the sandbox with seed data. The browser smoke test, API readiness check, database migration and forbidden cross-account access test pass. Record the actual commands and results.

## Phase 2. Build the first Customer booking journey

**Owners.** Product, engineering and tour operations.

- [ ] Build draft, review and publish controls for tour packages. Include itineraries, domestic/international classification, departure date, occupancy, child rates, seats, rooms, add-ons, pricing and cancellation policy snapshots.
- [ ] Build public catalog and tour detail, departure selection, traveler count and itemized quote. Let Customers check out independently of Member enrollment.
- [ ] Reserve requested seat and room capacity together. Give the quote and reservation an expiry, release holds safely, and record every state transition. Price or policy changes apply to new quotes under stated expiry rules.
- [ ] Build the booking operator queue and Customer booking status. Handle sold-out, expired, invalid price, unavailable supplier and waitlist states. Use manual supplier confirmation for the first pilot unless integration is required.
- [ ] Add loading, empty, error and recovery states. Verify keyboard checkout and mobile viewport behavior.

**Exit evidence.** An operator publishes a departure and a Customer reserves it through the UI. Two concurrent attempts at the last available seat result in one valid reservation. Expired holds release capacity once. The booking retains the agreed price and policy snapshot.

## Phase 3. Connect payment, tour delivery, and refunds

**Owners.** Engineering, tour operations, finance and QA.

- [ ] Add a payment adapter, hosted checkout and server-side verification for provider events. Check identifiers, currency and expected amounts. Persist signed event evidence securely, process duplicates once, and query unknown results before retry.
- [ ] Connect payment and supplier confirmation without conflating their states. Handle full payment, deposits and later balances where the offer permits. Route captures after hold expiry into rebooking/refund review.
- [ ] Enable itinerary and voucher delivery after confirmation, plus supplier manifest, traveler substitutions, add-on changes, itinerary changes and completion evidence.
- [ ] Support partial passenger cancellations, full cancellation, partial performance, no-show, provider refund and chargeback separately. Apply policy snapshots and refund caps. Record customer refunds, credit notes and supplier recoveries separately.
- [ ] Reconcile test payments against provider settlement records. Surface pending payments, exceptions, stale confirmations and manual actions with reasons.

**Exit evidence.** In sandbox, complete and reconcile one booked and fulfilled tour, one partial passenger refund, one full cancellation and one duplicated or delayed provider event. The late capture cannot create an oversold confirmed booking.

## Phase 4. Build Member and Freelancer workspaces

**Owners.** Product, operations, risk and engineering.

- [ ] Build online enrollment and agreement history for Members, including published earning rules, status and eligibility. Store invitations and relationships with effective dates. For retail attribution, resolve a valid explicit code or approved referral rule to at most one primary Member per order line. Record conflicts and corrections.
- [ ] Build Member screens for attributed bookings, estimated and eligible earnings, statements, payout status and disputes. Mask Customer and traveler details. A signup or recruitment event has no financial event type.
- [ ] Build Freelancer onboarding, assignments with scope/fee, work submission, acceptance, approval, fee statements and disputes. Restrict access to assigned work. Track approved fees separately from commissions.
- [ ] Connect eligibility to payment evidence, verified fulfillment, applicable holds, offer policy and frozen attribution rather than a UI flag. Keep the award basis from a defined order line or eligible event.

**Exit evidence.** A Customer booking with a valid code traces to one Member and reaches eligibility after the approved events. Conflicting codes and unattributed bookings work as specified. A Freelancer assignment can separately earn an approved fee without creating a Member sale award.

## Phase 5. Build the Commission Control Center

**Owners.** Compensation designer, finance, engineering, QA and independent approver.

- [ ] Implement plan templates and effective-dated versions, one immutable configuration per published version. Build Draft → Validate → Simulate → Review → Approve → Activate/Retire. Prevent a plan author from approving their own plan.
- [ ] Implement Direct and Sunflower/Unilevel as the first templates, plus supported fixed, percentage, tier, and repeat-booking components. Build the depth editor with enabled/disabled slots, amount and base per depth, maximum paid depth, independent traversal limit, qualification and priority.
- [ ] Keep sponsor and placement relationships distinct. Implement strict skipping and compressed payout slots for applicable rules. Validate cycles, duplicate recipients within a component, depth boundaries, compatible components and eligibility. Record the physical depth and the paid slot.
- [ ] Resolve plan precedence from departure or variant to offer, category and company default. Allow explicit No Commission at a specific scope. Freeze the resolved version and attribution at order creation. Define the later eligibility snapshot independently to match approved terms.
- [ ] Enforce the configured company contribution floor and combined booking cap, and per-Member and per-period limits where published. Make stacking/priority and rounding deterministic. Results must explain who earns, the source, the applied rule and what remains for the company.
- [ ] Build preview using synthetic or permissioned historical cases. Preview can show exact recipients and refund impact but has no write access to payable journals.
- [ ] Track refund, cancellation and chargeback adjustments against the original plan and previous awards. Apply approved adjustment logic for a closed period without changing the original statement.

**Exit evidence.** On a synthetic ₹30,000 tour with ₹5,000 eligible contribution, the test plan pays ₹1,000 / ₹250 / ₹100 / ₹50 at depths 0 through 3, or ₹1,400 total. Disable only Depth 2 and verify ₹1,300. Select maximum depth 1 and verify ₹1,250. Compare skip and compression. Demonstrate that an explicit No Commission departure stops fallback, a later plan version cannot rewrite historical awards, a repeated calculation cannot duplicate an award, and a draft or simulation cannot create a payout.

## Phase 6. Reconcile finance and prove operational recovery

**Owners.** Controller, treasury, platform engineer, security reviewer and QA.

- [ ] Implement balanced append-only journals and source trace for Customer payment/refund, supplier settlement, Member earning/reversal and Freelancer fee. Use exact money types, rounding fixtures, external references, and a clear distinction between estimated, payable, submitted and settled amounts.
- [ ] Build maker/checker payout batches, provider adapter, stable retry keys, holds, failure/return handling, settlement imports and exceptions. Keep transfer submission and bank confirmation separate.
- [ ] Test replay, failed jobs, timeout followed by late success and refund after payout. Record approved recovery without mutating old journals. Close a synthetic financial period and verify adjusted balances.
- [ ] Set up event and queue monitoring, refund and bank mismatch alerts, off-host backups and restoration in a clean test environment. Test least privilege, audit export, retention and restricted traveler document access.
- [ ] Load-test quote contention, booking throughput and period calculation. Start with the blueprint's proposed reference load of 50,000 eligible lines in a commission period. Measure and agree release thresholds using actual pilot sizing.

**Exit evidence.** Reconciled sandbox month with zero unexplained differences, independent check of sample payouts, successful backup restore, and a tested incident response and rollback path. Log test results and open exceptions. Obtain separate sign-off for release and live-payment credentials.

## Phase 7. Run a controlled pilot

**Owners.** Founder, tour operations, support, finance and platform owner.

- [ ] Select live-ready offers and decide whether to launch domestic departures first or include prepared international departures. Validate actual supplier terms, settlement, customer pricing, cancellation rights and support coverage.
- [ ] Run staging UAT across roles. Approve the exact packages and rules that will be active, including Member agreement and payout parameters. Confirm monitoring and escalation owners.
- [ ] With release authorization, publish only the approved pilot offers. Trace a sample from booking through fulfillment, refund when applicable and reconciliation. Use separate approval for real payouts.
- [ ] Track conversion, cancellation rate, retained contribution, refund timeliness, payout discrepancies and complaint resolution. Review the pilot against the agreed thresholds before expanding volume.

**Exit evidence.** A completed real tour cycle with reconciled payment and supplier settlement, a verified refund route, and an approved Member payout cycle if enabled. Issues have owners and severity. Pause expansion for unresolved financial or fulfillment discrepancies.

## Phase 8. Complete the advanced commission options

**Owners.** Compensation designer, engineering, finance and QA.

- [ ] Implement Binary as branch volume plus supported pairing ratios, fixed-cycle and weak-branch awards, volume consumption, carry-forward, expiration and refunds across periods.
- [ ] Implement Matrix with placement width, payout depth, spillover, concurrency-safe placement and fulfillment-derived payout inputs.
- [ ] Implement rank differential, breakaway, generation, leadership matching, commission pools and bounded noncash or promotional awards. Define exact qualifying events and snapshot dates.
- [ ] Implement Hybrid composition, order, stacking, shared budgets, payout caps and compatible custom combinations using validated settings. Reject recursive matching and unbounded calculations. Coverage of an external plan variant requires a written rule sheet and fixture.
- [ ] For each family, run a baseline and stress scenario, statement previews and refund replay. Document independently whether it is implemented, verified, approved, assigned and active.

**Exit evidence.** Every agreed family is available under the unified controls with its own test evidence. Run the blueprint binary example with 650/350 points, a 100:100 cycle, ₹120 per cycle and ₹250 remaining cap. Verify two paid cycles, ₹240 payable and 450/150 carry under the stated rule. Prove hybrid shared-cap behavior, including a refund that changes a previously credited component. Approval is per configuration and offer.

## Phase 9. Expand to products and additional services

**Owners.** Product, fulfillment, finance and engineering.

- [ ] Add product variants, inventory, shipment, proof of delivery, replacement and return. Define when a shipped item becomes eligible for commission.
- [ ] Add bookable service availability or milestones, exception approval and acceptance evidence, with scope-change and partial-refund handling.
- [ ] Allocate discounts, collections, taxes, fees and refunds across typed lines in mixed carts. Deliver consistent invoices, statements and support visibility.
- [ ] Offer admins the same plan assignment controls for product and service variants. Prove attribution and historical calculation are unaffected by new offer types.

**Exit evidence.** A Customer can complete one product, one service and one mixed order. An adjustment to only one line reverses the corresponding amount. Totals reconcile to the order, provider and appropriate statements.

## Phase 10. Complete rollout and handover

- [ ] Run the complete acceptance suite on a release candidate, including mobile checkout, least privilege, payout replay, ledger reconciliation and restore.
- [ ] Reconcile all launch-period payment batches and unresolved payout exceptions. Confirm support and operating ownership, audit access, monitoring and rollback readiness.
- [ ] Deliver the operating instructions for package publishing, plan approvals, refund recovery, period close, supplier settlement and incident handling. Review which approved features are enabled and which await commercial decision.
- [ ] Obtain final scope sign-off for implemented, verified and enabled functionality. Any future native app or provider automation goes through the existing change and acceptance process if requested.

## How to start and track completion

**First build slice.** In the designated Connect369 repository, create a single testable path around one synthetic departure. An operator publishes it, a Customer sees the package details, receives a quote, reserves a seat, and sees the reservation status. The test proves a second Customer cannot acquire the same last seat and an expired hold can be reused. This combines the minimum engineering foundation and booking path needed to prove the architecture before integrating payments.

| Requirement | Where it is delivered | Evidence expected |
|---|---|---|
| Domestic and international tours | 2, 3, 7 | Real provider/supplier evidence for offers activated in production |
| Customer, Member and Freelancer journeys | 2–4 | Role-specific browser tests and statements |
| Commission families, depth and offer selection | 5, 8 | Executable fixtures, exact recipients, snapshots, approval trace |
| Refunds and financial close | 3, 5, 6, 7 | Provider settlement, ledger, statements and exception records |
| Hosting, security, recovery and support | 1, 6, 10 | CI, restore report, operating and access checks |
| Products and other services | 9 | Typed fulfillment and mixed-order reconciliation |

For each delivery, reconcile the scope against the work actually completed. Record requirement, delivered behavior, files or pull request, test commands and outcomes, pending work and blocker. Distinguish design, implementation, sandbox verification and production verification. A working screen is complete only when its business operation and failure path have been verified. Keep timelines provisional until the team, suppliers, repository, integrations and release gates are known.

**Current status.** This is the implementation plan. The updated blueprint was checked as the source. No Connect369 Git checkout was present in the selected workspace, and no source changes, integrations, deployments, live payments or payouts were performed.
