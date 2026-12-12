# Member Program blueprint
## Updated blueprint with configurable commission plans

Tours first, with physical products and other services on the same platform.

**Decision status.** This is a proposed business and technical design. India and INR are planning assumptions. The Member and Freelancer labels and configurable commission options are agreed. Each offer can use its own approved commission plan. Plan activation order, commission rates, supplier model, payment providers, operating volumes and release thresholds are proposals. All rupee examples are hypothetical. Implementation requires separate authorization.

## 1. Executive decisions

| Question | Recommended decision | Why |
|---|---|---|
| What launches? | Domestic and international tour catalog, with a small domestic pilot and international packages admitted when commercially and operationally ready | Learn from real fulfillment and refunds while retaining the intended international scope |
| Who can buy? | Any eligible Customer through public checkout | A purchase and Member enrollment are independent |
| Who earns? | Members earn published awards on attributed, eligible retail sales. Freelancers are proposed as a separate role for agreed work and fee tracking | Makes earnings understandable and avoids paying the same activity twice. Confirm whether one person may hold both roles |
| Which commission plans can the business choose? | Direct, Sunflower / Unilevel, Binary, Matrix, Hybrid, rank-based, generational, matching, pools, retail bonuses and approved custom combinations | Different offers can use different economics and payout structures |
| How does the business select a plan? | Configure each plan independently, select paid depth and per-level rules where relevant, preview outcomes, and approve and assign an effective-dated version to the offer | A calculation family becomes payable only when implemented, verified, approved and selected for an offer |
| What is a sensible pilot scenario? | Model Personal Sales Commission, Repeat Customer Bonus and optional Mentor Commission alongside alternative configurations | Compare retention and costs before deciding which approved plans to activate |
| What can the company pay? | Configure package awards from unit economics. Use a package contribution floor and combined award cap | Customer price alone is a poor indicator of available funds |
| How is revenue recognized? | Approve the operator versus agency treatment for each offer before publishing the package and its payout schedule | Gross customer receipts can include supplier money and statutory collections |
| When does an award become payable? | Full payment, verified fulfillment and expiry of the applicable risk hold, subject to published rules | Deposits and itinerary confirmations can still be cancelled |
| How do we expand? | Shared catalog, orders, payment, attribution, eligibility and ledger. Add distinct fulfillment models for products and other services | Existing tours and awards retain their original history |

### Terminology and business rules

Public UI uses **Member Program**, **Members**, **Freelancers**, **Customers**, **Personal Sales Commission**, **Repeat Customer Bonus**, **Mentor Commission**, **Earnings Statements**, and **Payouts**. The internal module is the **Commission Engine**. A booking is a tour purchase. Orders are the shared commerce record, including products and other services. The program operates online, without public meetings or recruitment gatherings. Enrollment, training, plan disclosure, support and statements are digital.

Proposed Freelancer workflow is assignment → accepted work → fee payable → settlement. It supports examples such as itinerary preparation, booking coordination and supplier follow-up. If the company wants Freelancers to earn retail commissions as well, approve that eligibility explicitly and show both earning types separately. Do not use a service fee as a substitute for a recruitment or enrollment payment.

Customer signup, Member enrollment and Freelancer engagement are separate decisions. A customer can buy without joining the Member Program. The enrollment process should explain eligible earnings, holds, refunds and any mentor override. Use separate opt-ins and agreements per role. Display why each award was earned.

### Regulatory and commercial release decisions

- Have Indian counsel review the actual program, agreements, onboarding, advertising and each enabled payout rule. Verify sales-derived consideration, no entry/subscription fee for participation, no recruitment or placement payouts, no qualifying purchase requirement, and no representation that a customer can recover the tour price by referring others. Maintain grievance, disclosures, complaint handling and evidence. See sources A–C.
- Finance and counsel settle the principal/agent role, merchant and supplier of record, invoice and credit-note ownership, taxes and withholding, and outbound tour collection requirements by offer. Record dated evidence and tax rules. The example rates in this blueprint are commercial assumptions. No statutory tax rate is assumed.
- Verify travel, e-commerce, privacy and processor obligations against the business model and launch date. In particular, agree how passport, identity, bank and health/accessibility information is collected, shared, retained and removed. Verify the commencement dates relevant to the launch. See source D.
- Resolve customer refunds independently from recovery of Member overpayments. Finance and legal approve refund windows, recoverability, offsets and written notices before publication.

## 2. Experts, ownership and approvals

