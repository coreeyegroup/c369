# Master prompt for a tour-first direct-selling and MLM platform

## 1. Assignment and working rules

Act as product architect for a professional direct-selling platform with a configurable multilevel marketing (MLM) compensation engine. Start with retail tour packages. Extend the same platform to sell physical products and other services. Use India and INR as initial planning assumptions and flag them for confirmation. Customers must be able to buy tours independently of seller enrollment. Label sample rates, volumes and caps as hypothetical test data.

Your first response is the complete blueprint requested in Section 10. Start implementation after I authorize it. Then inspect any existing repository, project instructions, schema, integrations and tests. Reuse working capabilities. Verify complete workflows through the normal user and operational entry points. Obtain approval before deployment, production migration, live payout or destructive action. Record assumptions and ask focused questions when a decision materially affects customer rights, the cost model or payouts.

## 2. Expert roles and sign-off

Create a staffing matrix with each role's required experience, phase, responsibilities, deliverables, approval authority and staffing model. Identify roles one person can cover and reviews that require independence.

| Expert or role | What they own |
| --- | --- |
| Business sponsor and product owner | Scope, pricing, commercial priorities, acceptance criteria |
| Direct-selling operations specialist | Seller agreements, onboarding, attribution, training and operating procedures |
| Compensation plan specialist and quantitative analyst | Rules, formulas, simulations, caps and payout liability |
| Unit-economics analyst | Package margins, working capital, refund exposure and payout budget |
| Travel product and supplier operations specialist | Itineraries, supplier contracts, rates, allotments, departures and service delivery |
| Direct-selling and consumer-law counsel | Plan review, legal terms, marketing claims and grievance obligations |
| Travel regulatory counsel and privacy specialist | Tour-business obligations, traveler data, retention and vendor contracts |
| Chartered accountant and tax specialist | GST, TDS and other applicable taxes, invoicing, recognition and settlement |
| Controller, treasury and reconciliation lead | Subledger, closing, payout approvals and bank matching |
| Fraud and risk specialist | Fake bookings, self-dealing, related-party sales, identity abuse and chargebacks |
| Business analyst | Workflows, requirements, rule inventory and acceptance cases |
| Solution architect and engineering lead | Service boundaries, architecture, contracts and engineering quality |
| Backend, payments and database engineers | Booking, graph processing, calculation engine, journals and recovery |
| UX researcher, designer and accessibility specialist | Customer, seller and back-office usability, including the network tree |
| Frontend and mobile engineers | Responsive experiences, device support and native delivery when justified |
| Data and reporting engineer | Operational dashboards, finance reports and audit exports |
| QA, test automation and performance engineers | Booking, refunds, payouts, load, reliability and regression tests |
| Security engineer and independent reviewer | Threat modeling, permissions, access controls and review |
| Platform engineer, SRE and release manager | CI/CD, environments, backups, monitoring and incident recovery |
| Customer support and grievance lead | Cases, refunds, disputes and escalation |
| Seller enablement and content lead | Training, customer communications and approved claims |
| Independent finance or process auditor | Recalculate awards and verify controls, payout evidence and period close |

Define runtime permissions for customer, traveler, direct seller, booking operator, supplier operator, support, compliance, finance preparer, finance approver, administrator and read-only auditor. Separate preparation, approval and execution for publishing plans and releasing payouts.

## 3. Retail sales and regulatory controls

Trace each commission to a verified retail sale of a real product or service. Enrollment, recruitment counts, placement, entry fees or seller subscription fees must never generate earnings or unlock payouts. Exclude mandatory seller purchases and qualifying travel purchases. Define optional seller and related-party sales separately, with compensation eligibility excluded at launch pending review. Keep the sales, delivery, attribution and refund evidence.