| Role | Owns | Phase and staffing |
|---|---|---|
| Sponsor and product owner | Business scope, priorities, pilot and go-live decision | All phases, accountable |
| Direct-commerce operations and Member enablement specialist | Member operations, attribution, onboarding, training, approved claims | Discovery and pilot, may share with operations |
| Compensation specialist and quantitative analyst | Rule cards, formulas, payout simulation and drift monitoring | Design and plan releases, separate finance reviewer |
| Unit economics and pricing analyst | Supplier-to-retail pricing, floors, reserves and seasonal sensitivity | Discovery and recurring package review |
| Tour product lead and supplier operator | Tours, ground suppliers, seat/room allotments, completion and exceptions | Discovery onward, dedicated during pilot |
| India consumer/direct-commerce and travel counsel | Payout and claims approval, consumer terms, grievances and travel obligations | Retained, independent sign-off |
| Privacy owner and security engineer | Data map, threat model, processor reviews, access controls and defect triage | Discovery onward, independent security review |
| CA, tax specialist, controller and treasury | Tax, ledger mapping, financial close, reconciliation and payout controls | Discovery onward, named preparer and different approver |
| Fraud and risk specialist | Fake bookings, related parties, refund abuse and exception policy | Shared at pilot, grows with volume |
| Business analyst and product designer | Workflow mapping, accessible journeys, acceptance criteria and support handoffs | All delivery phases, may be shared |
| Solution architect and backend lead | Domain boundaries, APIs, persistence, workers and financial correctness | Core delivery role |
| Frontend/accessibility and integration engineers | Storefront, operational workspaces, provider and supplier integrations | Phase 1 onward |
| Data/reporting engineer | Exports, metrics, traceability and data quality | Phase 2 onward |
| QA and performance engineer | Finance fixtures, browser tests, failure injection and load runs | Phase 1 onward |
| Platform engineer/SRE | Delivery environments, recovery, observability and incident response | Phase 1 onward, designate on-call |
| Support and grievance lead | Customer cases, escalations, service recovery and evidence | Pilot onward |
| Independent auditor or reviewer | Recalculate sample awards and verify payout and close controls | Before live payouts and material rule changes |

Roles in the app are scoped. Customers access their own booking and allowed traveler records. Members access their attribution and statements, with customer data minimized. Freelancers access assigned work only. Suppliers see their allotments and necessary manifests. Booking operators confirm or amend bookings. Support manages consented cases. Finance preparers stage batches. A different approver releases them. Compliance can review or place holds. Auditors have time-limited read access. No individual may publish their own commission rule or release their own payout batch.

## 3. Business workflows and screens

### Tour catalog through completion

1. **Package publication.** An operator enters itinerary, inclusions, exclusions, location, supplier, contracting model, departure date, departure time zone, prices, occupancy, child rates, margin schedule, tax mapping, cancellation terms and inventory. Finance and operations review before publishing. Keep versioned snapshots of itinerary, price and policy.
2. **Quote and hold.** The Customer chooses a departure, travelers, room breakdown and add-ons. Quote and itemized price expire. Reserve seats and room inventory together under a time-bounded hold. Pending external allotments are labelled as such.
3. **Checkout.** Freeze attribution and offer snapshots at booking creation. Record payer and traveler separately. Initial launch may use full payment or an explicitly configured deposit and due-date balance. Use hosted payment collection and verify server-side capture against expected amount and currency.
4. **Supplier confirmation.** Booking confirmation requires the required payment and inventory or supplier acknowledgment. If funds arrive after the hold expires, offer rebooking where available or route it to refund review. Prevent overbooking and avoid issuing vouchers on unconfirmed inventory.
5. **Pre-trip service.** Send itinerary, invoice or receipt and necessary vouchers. Handle substitutions, room changes, date changes, installment reminders and no-shows. Revisions link to original lines. When a revision is a new commercial transaction, close/refund the old line and quote a new line with clear consent.
6. **Fulfillment.** Record the confirmed departure and return, operations sign-off and suitable passenger-level evidence. Allow partial performance. Release the applicable award only after fulfillment, full eligible payment and the hold.
7. **Aftercare.** Support handles complaints and refund requests. An approved partial passenger refund maps to the relevant traveler and booking lines. Provider refund, credit note, supplier recovery and commission correction are tracked separately.

### States and exceptions

| Record | Main progression | Exceptions |
|---|---|---|
| Booking | Draft → Held → Pending confirmation → Confirmed → In progress → Completed | Hold expired, waitlisted, cancellation pending, cancelled, no-show, partially fulfilled |
| Payment | Pending → Authorized if applicable → Partially paid or paid | Failed, late capture, partial/full refund, disputed, chargeback |
| Supplier | Requested → Confirmed → Delivered → Settled | Rejected, substituted, disputed, credit pending |
| Commission | Estimated → Eligible → Held or approved → Payable → Submitted → Settled | Zero award with reason, adjustment, recovery, provider rejection, returned transfer |
| Freelancer work | Assigned → Accepted → Completed → Approved → Payable → Settled | Cancelled, disputed or revised scope |

Track refund and dispute events in their own records because a paid booking can have several partial refunds and chargebacks. Never infer payment from a browser redirect or fulfillment from payment. Define the outcome for deposits, no-shows and operator cancellations per policy. Launch default is zero award on an unfulfilled line, including a retained cancellation fee unless approved separately.

### Screens and controls

| Surface | Screens and tasks |
|---|---|
| Customer storefront | Browse domestic/international, package detail, departure inventory, quote, checkout, confirmations, My Bookings, amendments/refunds, support |
| Member workspace | Enrollment and agreement, approved offers, link/code, attributable booking list, estimated vs payable earnings, adjustments, payout statements and disputes |
| Freelancer workspace | Assignment list, scope and fee, submission, approval, fee statement and dispute |
| Travel operations | Departures calendar, inventory, quotes, pending confirmations, passenger manifest, fulfillment evidence, exceptions and supplier settlements |
| Finance | Payment and refund ledger, run previews, hold/release, payout approvals, bank reconciliation, period close and exports |
| Administration and audit | Role setup, Commission Control Center, plan library, depth editor, offer assignments, approval queue, access log, evidence downloads and grievance cases |

Plan accessible keyboard interactions, meaningful statuses and date/currency formats. Every screen specifies loading, empty, error and retry handling. Travel documents, bank details and customer contacts remain masked or scoped.

### Attribution and future catalog

One retail line has at most one primary Member attribution. Proposed priority is an explicit valid code supplied by the Customer, then a single eligible tracked referral, then unattributed. Record timestamps, consent where applicable, policy version and decision evidence. Freeze at booking creation. Corrections require a controlled adjustment with reasons and approvals. Use the original snapshot when issuing a refund. The approved repeat rule attaches a new purchase to the eligible Member under a disclosed time window and preference hierarchy. Where a different Member assisted the repeat sale, use the published priority to avoid duplicate base awards.

Use separate line and fulfillment types: **Tour** reserves departure inventory, **Physical product** reserves SKU stock and accepts delivery/returns, and **Service** uses an appointment, signed acceptance or milestone. Each line independently carries pricing, discounts, tax, payment allocation, evidence, attribution and refund impact. Mixed carts allocate shared discounts and refunds by a documented line-level rule. Allocate rounding remainders deterministically so totals equal the order amount.

## 4. Commission handbook

### 4.1 Commission Control Center

**You choose the plan.** Direct, Sunflower / Unilevel, Binary, Matrix and Hybrid are selectable plan families. Rank differential, breakaway, generational, matching, shared pools, repeat-customer, group, add-on and seasonal bonuses are configurable components. A commission type can be available in the design while its implementation, approvals or offer assignments are pending. Each newly created configuration starts in draft. No family is mandated as the launch default.

| Admin screen | Controls and outcome |
|---|---|
| Plan library | Create a new plan from a family template, clone a version, compare two versions, or retire an assignment. Use typed settings and validated combinations for custom rules |
| Paid depth editor | Toggle Depth 0 for the Member's own eligible sale. Select maximum paid depth for depth-based awards. Enable or disable each row and enter an amount, currency or rate, calculation base, eligibility, limit and priority |
| Relationship settings | Select sponsorship or placement as appropriate. Set strict level skipping or compression for ineligible recipients, and a separate traversal limit. Schedule changes and snapshot eligibility |
| Binary settings | Choose left/right eligible volume, point conversion, branch lookback or inclusion depth, pairing ratio, fixed-cycle or weak-branch awards, carry, expiry, flush and refund replay |
| Matrix settings | Set width, tree depth, placement order, spillover and eligible payout levels. A placement or filled slot alone generates no award |
| Hybrid and bonus settings | Select permissible combinations. Set component order, stacking exclusions, cap allocation, minimum retained contribution, and period reconciliation |
| Offer assignment | Select approved plan and version at company, category, offer or offer variant level. For tours, a departure-specific assignment can take precedence |
| Preview | Select a booking or use synthetic or permissioned historical data. Show the plan source/version, raw and payable amount per recipient, skipped levels, remaining contribution, budget usage, carry and the refund impact |
| Approval and activation | Separate plan authorship, independent approval and effective-dated release. Validate the exact settings and assignment before activation. Keep full history of approvers, effective dates and reasons |
| Finance controls | Hold or release payouts under approved authority, pause a rule for new bookings under its published terms, and track payout reconciliation. Preserve the original version and journal for existing bookings |

**Depth semantics.** Depth 0 is the attributed Member. In a sponsorship plan, Depth 1 is their direct introducer and Depth 2 is the next introducer. A placement-based plan follows the defined placement graph instead. Maximum paid depth limits payout slots. A separate configurable traversal limit bounds how far the engine can look for recipients. In strict mode, an inactive or ineligible person gets zero at their physical depth. In compression mode, the next eligible ancestor reached within the traversal limit may fill that enabled payout slot. Explicitly disabled slots always pay zero. In compression mode they do not consume a candidate recipient. An ancestor can receive at most one depth award per component on a retail line. No relationship change after the governing snapshot can change a historical payout.

**Offer precedence.** Use departure or applicable offer variant → offer/package/SKU/service → category → company default. A more specific assignment can explicitly select **No commission**, which stops fallback. If no eligible assignment exists, calculate zero and record the reason. A conflicting or invalid published assignment fails safely into review rather than falling back silently. One retail line resolves to one plan version. Express multiple awards through that plan's components. Reject overlapping effective windows for the same scope and priority. Use the configured sale timestamp and freeze the resolved assignment at booking or order creation. Fixing an attribution error uses a controlled correction with a trace.

| Example assignment | Active plan if approved | Calculation behavior |
|---|---|---|
| Domestic tour category | Sunflower / Unilevel | Depths 0, 1 and 2 enabled with independent rules |
| International tour category | Direct | Depth 0 only for this assignment |
| Specific international departure | Approved departure plan, or explicit No commission | The departure setting wins for new bookings |
| Physical product offer | Hybrid | Personal award plus a capped repeat-customer bonus |
| Service offer | Approved fixed-amount direct plan | Award after the relevant service is accepted and paid |