Verify current primary sources for each launch jurisdiction. In India, start with the [Consumer Protection (Direct Selling) Rules, 2021](https://consumeraffairs.gov.in/public/upload/files/232214_1732704293.pdf) and the [2023 amendment](https://consumeraffairs.nic.in/sites/default/files/The%20Consumer%20Protection%20%28Direct%20Selling%29%20%28Amendment%29%20Rules%2C%202023.pdf). Check later changes and applicable consumer, e-commerce, privacy, travel and tax obligations. Resolve whether the company acts as tour operator, agent or marketplace, including the merchant and supplier of record. Require counsel and finance sign-off on the actual plan, taxes, customer terms, seller agreements, approved claims, grievance process and payout rules. Record each approval and effective date.

## 4. Tour packages and shared commerce

Use a shared checkout and order model with distinct product and service line types. Model pricing, discounts, commissions, volumes, tax, invoicing, payments, refunds, attribution and fulfillment evidence at the order-line level. Keep purchase, payment, fulfillment and commission eligibility in independent state machines. Distinguish buyer, payer, traveler, seller and supplier.

- **Tour packages** — Define itineraries and departures, adult and child pricing, room occupancy, seat/room allotments, expiring holds, supplier confirmations, installments, waitlists and vouchers. Support price locks, amendments, substitutions, cancellations by the traveler or operator, partial passenger refunds, no-shows, chargebacks, supplier settlement and reconciliation.
- **Physical products** — Design for SKU variants, reservations, shipping, partial fulfillment, proof of delivery, replacements, returns and taxes.
- **Other services** — Design for scheduled, one-time and milestone fulfillment, scope changes, provider settlement and partial refunds.
- **Attribution** — Define seller links and codes, attribution windows, conflicting claims, priority, permitted corrections, the attribution freeze and dispute handling.
- **Tour commission trigger** — Propose verified tour completion, payment and applicable holds as launch eligibility conditions. Treat installments and partial payments separately. Track provisional estimates and payable awards separately, including how late cancellations and reinstatements affect the original plan version.

## 5. Compensation plan catalog

Separate sponsorship from placement, keep effective-dated histories of both relationships, and identify the graph used by each rule. Use one shared calculation and ledger pipeline.

| Plan or rule family | What to specify |
| --- | --- |
| Direct retail or single-level | Fixed awards, percentage of the eligible base, SKU rates, marginal tiers and whole-volume tiers |
| Unilevel and Sunflower | Explore unlimited frontline and configured payout depth as the initial interpretation. Obtain our Sunflower plan sheet and specify any differences before treating it as a live rule |
| Binary | Left/right placement, spillover, weak-leg percentage, 1:1 and unequal pairs, cycles, carry-forward, expiry, flush, caps and refund restatements |
| Forced matrix and fixed-width plans | Width × depth, spillover, placement priority and retail-sales bonuses. A filled slot creates zero earnings |
| Stairstep, breakaway and rank differential | Rank thresholds, personal and group volume, group boundaries, differential rates and breakaway overrides |
| Generational and leadership | Rank-based generation boundaries, generation rates, compression, pass-up and matches on eligible earnings |
| Hybrid | Combined components, precedence, stackability, exclusions, shared budgets and caps |
| Other retail-sale bonuses | Repeat retail sales, fast-start based on fulfilled sales, verified customer acquisition, promotional awards, leadership matches, funded pools and noncash incentives |
| Custom and vendor-specific models | Map branded terms and documented rules to the supported rule families. Flag board, cycler, revolving and milestone variants for review. Exclude any mechanics paying for placement or enrollment |

For every rule, provide inputs, units, triggers, recipient selection, graph snapshot, formula or pseudocode, limits, rank and eligibility checks, numerical examples, edge cases, refund rules, expected ledger postings and reason codes. Show where two rules can count the same sale or points and what prevents unintended duplicate payments.

## 6. Calculation specification

Define invoice value, cash collected, discounts, taxes, pass-through amounts, supplier cost, refunds, margin, commissionable base (CB), and PV/BV/CV or equivalent units. Document what qualifies, how each value is measured, and how money and points are kept separate. Show all variants below with worked numeric examples and ledger consequences.

- **Base** — Compare retail revenue and margin bases. Show how taxes, supplier costs, coupons, travel fees, bundles, mixed carts, payments, credit notes and partial refunds affect each. State how loss-making lines affect commissions and financial reporting. Prevent the same adjustment from reducing the base twice.
- **Direct and levels** — Direct award = CB × direct rate. Level award = CB × the recipient's eligible level rate. Also model fixed amounts, level compression, inactive participants, rate tiers and promo overrides.
- **Binary** — With left and right volumes L and R and consumption a and b, matched cycles = min(floor(L/a), floor(R/b)). For a fixed reward and full-cycle cash cap, paid cycles = min(matched cycles, floor(remaining cap / reward per cycle)). Document whether only paid cycles consume points, and separately model weak-leg awards, ratio matching, point expiry, carry caps, flush and effects of retroactive reversals.
- **Ranks and differential** — For a candidate differential rule, award = CB × max(0, qualifying rate − highest rate already credited on the same path). Define qualification windows, personal volume, leg concentration, rolling periods, rank maintenance, compression, period locking and breakaway conditions.
- **Matching and pools** — Match = approved earnings base × rate. Specify included award types and guard against recursive reuse. Pool award = retail-funded pool × qualified weight / total qualified weight. Define no qualifiers, maximum share and rounding residuals.
- **Hybrid and caps** — Specify rule execution order, priority or proportional capping, per-seller and company caps, order and period limits, adjustments, withholding and rounding. Demonstrate interactions across matching and pooled awards.
- **Refund and chargeback** — For an independent line award, demonstrate a reversal proportional to original eligible base where approved. Prevent reversal beyond the original award. For binary and pools, specify when to replay affected matches and when to post a current-period adjustment. Cover negative balances, recovery, returned payouts and duplicate refund events.
- **Precision** — Use minor units or exact decimal arithmetic. Define rounding modes, stages, point conversion, currency scale, epoch and time-zone boundaries, FX snapshots when needed, deterministic remainder allocation and separation of gross, withheld, payable and settled amounts.

### Reference acceptance fixtures

1. **Tour and partial refund.** Assume ₹20,000 in pre-tax revenue and ₹15,000 in supplier cost. For this test, CB starts at ₹5,000 and falls to ₹4,000 after the refund. With an 8% direct award and 3% first-level award, calculate ₹400 and ₹150 originally, reverse ₹80 and ₹30, and leave ₹320 and ₹120. If ₹550 already settled, show ₹110 in recovery or approved offsets and preserve the original settlement.
2. **Binary cap.** With 650 left and 350 right points, a 100:100 ratio, ₹120 per cycle and a ₹250 remaining cash cap, three cycles match and two pay ₹240. If only paid cycles consume volume, closing balances are 450 and 150 before expiration.
3. **Hybrid stress fixture.** Combine direct, level and binary awards under one budget. Introduce a partial refund and late event. Show every recipient's net award, retired and carried points, adjustment journals and reconciliation totals. Convert these fixtures to automated tests after coding is authorized.

## 7. Plan configuration, ledger and payout operations

Design a versioned rules builder with typed parameters, validations, draft, simulation, review, approval, scheduled activation, rollback through a new version, and audit history. Freeze each run's rule, sale, rank, graph and volume inputs. For each outcome, retain the source event, matched recipients, formula version, inputs, adjustments and reasons.

Compare plans in simulation against identical sales data. Report payout as a percentage of eligible turnover and margin, seller earning distribution, concentration, outstanding liability, cash-flow effects, and break-even scenarios. Stress-test low retail demand, high cancellations, weak-leg imbalance, chargebacks, discounts and loss-making departures.

Use append-only double-entry journals for accruals, reversals, withholding, settlement, returned transfers and compensating adjustments. Define statement entries, payment and bank references, external reconciliation, unpaid holds and retry ownership. Keep supplier settlement, customer refunds and seller payouts in separate workflows. Make event processing safe against duplicate or out-of-order webhooks, concurrent batch runs, crash-and-resume, mutable snapshots and repeated approvals. Preserve original journals and define corrections during open and closed periods.

## 8. Technology and architecture

Compare practical alternatives, choose one launch stack and justify it against implementation effort, team skills, uptime, provider availability and cost. Verify supported versions and provider capabilities from official documentation before selection.

| Layer | Candidates to evaluate |
| --- | --- |
| Frontend | React and TypeScript with Next.js for storefront and portals. Compare Vite for separately deployed internal portals |
| Mobile | Responsive web/PWA first. Compare React Native and Flutter for native delivery |
| Backend and commission engine | NestJS/TypeScript, ASP.NET Core or Spring Boot. Choose one primary backend |
| Database and graph | PostgreSQL with migrations and transactions. Compare recursive queries, closure tables and materialized paths against expected network depth, reads and reassignment frequency |
| Events and worker jobs | Transactional outbox and background workers. Add a distinct broker when justified by load or recovery needs |
| Cache, search and files | Redis for justified caching, PostgreSQL search initially, S3-compatible storage for documents |
| Integration adapters | Payments, payouts, identity/KYC where applicable, travel suppliers, accounting, SMS, email and authentication |
| Tests and operations | Unit/property tests, PostgreSQL integration tests, Playwright browser journeys, k6 load tests, CI, Docker, Caddy, OpenTelemetry and backup recovery |

Evaluate a modular monolith as the launch architecture. Define module boundaries, schema and indexes, API contracts and errors, state transitions, event consumers, retry contracts, deployment and observability. Set realistic and measurable targets for checkout latency, booking contention, volume calculations, period-close time, backup recovery and availability. State scale assumptions for active users, bookings per day and maximum tree depth.

## 9. Interfaces, security and quality

Specify screens and user journeys for storefront, checkout, traveler services, seller portal, network view and earnings, package/departure administration, compliance cases, finance approvals, settlements and audit exports. Cover permissions, responsive layouts, keyboard access and loading, empty and error states. Apply MFA to privileged roles, mask private information, isolate access to traveler and bank data, and specify retention and vendor webhook validation.

Test oversold departures, expired holds, installments, partial passenger refunds, mixed carts, disputed attribution, rank boundaries, deep trees, concurrent jobs, cash caps, mid-period plan changes, historical reproduction, refunds after payout, duplicate provider events, bank rejects and restored backups. Verify each financial invariant, including journals balance, retries create no duplicates, reconciled totals equal provider or bank settlement, and seller amounts trace back to individual retail sales.

## 10. First-response deliverables and completion review

Produce these deliverables in order.

1. Executive blueprint and decisions, with launch assumptions, constraints and alternatives.
2. Expert roster and sign-off matrix. Identify launch-critical roles, shared roles and external reviewers.
3. Tour booking and retail compensation workflows from storefront through fulfillment, cancellation, ledger and settlement. Include exceptions, operators and screen map.
4. Compensation plan catalog, calculation handbook, examples, journal entries, formulas, rule precedence and compliance decisions.
5. Recommended stack, architecture, module map, data model, APIs/events, integrations, security and operational targets.
6. Unit economics, payout simulation approach, project risks and measurable go-live criteria.
7. Phased roadmap with dependencies and acceptance tests. Launch with a real retail tour storefront, booking/payment/refund workflow, seller attribution, simple commission in sandbox, seller statements and a reconciled payout simulation. Stage advanced plans after simulation and approval, then extend catalog coverage to products and other services.
8. Requirements traceability table with columns for requirement, planned work, actual deliverable, evidence, remaining work and blocker. Label unbuilt and unverified work accurately. When authorized to code, report changes and actual checks, and verify the end-to-end workflow before marking it complete.