These assignments are illustrative. Record the precise configuration, eligibility evidence, and operating terms for each activated plan. Recruitment, enrollment, headcount, position and slot filling never create an award. Approved work fees paid to Freelancers retain their separate service evidence and ledger treatment.

### 4.2 Commissionable base, company floor and posting order

For a tour operated by the company, use retained pre-commission contribution after supplier cost, discounts/refunds, payment costs, booking-level support and agreed risk allowances. Where the company is an agent, start with the fee or supplier earnings it retains. Remove statutory remittances and only count each cost or refund once. Finance decides whether a provision and its eventual use are reflected as estimates or actual costs in the chosen award base.

- Let **M** be actual or approved package contribution before Member compensation. Let **B = max(0, M)** be the launch commissionable base. Use a separate signed accounting value for losses.
- Let **F** be the required company contribution floor and **p** the configured overall award cap. The available booking budget is **max(0, min(B × p, M − F))**. A second period cap applies only under a published, approved rule. Preserve previously disclosed award terms and resolve shortfalls through the approved commercial policy.
- One comparison scenario uses 20% personal, up to 5% repeat or other performance award, up to 5% mentor if approved, and 30% maximum. With mentor disabled in that scenario, the modeled maximum is 25%. These rates and enabled components are examples. Finance can publish a fixed rupee schedule for standard offers. Custom quotes freeze the applicable method and estimate.
- Apply payment and fulfillment checks → identify relevant snapshots and eligible recipients → calculate components → enforce stacking and caps → allocate fractional remainders → post gross awards → calculate applicable withholding → approve and reconcile payout. Use INR paise and exact decimal or integer arithmetic. Store points separately, with basis and scale defined by plan.
- Freeze the offer, attribution and plan version at booking. Freeze rank, group structure and volume using the approved eligibility-period snapshot and its cutoff. Persist actual decisions so later relationship changes cannot silently reroute a prior award. Report period boundaries in Asia/Kolkata and store instants in UTC.

| Hypothetical package, excluding remittances | Assumed relevant costs | M | Personal 20% | Bonus allowance 5% | Mentor allowance 5% | 30% maximum before floor | Company contribution at 30% |
|---|---:|---:|---:|---:|---:|---:|---:|
| ₹10,000 | ₹8,500 | ₹1,500 | ₹300 | ₹75 | ₹75 | ₹450 | ₹1,050 |
| ₹30,000 | ₹25,000 | ₹5,000 | ₹1,000 | ₹250 | ₹250 | ₹1,500 | ₹3,500 |
| ₹50,000 | ₹43,500 | ₹6,500 | ₹1,300 | ₹325 | ₹325 | ₹1,950 | ₹4,550 |
| ₹1,00,000 | ₹92,000 | ₹8,000 | ₹1,600 | ₹400 | ₹400 | ₹2,400 | ₹5,600 |
| ₹1,00,000, thin margin | ₹97,000 | ₹3,000 | ₹600 | ₹150 | ₹150 | ₹900 | ₹2,100 |

Floor example: for M = ₹5,000, F = ₹3,800 and p = 30%, the budget is ₹1,200. With approved personal-first priority, the illustrative ₹1,000 personal award leaves ₹200 for other eligible components. An FX or supplier cost shock of ₹4,500 on the ₹8,000 contribution example reduces M to ₹3,500 before seller compensation. With a ₹3,800 floor, there is no new award budget at those revised economics. Existing contractual awards follow the applicable published terms.

### 4.3 Worked depth configuration

Assume a ₹30,000 tour, ₹5,000 commissionable contribution, fully qualified recipients, and a ₹1,500 booking cap. Each row is independently configurable.

| Depth | Recipient in a sponsorship plan | Method | Illustrative award |
|---|---|---|---:|
| 0 | Member who generated the eligible sale | 20% of ₹5,000 contribution | ₹1,000 |
| 1 | That Member's direct introducer | 5% of ₹5,000 contribution | ₹250 |
| 2 | Next eligible position in the chain under the approved rule | 2% of ₹5,000 contribution | ₹100 |
| 3 | Next eligible position in the chain under the approved rule | Fixed amount per eligible booking | ₹50 |

Maximum paid depth 3 yields ₹1,400 in total and ₹3,600 retained contribution before overhead. Depth 1 yields ₹1,250 in total, and Depth 0 yields ₹1,000. Disabling only Depth 2 yields ₹1,300 at maximum depth 3. If Depth 1 is enabled but its physical recipient is ineligible, strict mode leaves the physical Depth 2 Member at ₹100. In compression mode, that same Member can take the enabled Depth 1 award of ₹250. The next eligible ancestor may then fill Depth 2. A preview must show the physical level, payout slot, applied rate and why the slot paid or was skipped.

### 4.4 Every planned commission family

The following examples are independent unless explicitly combined. All awards are calculated from eligible retail transactions. B is ₹5,000 where used. Fixed rates and targets below demonstrate policy choices.

| Component | Calculation and worked example | Eligibility or edge case |
|---|---|---|
| Personal percentage | B × 20% = ₹1,000 | First eligible attributed sale |
| Personal fixed amount | Published ₹900 per eligible booking = ₹900 | Apply offer floor and agreed cap; partial delivery follows published line allocation |
| Per traveler or group | 8 fulfilled travelers × ₹150 = ₹1,200, capped at the remaining booking budget | Cancelled seats yield no award; snapshot group allocation |
| Departure or seasonal incentive | min(₹250 published bonus, remaining budget) = ₹150 when ₹150 remains | Only the published departure and period |
| Add-on | ₹800 retained add-on base × 15% = ₹120 | Add-on fulfilled and separately attributable |
| Repeat purchase | Eligible new B of ₹4,000 × 5% = ₹200 | Count only a new qualifying purchase and apply attribution policy |
| First customer or fast-start | ₹200 for the first verified fulfilled sale, or 3 × ₹150 = ₹450 for three qualifying first-period sales | Count verified retail events once; design a group cap and refund recovery |
| Personal marginal tier | ₹20,000 volume at 15% + ₹5,000 excess at 18% = ₹3,900 | Use commissionable rupee volume here. A whole-volume tier at 18% would give ₹4,500, a ₹600 change |
| One-level Mentor Commission | B × 5% = ₹250 to directly linked qualified Member | Resolve graph at approved snapshot; no qualifying relationship means zero |
| Sunflower-style multiple levels | B × [5%, 2%, 1%] = [₹250, ₹100, ₹50] | Requires official plan sheet. Cap depth. Strict levels skip the ineligible recipient, approved compression shifts eligible rates up |
| Fixed-width matrix | A 3 × 4 placement tree with eligible level-2 rate of 2% gives ₹100 on B | Define deterministic spillover and first free position. A filled position earns ₹0 |
| Binary fixed cycle | L = 650 and R = 350 points, consume 100:100. Potential cycles = min(floor(650/100), floor(350/100)) = 3. At ₹120 per cycle and ₹250 remaining cap, pay two cycles = ₹240 | If only paid cycles consume points, carry 450 and 150. Write an explicit expiry/flush rule and replay refunds before qualifying carry |
| Binary unequal ratio | L = 650 and R = 350, consume 200:100. Three cycles match and consume 600 and 300 if all pay, leaving 50 and 50 | Define orientation, full-cycle cap, ordering and treatment of unmatched points |
| Binary weak branch | Use min(650, 350) = 350 matched points. At ₹0.50 per paid point the raw award is ₹175. With ₹150 cap and whole-point allocation, consume 300 paid points per branch | Carry 350 and 50 before expiry under this specific policy. Define conversion before any payout |
| Rank differential / stairstep | B × max(0, next qualified rank rate − highest already credited rate). At 8% then 12%, awards are ₹400 then ₹200 | Define rank maintenance, eligible legs, qualification period and breaks. A lower upstream rate adds ₹0 |
| Breakaway override | B × 2% = ₹100 to a permitted leader on a separately qualified group | Stop normal group credit at the breakaway boundary and prevent duplicate components |
| Generational override | Generation rates 3% and 1% yield ₹150 and ₹50 | Definitions use qualified leaders, not simply tree depth. Freeze generation boundaries |
| Leadership matching | ₹400 of specified eligible Member awards × 10% = ₹40 | State which earning components are eligible; avoid recursive or double matches |
| Shared retail-funded pool | ₹10,000 pool × 6 eligible weight / 40 total weight = ₹1,500 | Zero total weight means zero allocated. Cap weights and assign rounding remainders by deterministic rule |
| Noncash sales reward | ₹750 company cost of a reward consumes ₹750 of the eligible budget | Record actual company cost and applicable taxes |
| Hybrid | Combine components under one budget and fixed priority. See next example | No component can bypass the booking or period reconciliation |
| Vendor-specific and custom plans | Translate documented rules to a supported family and improve the fixture set before activation | Board, cycler or revolving variants stay disabled where compensation depends on position, enrollment or placement |

**Points and ranks.** Define Personal Volume as points from a Member's own eligible retail lines, Group Volume as eligible descendant volume aggregated under approved boundaries, and Commissionable Volume as the point stream used for a specific component. A possible test conversion is ₹100 of positive eligible base to 1 point, rounded down at the line. A ₹5,000 line yields 50 points. If the base shrinks to ₹4,000, reverse 10 points against its original volume record. Amounts in points never stand in for actual money owed. Define personal-volume window, leg diversity, active status, rank grace period, cancellation effect and approval date for each rank rule.

**Period caps and allocation.** Priority allocation is easiest to explain. In a proportional simulation, raw awards of ₹1,000, ₹250 and ₹250 against ₹1,200 are scaled by 0.8 to ₹800, ₹200 and ₹200. Rank matches and pools use the expressly approved pre- or post-cap amounts. Use remaining cap on each component, booking and period. An inactive recipient is skipped or compressed only as stated in the rule version.

### 4.5 Partial refund, hybrid replay and late events

**Personal and mentor refund.** On a ₹5,000 eligible base, an 8% Personal Sales Commission and 3% Mentor Commission give ₹400 and ₹150. A partial refund reduces the eligible base to ₹4,000, leaving ₹320 and ₹120. The reversals are ₹80 and ₹30. If already settled, preserve the ₹550 settlement and create ₹110 of approved recovery or offset. For multiple partial refunds, calculate the cumulative difference from the original eligible award using the chosen rounding method and subtract previously posted reversals. Always cap cumulative reversals at the original award.

**Hybrid test with branching states.** Start with B = ₹5,000, 30% cap, 20% personal, 5% mentor, a binary cycle worth ₹250 and a requested ₹200 Repeat Customer Bonus. Assume 200 left and 100 right eligible points, a 100:100 cycle, and only paid cycles consume volume. Apply personal → mentor → full cycle → repeat. The resulting awards are ₹1,000, ₹250, ₹250 and ₹0. Carry is 100 left, 0 right. Then a refund on the contributing left sale lowers B to ₹4,000 and invalidates 50 left points. In the sandbox replay, opening input becomes 150 left and 100 right. The replay budget is ₹1,200. Pay ₹800 personal and ₹200 mentor. A full ₹250 cycle no longer fits the ₹200 left. The repeat component receives ₹200 under this test policy. Carry becomes 150 left and 100 right. Post −₹200 personal, −₹50 mentor, −₹250 cycle, +₹200 repeat, a ₹300 net decrease. If the period is closed, use compensating entries in the authorized adjustment period and preserve the original run.

If a late retail event is accepted after cutoff under the next-open-period policy, give it a new immutable event ID and the original qualifying dates. For example, if it has ₹1,000 eligible base and only personal compensation applies under its frozen plan, it posts ₹200 in the next open period. Avoid reusing previously closed volume or silently rewriting paid awards. Route any batch mismatch through finance review.

## 5. Ledger, reconciliation and plan governance

| Operation | Illustrative entry or outcome |
|---|---|
| Provisional estimate | Record an estimate and trace only. Finance defines the point at which formal accrual is warranted |
| Approve ₹550 earned | Debit Commission expense ₹550, credit Member payable ₹550 |
| Prescribed withholding, hypothetical ₹50 | Debit Member payable ₹50, credit Tax withholding payable ₹50 |
| Settle remaining ₹500 | Debit Member payable ₹500, credit Cash or payout clearing ₹500. Match provider and bank reference at reconciliation |
| ₹110 refund correction before payout | Debit Member payable ₹110, credit Commission expense or the approved reversal account ₹110. Correct any existing withholding under finance policy |
| ₹110 correction after payout | Debit Member recovery receivable ₹110, credit Commission expense or approved reversal account ₹110. Recover only under an approved policy via cash or future payable offset |
| Payout return after settlement | Debit Cash or clearing, credit Member payable for confirmed returned amount. Review withholding and payout facts before reissuing |
| Duplicate callback | No new journal. Persist hit count and source reference |
| Late adjustment | Append a balanced journal in the authorized period referencing the original period, award and event |

Journals balance by currency, posted records are append-only, amendments have links and reason codes, and bank status never overwrites earnings calculations. Keep trip-supplier settlement, Customer refunds, Freelancer invoices/fees and Member payouts in separate subledger flows. The chart of accounts and statutory treatment require CA approval. Payout submissions use stable keys. An unknown provider result triggers a status query and reconciliation before retry. A batch closes only when balance, approval, transfer and bank evidence reconcile or approved exceptions are carried forward.

**Rule builder workflow:** Draft → validate → simulate → compliance review → finance approval → scheduled activation → retired. Changes publish new versions. Validate unsupported rule types, rate bounds, missing eligibility, zero denominators, graph cycles, disabled depth slots, overlapping assignments, cross-family incompatibilities, award stacking and budget exhaustion. Simulations show payout per sale and Member, carry balances, concentration, negative contribution, liabilities, rank distribution and differences across versions. Simulation runs have no permission to write payable journals or create payout instructions. Approval binds the exact plan settings and offer assignment. If settings change, the new version returns to review. A pause on future bookings does not delete accrued obligations.

**Pilot evidence:** Compare 20%, 25% and 30% total payout against at least two domestic and two international supplier quotes. Underwrite expected cancellations, FX shocks and discounts. Monitor conversion, repeat purchase, fulfilled-booking contribution, Member earnings distribution, timeliness and disputes. Break-even fulfilled bookings = fixed overhead ÷ weighted average retained contribution after compensation, when that average is positive. For example, ₹1,20,000 overhead ÷ ₹3,000 net contribution requires 40 completed bookings. Replay refunds and inventory failures before live approval.

## 6. Technology, data and execution contracts

### Launch stack

| Layer | Proposed stack | Selection note |
|---|---|---|
| Frontend | Next.js, React, TypeScript and accessible components | Responsive storefront and operational workspaces. Use Vite only if a separate portal genuinely needs it |
| Application | NestJS and TypeScript on a supported Node.js LTS | Modular API and workers in one codebase. Compare .NET or Spring Boot if finance integrations or team expertise favor them |
| Database | PostgreSQL on a supported major release | Primary source of truth. Use BIGINT paise or carefully scaled NUMERIC and decimal conversions, no floating-point money |
| Jobs and cache | PostgreSQL transactional outbox and worker jobs | Use durable retries and backoff. Redis only when rate limits, cache load or queue demand justifies it |
| Storage and search | S3-compatible private object storage and PostgreSQL search | Expiring document links, scans, strict object access. Search package content first |
| Integrations | Hosted checkout, payout adapter, email/SMS, supplier and accounting adapters | Evaluate providers including Razorpay against onboarding approval, sandbox, signing, idempotent payout behavior, settlement files and fees |
| Operations | Docker, Caddy or equivalent reverse proxy, CI, separate environments, OpenTelemetry, alerts and off-host backups | Favor managed PostgreSQL or an independently tested recovery setup; select the host after sizing |
| Testing | Unit/property tests, real PostgreSQL integration tests, Playwright, k6 | Verify browser-to-ledger journeys, concurrency and recovery |

Verify supported versions, regional availability and actual service agreements at procurement. See sources E–H. Do not assume a provider has approved the business model. Start with responsive web. Native apps can follow measured demand. Keep financial rules deterministic and auditable.

### Modules and key records

| Module | Principal records and constraints |
|---|---|
| Identity and access | Account, role assignment, agreement version, verification result, permission grants and authorization audit |
| Catalog, offer and fulfillment | Typed offer, itinerary version, departure, seat/room allotment, rate and policy version, allocation and fulfillment evidence |
| Commerce | Quote, hold, order, order line, traveler, amendment, invoice and credit note with frozen prices and policy |
| Payments and settlements | Payment attempt, provider event, capture, refund, invoice allocations, supplier statement, external reference and recon exception |
| Attribution and relationships | Attribution decision with one primary Member per line, sponsorship history, placement history, rank snapshot; prevent cyclic relationships and concurrent conflicting placement |
| Compensation | Plan family, component template, immutable plan/rule version, depth row, offer assignment, eligibility rule, simulation, approvals, eligible retail event, volume journal, calculation run, award, trace and adjustment |
| Ledger and payouts | Journal, journal lines, payable, tax and recovery references, payout batch/items, approvals and bank reconciliation |
| Support and compliance | Cases, grievance, evidence, holds, fraud review, Freelancer assignments and immutable audit trail |

Start with indexed adjacency relationships and recursive queries. Benchmark against closure tables before introducing write amplification. Query relationships by effective dates. Enforce uniqueness for booking reference, provider event key, attribution per line, award business key and payout retry key. Reserve and expire inventory using conditional atomic updates or short transactions that lock relevant rows in stable order. Avoid holding database locks across external calls. Test race conditions with real PostgreSQL.

### Representative API and event contracts

| Operation | Proposed API or event | Important behavior |
|---|---|---|
| Browse and hold | GET /departures, POST /quotes, POST /holds | Return totals, version and expiry; an expired quote is rejected clearly |
| Place and pay | POST /orders, POST /orders/{id}/payment-attempts, PaymentCaptured | Use a scoped idempotency key and request digest. Validate amount, currency and reference server-side |
| Amend, confirm and fulfill | POST /bookings/{id}/amendments and /fulfillment, FulfillmentVerified | Enforce permissions and valid state transition; audit evidence and changes |
| Refund | POST /orders/{id}/refunds, RefundSettled | Cap cumulative refundable value and allocate across affected lines |
| Member statement | GET /me/earnings, GET /me/payouts | Read scope, net/gross/hold details and traceable reasons |
| Commission configuration | POST /commission-plans, POST /commission-plans/{id}/versions, POST /commission-simulations, POST /commission-assignments | Validate settings, preview without posting, approve version and resolve exact assignment at booking |
| Commission processing | RetailSaleEligible, AwardPosted, AwardAdjusted | Deduplicate by source event, rule version, component and recipient. Freeze run inputs and retain offer precedence, depth, skipped-slot and cap decisions |
| Finance release | POST /payout-batches, /approve, /submit; PayoutReconciled | Authority separated; persist idempotency key and external reference before submission; confirm reconciliation |

A requested state-change errors with an actionable reason such as quote expired, inventory unavailable, duplicate reservation or unauthorized access. The event envelope includes ID, name, aggregate ID, captured/effective timestamps, schema version and correlation ID. Write domain state and its outbox event together. Consumers use deduplication, retry/backoff, a failed-event review queue and state validation for out-of-order events. Version public API contracts and retain trace data without sensitive secrets.

## 7. Security, acceptance tests and operating targets

- Enforce MFA for privileged roles, least privilege, role and record-level authorization, secure credentials, signed webhooks, throttling and audit. Store as little traveler and bank data as possible, encrypt sensitive material and restrict supplier sharing to delivery needs. Track access and recovery policies.
- Sample end-to-end tests: independent Customer checkout, duplicate-payment handling, last-seat contention, paid-but-expired hold, deposit balance, partial passenger refund, operator cancellation, cross-period refund, conflicting attribution, blocked self-dealing, duplicate refund, concurrent commission runs, low margin, rank boundary, carry replay, late event, missing bank match, payout returned and restore from backup.
- Assert balanced journals, complete traceability, no duplicate award or payout, net payables matching ledger and bank evidence, zero commission on enrollment, and no negative stock. Test depths 0/1/3, individual disabled rows, strict versus compressed payout, an explicit No commission override, and fallback priority. Recalculate an older booking after a plan change and prove it uses the original version. Verify that draft or simulated plans cannot post journals or payouts and that component stacking never breaches the applicable cap.
- Proposal for sizing: 5,000 Member accounts, 500 sessions at peak, 300 bookings/day, 50,000 eligible lines in a period, and all approved traversal depths tested including deeper stress cases. Targets to validate: 95th percentile internal quote API under 500 ms at pilot load excluding provider time, no oversell under concurrent sales, 50,000 eligible lines previewed within 30 minutes, recovery point within 15 minutes and recovery time within four hours. Set throughput baselines before selecting production hosting.
- Operational alerts: oversell or stale holds, stuck confirmations, missing payment events, failed payout attempts, ledger mismatch, queue lag, unresolved cancellation deadlines and backup restore checks.

## 8. Phased delivery and gates

| Phase | Scope and owner | Exit evidence |
|---|---|---|
| 0. Business specification | Owner, travel lead, finance, counsel | Real supplier models and four package margin sheets. Confirm who may earn, terms, tax responsibilities, prototype payout rules, and eligible sale definition |
| 1. Tour commerce | Product, operations and engineering | Domestic/international package catalog and pilot eligibility, public storefront, payments/refunds sandbox, booking and supplier workflows. Last-seat and partial-refund tests pass |
| 2. Member earnings, Freelancer workflows and essential controls | Finance, engineering and QA | Build Member attribution and statements, separate Freelancer assignments and fees, and the common rule, depth, offer assignment, simulation and double-entry foundation. Verify Direct, Sunflower / Unilevel and simple retail bonuses with reconciled simulated payouts |
| 3. Pilot with selected configurations | Operations, finance and support | Verify suppliers and providers, trace sampled bookings through fulfillment and refund, and approve the exact pilot plan and applicable offer assignments. Release live payouts separately after operational evidence and approvals |
| 4. Complete the advanced commission options | Compensation specialist, counsel, finance and QA | Bring Binary, Matrix, Hybrid, rank differential, breakaway, generations, matches, pools and custom combinations into the same controls. Each option can be activated independently after eligibility, caps, replay, refund and reconciliation tests and approvals |
| 5. Additional commerce | Product, operations and engineering | Physical products and additional services share checkout and ledger. Product delivery, service milestones, mixed carts and refund allocation verified |

Phases are gated by evidence and dependencies. Dates and costs need team size, vendor agreements and contractual review. No deployment or payout is authorized by this blueprint.

## 9. Requirements and verification status

| Requested item | Delivered in blueprint | Evidence or remaining decision |
|---|---|---|
| Agreed terminology, roles and professional team | Sections 1–2 | Member/Freelancer labels agreed. Dual-role permissions and Freelancer commercial scope pending |
| Domestic and international tours, then products/services | Sections 1 and 3 | Workflow and state model specified. Supplier agreements, true package economics and launch shortlist pending |
| Commission types and selection controls | Sections 4, 6 and 8 | Plan families, per-depth rules, offer precedence, simulation, approvals and examples specified. Active pilot configurations, exact vendor plan variants and approved rates pending |
| Unit economics and retained contribution | Sections 4–5 | Calculation examples, caps and refund adjustments. Package-level forecast, margin floors and provider costs pending |
| Finance, operations and security | Sections 3 and 5–7 | Journals, controls, operations and cases specified. Approval and implementation pending |
| Full frontend/backend technology | Section 6 | Launch stack proposed. Hosting, version pinning and provider approval pending |
| Phase plan and actual completion | Sections 7–9 | Design prepared. Build, load testing, sandbox integration and production verification pending |

## 10. Sources and scope of verification

- **A. India, principal rules.** [Department of Consumer Affairs, Consumer Protection (Direct Selling) Rules, 2021](https://consumeraffairs.gov.in/public/upload/files/232214_1732704293.pdf). See duties, disclosures, misleading representations, fees, customer referrals and prohibited arrangements.
- **B. India, amendment.** [Department of Consumer Affairs, 2023 amendment](https://consumeraffairs.gov.in/public/upload/admin/cmsfiles/whatsnews/The_Consumer_Protection_Direct_Selling_Amendment_Rules%2C_2023_whatsnews.pdf). See Rule 3 on seller networks and consideration from sale of goods or services.
- **C. E-commerce.** [Department of Consumer Affairs, rules index](https://consumeraffairs.gov.in/pages/consumer-protection-acts). Counsel should verify the relevant rules and later changes at go-live.
- **D. Privacy.** [MeitY commencement notification under the Digital Personal Data Protection Act](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf). Verify applicable provisions and dates for the planned launch.
- **E. Frontend.** [Next.js self-hosting guide](https://nextjs.org/docs/pages/guides/self-hosting).
- **F. API.** [NestJS documentation](https://docs.nestjs.com/).
- **G. Persistence.** [PostgreSQL numeric types](https://www.postgresql.org/docs/current/datatype-numeric.html) and [versioning policy](https://www.postgresql.org/support/versioning/).
- **H. Provider evaluation.** [RazorpayX bulk payout report](https://razorpay.com/docs/x/bulk-payouts/report/). Provider approval, payout access and behavior must be validated against an actual sandbox and contract.

The statutory sources inform the design. They do not constitute approval for a particular plan. The example tables and worked calculations can be converted into test fixtures when implementation is authorized.
