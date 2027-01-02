# Progress and hand-over

Status ladder per capability: `designed → implemented → verified (sandbox) → approved → assigned → active`.
Never report a higher step than the evidence shows.

## v0.29.0 · Phase 6: finance, payouts and recovery (DEC-40)

| Item | Status | Evidence |
|---|---|---|
| Ledger from evidence, checks, two-person entries, month closing, exports | verified (sandbox) | `apps/api/test/finance.test.ts`, `e2e/finance.spec.ts` |
| Payout batches by three people; declined, returned, unanswered, refunded after payment, replayed | verified (sandbox) | `apps/api/test/finance.test.ts` |
| A month of 50,000 lines, no difference, total by arithmetic | verified (sandbox) | `apps/api/load/period.ts` (run by hand) |
| Bank details, Payouts page for Members and Freelancers | implemented, verified locally | `e2e/finance.spec.ts`, `e2e/dashboards.spec.ts` |
| Nightly encrypted backup and restore rehearsal | implemented, verified locally | `scripts/tests/backup.test.mjs` |
| Same on the real server, copied to a second place | open (owner) | `bash scripts/server-backup.sh setup` |
| Incident plan; older release on the new database | written; checked locally | `docs/INCIDENTS.md`; 0.28.0 tests, 183 of 184 (the other asserts there are no payout tables) |
| Release of live payouts and their credentials | not approved (owner, CA, counsel) | `docs/research/finance-benchmark.md` |
| Bank upload file for paying by net banking | proposed, not built | |

## v0.28.0 · Phase 5: Commission Control Center (DEC-39)

| Item | Status | Evidence |
|---|---|---|
| Calculation: depths, strict and compressed, caps, floor, tiers, repeat, rounding (₹1,400 / ₹1,300 / ₹1,250) | verified (sandbox) | `apps/api/test/commission-engine.test.ts` |
| Versions, two-person approval, counsel gate, assignments, costs, preview without awards | verified (sandbox) | `apps/api/test/commission.test.ts`, `e2e/commissions.spec.ts` |
| Awards once per sale; refunds, cancellation, credit corrections, manual corrections, month closing | verified (sandbox) | `apps/api/test/commission.test.ts` |
| Member earnings, estimates, terms and CSV | implemented, verified locally | `apps/web/lib/my-space.test.mjs`, `e2e/dashboards.spec.ts`, screenshots |
| Any real plan: rates, costs, counsel's review | open (owner) | none approved, assigned or active |
| Ledger journals and payouts (Phase 6); Binary, Matrix and the other families (Phase 8) | not started | |
| Awards on add-ons, first-customer and seasonal awards | proposed, not built | |

## v0.27.0 · One signed-in area for Customers and Members (DEC-38)

| Item | Status | Evidence |
|---|---|---|
| Home with attention list and next trip; Trips; Payments and documents | implemented, verified locally | `apps/web/lib/my-space.test.mjs`, `e2e/booking.spec.ts` step 6, `e2e/dashboards.spec.ts`, screenshots |
| Business pages for Members: sales, share, statements, membership, questions | implemented, verified locally | `e2e/dashboards.spec.ts`, screenshots |
| Change your own name, mobile or email with your password; staff do the same with a reason | implemented, verified locally | `apps/api/test/identity.test.ts`, `e2e/account.spec.ts`, `e2e/dashboards.spec.ts` |
| Download a month's statement (CSV) | implemented, verified locally | `apps/web/lib/my-space.test.mjs` |
| Confirmation code to a new mobile or email | proposed, not built | needs real SMS or email sending |
| Earning amounts, adjustments (Phase 5); payouts (Phase 6) | not started | |

## v0.26.1 · The globe moves like the approved preview (DEC-37)

| Item | Status | Evidence |
|---|---|---|
| Tour keeps going on slow devices; sharp at rest; approved journey round the world; photographs slide in | implemented, verified locally (software rendering) | `e2e/earth.spec.ts` (moving tour), `apps/web/lib/globe.test.mjs` |
| The owner's own computer and phone | open (owner) | |

## v0.26.0 · Earth home page and the logo (DEC-36)

| Item | Status | Evidence |
|---|---|---|
| `home_layout` `earth` (default): globe of 96 famous places in the logo pin, kinds of places, search hand-over, still fallback | implemented, verified locally (desktop and phone sizes, software rendering) | `e2e/earth.spec.ts`, `apps/web/lib/globe.test.mjs`, screenshots |
| The quiet-trust content in the new design, light and dark; map of places on sale | implemented, verified locally | `e2e/home.spec.ts`, `e2e/private.spec.ts`, screenshots at 390, 834, 1440 and 1920 wide |
| Logo in header, footer, icons and shared-link picture | implemented, verified locally | screenshots |
| Real phones, Safari, screen reader; spelling Linkup369 or LinkUp369 | open (owner) | |
| Full-size original photographs | not started (before launch) | |

## v0.25.0 · Renamed to LinkUp369 (DEC-35)

| Item | Status | Evidence |
|---|---|---|
| New name on site, emails, agreements, guides; saved settings (migration 0019) | implemented, verified locally | `apps/api/test/migrator.test.ts` (0019), browser tests, screenshots |
| Move to linkup369.com with redirects (`scripts/server-domain.sh`) | implemented, verified in a simulated server with real Caddy | `scripts/tests/caddy-site.test.mjs`; the real move is pending (owner) |
| Registered company name, spelling "LinkUp369" | open question for the owner | placeholder kept |

## v0.24.0 · Phase 4: Member and Freelancer workspaces (DEC-34)

| Item | Status | Evidence |
|---|---|---|
| Member and Freelancer enrolment, agreements, resign, suspend (migration 0018) | implemented, verified (sandbox); applications switched off until counsel | `apps/api/test/member-workspaces.test.ts`, `e2e/members.spec.ts` |
| Sponsor history (append-only, no loops) | implemented, verified | member-workspaces sponsor case |
| Attribution `priority-v1` (code > link > repeat), conflicts, self-purchase, corrections by another person | implemented, verified | member-workspaces attribution cases |
| Eligibility `eligibility-v1` (pending/eligible/held/void, never payable) | implemented, verified | pure tests and payment/fulfil/hold case |
| KYC (PAN sealed, audited reveal) | implemented, switched off; real KYC provider not started | member-workspaces KYC case |
| Member page (earnings estimate, credited bookings, statements, disputes) | implemented, verified locally | `e2e/dashboards.spec.ts`, screenshot |
| Freelancer work orders and fee statements | implemented, verified | member-workspaces freelancer case |
| Staff Members and Freelancers desks | implemented, verified locally | build, `e2e/members.spec.ts` |
| Counsel review of agreements and switches; commission plans (Phase 5); payouts (Phase 6) | not started | |

## v0.23.0 · Phase 3: payments, delivery and aftercare in a sandbox (DEC-33)

| Item | Status | Evidence |
|---|---|---|
| Payment adapter (`sandbox` / `off`), test payment page, signed idempotent events, late and lost answers, sweeps | implemented, verified (sandbox) | `apps/api/test/payments.test.ts`, `e2e/booking.spec.ts` step 5 |
| Deposit / full / balance with server-fixed amounts; balance reminders | implemented, verified (sandbox) | payments.test journey |
| Offline payments recorded by one person, verified by another | implemented, verified | payments.test offline case |
| Cancellation (whole or some travellers) with frozen tiers; refunds with two people and Owner above threshold | implemented, verified (sandbox) | payments.test cancellation, threshold and lost-refund cases |
| Receipts, invoices, vouchers, credit notes (per financial year, TEST in sandbox) | implemented, verified locally | payments.test, browser test views a receipt |
| Substitution, add-ons, itinerary change, fulfilment, suppliers, manifests, recoveries | implemented, verified | payments.test supplier case |
| Phone bookings, automatic waitlist offers, booking texts (sandbox) | implemented, verified | payments.test waitlist case |
| Payments desk (exceptions, reconciliation), Suppliers desk, staff aftercare panel | implemented, verified locally | build, browser test opens the payments desk |
| Real payment company, real SMS, GST lines on invoices | not started (owner approval; CA) | |

## v0.22.0 · Quiet Trust website (DEC-32)

| Item | Status | Evidence |
|---|---|---|
| Quiet Trust home (`home_layout`, default `trust`; `classic` kept) with trip finder, ways to travel, departures, custom trips, privilege, places, undertakings, partners, people, contact | implemented, verified locally (desktop and phone) | build, typecheck, `e2e/home.spec.ts`, `e2e/private.spec.ts`, screenshots |
| Top bar and "Work with us" footer column | implemented, verified locally | `e2e/account.spec.ts`, screenshots |
| `/member-program` (no rates), `/travel-partners` (contact only) | implemented, verified locally | screenshots, build |
| Member area: My trips and My business | implemented, verified locally | `e2e/dashboards.spec.ts` |
| Polishing pass, partner application form, rates on the Member Program page | not started (owner; counsel for rates) | |

## v0.21.0 · people connecting people: share links (DEC-31)

| Item | Status | Evidence |
|---|---|---|
| Home "Passed from person to person" section, `home_passed` switch, placed on legacy saved orders | implemented, verified locally (desktop, phone, light, dark) | screenshots in `c369-0.21.0/`, page checks |
| Member share link `/s/<code>`, share buttons use it, Member page welcome and counts | implemented, verified locally | `apps/api/test/share-links.test.ts`, screenshots |
| `booking_share` frozen at hold (migration 0016, append-only, `latest-link-v1`, `share_window_days`, self_share) | implemented, verified (sandbox) | `share-links.test.ts` |
| "Shared with you by" line, Partner page | implemented, switched off; counsel to approve; privacy notice to mention the cookie | |
| Credits from shared bookings | designed (Phase 4), not built | |

## v0.20.0 · Wide Open homepage (DEC-30)

The public homepage defaults to the approved Wide Open concept. Website settings can restore the existing layout. The destination switcher sends searches through the live catalogue contract. The existing programme toggle governs the Member Program link and page. Uploaded hero photography takes precedence over the licensed editorial fallback.

Verification: production build and workspace typecheck passed. All 137 script, web and PostgreSQL API tests passed. The targeted Playwright run passed 17 browser tests, with the phone-only test skipped on desktop. It covered homepage search, destination controls, reduced motion, display modes, guest booking and Member sign-in and dashboard access in desktop and phone-sized Chromium. Production deployment remains an operator action.

## v0.19.0 · the world, connected: a living globe banner (DEC-29)

| Item | Status | Evidence |
|---|---|---|
| Globe banner: continents, photo windows at real places, arcs from India, tour, drag, card, controls | implemented, verified locally (desktop and phone, light and dark) | screenshots in `c369-0.19.0/`, `e2e/home.spec.ts` |
| `hero_style` setting (globe default, photo banner kept) | implemented, verified locally | typecheck, `e2e/home.spec.ts` |
| Thread between sections, coordinates on places, departures board | implemented, verified locally | screenshots, `apps/web/lib/places.test.mjs` |
| Real phones, Safari, screen-reader pass | not verified | |

## v0.18.0 · photographic website with a photo library (DEC-28)

| Item | Status | Evidence |
|---|---|---|
| Photo library setting, site photo upload (migration 0015), public only once shown | implemented, verified locally | `apps/api/test/site-photos.test.ts` |
| 40 stand-in photos (CC BY 2.0, credited on `/photo-credits`) | implemented; owner to replace before launch | `packages/contracts/src/photos.ts`, `npm run launch:check` |
| New home page (banner, feelings, story, journeys, globe of real places, destinations, private, closing), order as a setting | implemented, verified locally (desktop and phone, light and dark) | screenshots in the project folder `c369-0.18.0/`, `e2e/home.spec.ts` |
| Header over the banner, destinations panel, phone menu and search sheets | implemented, verified locally | `e2e/home.spec.ts`, `e2e/account.spec.ts` |
| Tour gallery and viewer; library photos on destination, style, list and private pages; lettered tile fallback | implemented, verified locally | screenshots, `e2e/storefront.spec.ts` |
| Launch check counts stand-ins and journeys without photos | implemented, verified locally | `scripts/tests/photo-check.test.mjs` |
| `shared_by_line`, `partner_page` switches | implemented, off; partner text needs counsel; share attribution not built | |
| Upload resizing, per-day photos, route maps, banner film upload | designed (DEC-28 proposals), not built | |

**Owner, before launch**: Website → Photo library: upload your own photos and pick them for the banner and each
place; `npm run launch:check` lists what is left.

## v0.17.0 · website audit gaps fixed; launch items ready to switch on (DEC-27)

| Item | Status | Evidence |
|---|---|---|
| Placeholders hidden from travellers; `npm run launch:check` | implemented, verified locally | `apps/web/lib/site.test.mjs`, `e2e/trust.spec.ts`, screenshots |
| "Talk to us" (header, phone bar, tour help box, Contact page, custom-trip form) | implemented, verified locally; owner to enter real phone, WhatsApp and email | `apps/api/test/traveller-trust.test.ts`, screenshots |
| Tour trip facts, stays, documents, FAQs; cancellation ranges; share, shortlist, print | implemented, verified locally; staff to fill each tour | `traveller-trust.test.ts`, screenshots |
| Automatic price, plain statuses, phone step bar; passport and GSTIN details on journeys abroad | implemented, verified locally | `e2e/booking.spec.ts`, `traveller-trust.test.ts`, screenshots |
| Destination, travel-style and shortlist pages | implemented, verified locally; owner to add region photos and intros | screenshots |
| Reviews (switched off until `reviews_enabled`) | implemented, verified locally (API) | `traveller-trust.test.ts` |
| Search engines: metadata, structured data, sitemap, robots (closed until `search_indexing`) | implemented, verified locally | build output, page checks |
| Contrast and phone performance fixes | implemented, verified locally | axe on 13 pages, light and dark |
| Online payment, passport copies, other currencies, other languages | designed (DEC-27 proposals), not built | |

**Owner, before launch**: run `npm run launch:check` on the server and fill what it lists: contact phone, WhatsApp and
email, company identity and grievance officers, legal pages with counsel, `reply_promise`, `memberships`, `team`,
region and tour photos; then switch on `search_indexing`, and `reviews_enabled` when the first journeys end.

## v0.16.0 · the public website rebuilt for travellers (DEC-26)

| Item | Status | Evidence |
|---|---|---|
| Light, dark and device modes with a header switch; device by default | implemented, verified locally | `e2e/home.spec.ts`, `apps/api/test/private.test.ts`, screenshots |
| New home page: night-sky banner and globe, promises, regions, departing soon, ways to travel, closing orbits | implemented, verified locally (desktop and phone, both modes) | screenshots, `e2e/home.spec.ts` |
| Region browsing on the home page and the tour list | implemented, verified locally | `tour-filter.test.mjs`, `e2e/home.spec.ts` |
| Traveller copy on home, tour, help and about pages; seeded old texts replaced (0013) | implemented, verified locally; owner to read and adjust | screenshots |
| Prices in other currencies, other languages, region photos | designed (DEC-26 proposals), not built | |

## v0.15.0 · noir and gold redesign with Private Travel & Experiences (DEC-25)

| Item | Status | Evidence |
|---|---|---|
| Noir and gold theme (default), ivory theme kept as a setting | implemented, verified locally (desktop, phone, light theme screenshots) | `e2e/private.spec.ts`, screenshots |
| New structure: crests, side headings, taglines, icon rows, gold arcs with travelling light | implemented, verified locally | screenshots |
| Private Travel & Experiences page, menu link and home feature, all texts as settings | implemented, verified locally; owner to confirm texts and add a photo | `e2e/private.spec.ts`, `apps/api/test/private.test.ts` |
| Private consultation request to the Enquiries desk (reference, consent, robot trap, audit) | implemented, verified locally | `apps/api/test/private.test.ts`, `e2e/private.spec.ts` |
| Acknowledgement email, reply templates, assignment, separate permission | designed (DEC-25 proposals), not built | |

## v0.14.0 · signature effects: the connected universe (DEC-24)

| Item | Status | Evidence |
|---|---|---|
| 3-6-9 emblem (banner, headings, footer, site icon) and "The meaning of 369" | implemented, verified locally; meanings to be confirmed by the owner | `e2e/home.spec.ts`, screenshots |
| Turning globe with arcs and pulses; energy field; scroll reveal | implemented, verified locally (desktop, phone, reduced motion) | `e2e/home.spec.ts`, recording |
| Effect switches and speed in Website settings | implemented, verified locally | `apps/api/test/home.test.ts` |
| Real destination points on the globe; first-visit emblem intro | designed (DEC-24 proposals), not built | |

## v0.13.0 · the customer journey, end to end (DEC-23)

| Item | Status | Evidence |
|---|---|---|
| Tour search: where, month, travellers, budget, length, style, order; removable filters; result count | implemented, verified locally | `tour-filter.test.mjs`, `e2e/home.spec.ts` |
| Tour page as a decision page (facts, section menu, dates table, cancellation table, help box, phone bar) | implemented, verified locally (desktop and phone) | screenshots, `e2e/booking.spec.ts` |
| Booking panel steps, room check, honest low-seat alert | implemented, verified locally | `e2e/booking.spec.ts` |
| Checkout progress, error list, lead traveller as contact, hold warning | implemented, verified locally | `e2e/booking.spec.ts` |
| After the request: next steps, save and print, help with reference, recovery after a hold ends | implemented, verified locally | screenshots |
| Not found (404 kept) and error pages | implemented, verified locally | `e2e/access.spec.ts`, `e2e/dashboards.spec.ts` |
| Journey settings (order, budgets, low-seat alert, next steps) | implemented, verified locally | `apps/api/test/home.test.ts` |
| Departure calendar, shortlist, compare, reviews, screen-reader test by a person | designed (DEC-23 proposals), not built | |

## v0.12.0 · classic look for the public website (DEC-22)

| Item | Status | Evidence |
|---|---|---|
| Classic visual system (serif headings, navy, ivory and gold, labels, rules) on every public page | implemented, verified locally (desktop and phone) | `e2e` 26 passed, screenshots |
| Accreditations strip, testimonials, specialists section | designed (DEC-22 proposals), waiting on real facts (owner) | |

## v0.11.0 · home page redesign, operator credit, selling models (DEC-21)

| Item | Status | Evidence |
|---|---|---|
| New public look, header with phone menu, footer | implemented, verified locally (desktop and phone) | `e2e/home.spec.ts`, screenshots |
| Home page sections from Website settings (banner search, reasons, departing soon, destinations, styles, who does what, custom trip) | implemented, verified locally; owner's photos pending | `e2e/home.spec.ts`, `home.test.ts` |
| Tour list search and filters (q, month, travellers, style, category) | implemented, verified locally | `tour-filter.test.mjs`, `e2e/home.spec.ts` |
| Operator named on tour cards and pages (setting) | implemented, verified locally | `home.test.ts` |
| Holiday styles on tour versions | implemented, verified locally | `home.test.ts` |
| Selling model per tour: principal, agent, marketplace (marketplace saved from the next release); default setting | implemented, verified locally; tax, contracts and payouts per model not built (counsel and CA) | `home.test.ts` |
| Operator records (legal details, checks, contract, payouts), marketplace seller details | designed (DEC-21 proposals), not built | |

## v0.10.0 · trust and legal pages (DEC-20, website plan W1)

| Item | Status | Evidence |
|---|---|---|
| Footer on every page: help and legal links, registered company details | implemented, verified locally (desktop and phone) | `e2e/trust.spec.ts` |
| Legal identity settings with marked placeholders and a staff warning | implemented, verified locally; real values pending (owner) | `apps/api/test/trust.test.ts` |
| Versioned legal and help pages, effective dates, second-person publishing | implemented, verified locally; legal texts are placeholders until counsel approves (owner) | `trust.test.ts`, `e2e/trust.spec.ts` |
| Complaints: ticket, email, tracking, staff queue, 48-hour and 30-day timers, overdue flags | implemented, verified locally (sandbox email) | `trust.test.ts`, `e2e/trust.spec.ts` |
| Hidden tours (off the public site and not bookable) | implemented, verified locally | `trust.test.ts` |
| Website plan W2 to W5 (storefront quality, Partner zone, pay and prepare, discovery) | designed (project doc), not built | |

## v0.9.0 · customer-ready storefront (DEC-19)

| Item | Status | Evidence |
|---|---|---|
| Tour photos: storage adapter (local disk), upload with type and size checks, library per tour, photos reviewed with the version, public only once published | implemented, verified locally | `apps/api/test/storefront.test.ts`, `e2e/storefront.spec.ts` |
| Website texts as settings (name, tagline, intro, contact, hours, address, featured tours) with audit | implemented, verified locally | `storefront.test.ts`, `e2e/storefront.spec.ts` |
| Home page: hero, featured tours with photos, how booking works, contact; status table moved to Developer | implemented, verified locally (desktop and phone screenshots) | `e2e/account.spec.ts`, `e2e/storefront.spec.ts` |
| Booking emails through an outbox; sandbox default, SMTP adapter, retries, desk list and "Send again" | implemented, verified locally (sandbox; SMTP against a local mail server); real provider not chosen yet (owner) | `storefront.test.ts`; `server-email-test.sh` against `smtp-server` |
| Desk status words with counts (gap 22); departure table and phone-width overflow (gap 20) | implemented, verified locally | `e2e/booking.spec.ts` (mobile) |
| Photos backup with each deploy; `StateDirectory` for the API | implemented, verified by `bash -n`, shellcheck, unit test; server deploy pending (owner) | `scripts/tests/systemd-units.test.mjs` |

## v0.8.1 · fix: clean web restarts logged as failures

| Item | Status | Evidence |
|---|---|---|
| Web unit treats exit 143 on SIGTERM as success; status shows errors since the live release only | implemented, verified locally; server deploy pending (owner) | `scripts/tests/systemd-units.test.mjs`, `systemd-analyze verify` |

## v0.8.0 · usable staff area (DEC-18)

| Item | Status | Evidence |
|---|---|---|
| Staff menu and split staff pages (overview, accounts, access, audit) | implemented, verified locally | `e2e/dashboards.spec.ts`, `e2e/access.spec.ts` |
| Developer holds every control except one side of each duty pair | implemented, verified locally | `apps/api/test/staff-area.test.ts` |
| Sent-back versions with note; duplicate-date guard; departure discount | implemented, verified locally | `staff-area.test.ts` |
| Operator guide and gap review | written, checked against code and a browser walk | `docs/OPERATOR-GUIDE.md`, `docs/GAP-REVIEW-0.7.md` |

## v0.7.0 · Phase 2 (tour catalogue and first booking journey), first slice

| Build-plan item (Phase 2) | Status | Evidence |
|---|---|---|
| Staff draft/review/publish tours: itinerary, domestic/international, occupancy and child prices, add-ons, cancellation policy (versioned) | implemented, verified locally | `apps/api/test/booking.test.ts`, `e2e/booking.spec.ts` |
| Departures: seats, rooms, supplement, allotment, open/closed | implemented, verified locally | same |
| Public catalogue and tour detail | implemented, verified locally | `e2e/booking.spec.ts` (desktop and phone) |
| Quote (server-priced, itemised) → hold with expiry → checkout without enrollment | implemented, verified locally | same |
| No double-booking under concurrency; expired holds release once | implemented, verified locally | `booking.test.ts` (concurrent holds; three concurrent sweeps) |
| Booking keeps agreed price and policy snapshot | implemented, verified locally | `booking.test.ts` (reprice and republish) |
| Booking desk queue, customer booking status, sold-out, expired, waitlist | implemented, verified locally | both |
| Booking options with defaults (DEC-17) | implemented, verified locally | `booking.test.ts` |
| Automatic waitlist offers, staff-created bookings, region/branch on bookings | designed, not built | DEC-17 proposals |
| Payments, invoices, vouchers, refunds, cancelling confirmed bookings | built in 0.23.0 (sandbox) | DEC-33 |

Phase 2 exit evidence (build plan): operator publishes a departure and a Customer reserves it through the UI (browser
test); two concurrent attempts at the last seat give one reservation (API test); expired holds release capacity once
(API test); the booking keeps the agreed price and policy (API test). Owner's review of the screens is still open.

## Phase 1 (engineering foundation) at v0.6.0

| Build-plan item (Phase 1) | Status | Evidence |
|---|---|---|
| Workspace: apps/web, apps/api, packages/contracts, migrations, tests | implemented, verified locally | `npm run build`, `npm test` |
| Health/readiness, PostgreSQL connection, migrations, logs with request ids | implemented, verified locally | `apps/api/test/*.test.ts` (12 tests, real PostgreSQL 16) |
| Seeded demo roles | implemented | `server-admin.sh seed-demo` / `npm run users -- seed-demo` (refused in production) |
| Sign-in, sessions, roles, record authorization | implemented, verified locally | `apps/api/test/identity.test.ts`, `e2e/account.spec.ts` |
| Dashboards: Developer, Admin, Member (+ Customer, Freelancer) with separate sign-in pages | implemented, verified locally | `e2e/dashboards.spec.ts` |
| Sign-in by Member ID, mobile, email or user ID; temporary passwords; password change | implemented, verified locally | `identity.test.ts`, `e2e/*.spec.ts` |
| Two-step sign-in (TOTP), optional per account (owner, DEC-14) | implemented, verified locally | `identity.test.ts` (RFC 6238 vectors), `e2e/account.spec.ts` |
| Granular admin permissions: catalogue, built-in and custom permission sets, approved access with end dates, separation of duties (DEC-15) | implemented, verified locally | `apps/api/test/access.test.ts`, `e2e/access.spec.ts` |
| Permission options (DEC-16): Owner, scopes, amount limits, eligible mode, two-step required for approvals; each a setting | implemented, verified locally | `apps/api/test/access-options.test.ts`, `e2e/access.spec.ts` |
| Approval for activations, access reviews, masked fields with reveal, SoD exceptions | designed, not built | DEC-16 proposals |
| CI: type checks, unit + PostgreSQL integration tests, build, smoke, browser smoke | implemented | `.github/workflows/ci.yml` |
| Separate local / test / staging / production data and credentials | partly: local + test databases; production on server | staging not set up |
| Storage adapter for private documents | not started | |
| Docs: local run, decisions, first schema; empty-database dry run | implemented | README, DECISIONS, `0001_foundation`, migration tests on an empty database |
| Server install / deploy / rollback | implemented, verified in a simulated server | real server run pending (owner) |

Phase 0 (business decisions: sample offers, margin sheets, roles, legal and financial register) is owned by the
business and is not started in this repository. Open decisions: `docs/specs/LinkUp369-Working-Instructions.md` §7.

## Next tasks (one per branch)
0. Operator records (owner: services are outsourced; DEC-21): operator accounts with legal name, GSTIN, address,
   contacts, licences, checks before going live, contract, payout account and default selling model; marketplace
   seller details on tour pages (E-Commerce Amendment Rules from 1 Jan 2027); tax treatment per model after counsel/CA.
0. Website plan W2 (storefront quality: own photos, tour page facts strip and essential trip information, filters,
   destination and theme pages, custom trip request); owner fills the placeholders and gets counsel's texts.
1. Access reviews and masked fields with audited reveal (with the Member/KYC screens), approval for activations.
2. Storage adapter for private documents.
3. Staging environment (separate database and settings) on the same server.
4. Phase 3 follow-ups (DEC-33): a real payment adapter once the owner approves a provider and its keys; GST lines on
   invoices after a CA reviews them; DLT-registered SMS gateway; payment links by text.
5. Phase 2 follow-ups: desk search and booking detail page (gap 11), row editors for the tour form (gap 14),
   forgot-password by email (gap 15). Staff bookings, waitlist offers and SMS were built in 0.23.0.
6. Storefront follow-ups (proposals, DEC-19): S3-compatible photo storage, image resizing, email wording as settings.

## Hand-over notes
- 0.29.0 (Claude): DEC-40. API `apps/api/src/finance/`: `ledger.posting.ts` (evidence to journals; a new kind of money event needs a
  branch in `PENDING` and in `lines`), `payables.ts` (who can be paid and why not), `payout.service.ts`, `payout.provider.ts` (a live
  company is a new class plus a value in `config.ts`), `ledger.service.ts` (checks, entries, months, exports), `ops.service.ts`
  (jobs, backups, alerts). Every timer goes through `common/jobs.ts`. `AttributionService.workOut` reads many bookings at once.
  Backups: `scripts/server-backup.sh`, `scripts/lib/backup.sh`, units in `deploy/systemd/`. Load check: `apps/api/load/period.ts`.
- 0.28.0 (Claude): DEC-39. API `apps/api/src/commission/`: `engine.ts` (pure calculation), `commission.facts.ts` (which plan, costs,
  sponsor line), `commission.service.ts` (awards, corrections, months, Member views), `plan.service.ts` (versions, assignments,
  costs, previews). `freezePlan` runs inside checkout. Contracts `packages/contracts/src/commission.ts`. Web
  `components/commission/`, `lib/plan-draft.ts`; `useRun` and `NoteAction` moved to `components/DeskTools.tsx`. Phase 6 reads
  `commission_entry` and must leave out rows with `test = true`. Entries are append-only and only ever land in the current month.
- 0.23.0 (Claude): DEC-33. API `apps/api/src/payments/` (provider adapter: `provider.ts`, `sandbox.provider.ts`,
  `off.provider.ts`; pure money rules in `money.ts` and `books.ts`, unit-tested; `payment.service.ts`,
  `refund.service.ts`, `document.service.ts`, `payment.controller.ts`) and `apps/api/src/aftercare/` (changes,
  suppliers, manifests, phone bookings, `waitlist.offers.ts`). Texts: `notify/sms.adapter.ts`, templates in
  `notify/templates.ts`. Web: `BookingMoney`, `SandboxPay`, `DocumentView` (customer), `BookingAftercare`,
  `PaymentsDesk`, `SupplierDesk`, `PhoneBookingForm` (staff). Migration 0017. New booking options are rows in
  `booking_setting` and show on the desk by themselves. A live provider is a new class implementing
  `PaymentProvider`; `config.ts` refuses any `PAYMENT_PROVIDER` other than sandbox/off until one exists.
- 0.15.0 (Claude): DEC-25. Theme tokens at the top of `globals.css` (`--surface`, `--btn`, `--deep`, tints) restated
  under `html[data-theme='noir']`; the "0.15.0 noir and gold" block holds crests, arcs, icon rows and the private page.
  `components/Ornament.tsx` (Crest, SideHead, Tagline, Arcs), `components/LineIcon.tsx` (names in `LINE_ICONS`,
  `iconLine()` in contracts), `app/private/page.tsx`, `components/PrivateEnquiry.tsx`; desk `app/admin/enquiries`,
  `components/EnquiryDesk.tsx`; API `site/enquiry.service.ts` and `enquiry.controller.ts`; migration 0012.
- 0.14.0 (Claude): DEC-24. `components/Emblem.tsx` (pure SVG), `components/Universe.tsx` (one canvas; modes `globe`
  and `field`; seeded random so it is the same each visit; stops off screen and in background tabs; reduced motion or
  `fx_speed: still` draws one frame), `components/Reveal.tsx` (adds `reveal-on` to the page, then `is-in` per block;
  CSS hides only under `reveal-on`). `app/icon.svg` is the site icon. Styles: the "0.14.0 connected universe" block.
- 0.13.0 (Claude): DEC-23. Search and order in `lib/tour-filter.ts` (pure; budget held in paise, typed in rupees in
  the address; `ORDERS` is typed against `TourSort`); tour list `app/tours/page.tsx`; tour page `app/tours/[code]/page.tsx`
  (`?departure=` preselects a date in `BookingForm`); checkout and after-request in `components/BookingView.tsx`
  (`Desk` props from `deskOf(site)` in `lib/session.ts`); `app/not-found.tsx`, `app/error.tsx`. Do not add a
  `loading.tsx` above a route that calls `notFound()`: streaming would turn its 404 into 200. Styles: the
  "0.13.0 journeys" block in `globals.css`.
- 0.12.0 (Claude): DEC-22. Visual change only: the "0.12.0 classic look" block in `globals.css` (variables in
  `:root`), section labels in `app/page.tsx`, fonts `@fontsource-variable/inter` and `cormorant-garamond`.
- 0.11.0 (Claude): DEC-21. Home page `app/page.tsx` (sections read Website settings; destinations come from the public
  tour list); header in `app/layout.tsx` (browse links twice: inline on wide screens, `details.menu` on phones);
  `components/BrandName.tsx`; tour search in `lib/tour-filter.ts` (pure, tested); `TourPublic.operator` and
  `sellingModel` set in `CatalogService.publicList`; `tour_version.styles`; `SELLING_MODELS` in contracts. Fonts come
  from `@fontsource-variable/*` packages. New public styles are the "0.11.0 redesign" block in `globals.css`.
- 0.10.0 (Claude): DEC-20. `apps/api/src/site/pages.service.ts` (versions, `live()` picks the newest published
  version effective today in India, else `DEFAULT_PAGE_BODIES` in `pages.defaults.ts`), `grievance.service.ts`
  (ticket, timers fixed at arrival from the settings, events, emails via `NotifyService.enqueueGrievance`),
  `pages.controller.ts`. Page slugs live in `SITE_PAGES` (contracts); the web route `app/[page]` serves only those.
  `hidden_tours` is checked in `CatalogService.publicList` and `BookingService.quote`. Footer: `components/SiteFooter.tsx`.
  Notification rows now have either `booking_id` or `grievance_id`; "Send again" is for booking emails only.
- 0.9.0 (Claude): DEC-19. `apps/api/src/media/` (MediaStore adapter, upload, visibility), `apps/api/src/site/`
  (website settings), `apps/api/src/notify/` (outbox: `enqueue` inside the booking transaction, `dispatch` worker,
  SMTP/sandbox senders, templates). New booking events that should email the customer call `notify.enqueue` in the
  same transaction with a new template name. `tour_version.images` is part of the draft schema and reviewed like any
  field; `checkTourImages` keeps a version to its own tour's photos. Photo uploads are raw bytes read by the middleware
  in `app.ts`. `Booking.notices` is filled only on staff reads (`load(id, true)`).
- 0.8.1 (Claude): `next start` exits 143 on SIGTERM; `SuccessExitStatus=143 SIGTERM` in the web unit keeps restarts out
  of the error list. `server-status.sh` reads warnings since the live release's `ACTIVATED` time. Keep both if units change.
- 0.8.0 (Claude): DEC-18. Staff pages share `components/StaffNav.tsx` (`STAFF_AREAS`: one entry per area with the
  permission that opens it) and `lib/staff.ts` `requireStaff`; add new staff pages there. `AdminConsole.tsx` now exports
  sections (accounts, access, audit, roles). Developer grants come from `0008`; keep the duty-pair exclusions in sync
  with `CONFLICTS` (`staff-area.test.ts` fails otherwise). `TourAdmin.returned` carries a sent-back version.
- 0.7.1 (Claude): docs only. `docs/OPERATOR-GUIDE.md` is the owner-facing guide: update it in the same pull request
  whenever a screen, button, route, role default or script message it describes changes. `docs/GAP-REVIEW-0.7.md` lists
  the proposed 0.8.0 / 0.9.0 work; items move into the task list only after the owner approves.
- 0.7.0 (Claude): Phase 2, DEC-17. `apps/api/src/catalog/`: `CatalogService` (versions, departures, public view),
  `BookingService` (quote, hold, releaseExpired, checkout, desk). Capacity only changes through conditional updates on
  `departure` counters inside the transaction that changes the booking status; keep it that way. Guest access is the
  link token (`?t=`), hashed in `booking.guest_token_hash`. Booking options are in `booking_setting`
  (`loadBookingSettings`). Staff reads use `inScope`. The e2e creates its staff through `apps/api/dist/cli/users.js`.
- 0.6.0 (Claude): DEC-16. Owner's standing rule: ship a standard default, keep every option built and switchable.
  `apps/api/src/identity/policy.ts` holds the pure rules (`resolve`, `inScope`, `amountAllowed`); settings come from
  `access_setting` (`loadSettings`). Use `inScope(principal.scopes[code], …)` in every Phase 2 list/read and
  `AccessService.checkAmount` before any money approval. Test suites that are not about two-step sign-in set
  `two_step_required` to `[]` in `before`.
- 0.5.0 (Claude): permissions (DEC-15). Guard decorators: `@Public`, `@SignedIn`, `@Can(code)`; a route without one
  answers 403. Add new permissions in `packages/contracts` AND a migration (a test compares the two). Conflict pairs
  live in `CONFLICTS`; checks run when a set is drafted/published, a role is given and access is requested/approved.
  Developer-above-Admin stays role-based (TOP_ROLES).
- 0.4.0 (Claude): owner's sign-in decisions (DEC-14). `DATA_KEY` is generated by the deploy script; tests use a fixed
  key (helpers.ts). Code-only rollback to 0.3.0 breaks screens only for accounts without an email.
- 0.3.0 (Claude): dashboards per the owner's definition. Later-phase panels list their phase; give the owner's own account
  the Developer role with `server-admin.sh grant <email> developer`. Account search is server-side; last-Admin and
  last-Developer checks are serialised with an advisory lock. Rolling back to 0.2.0 needs the Developer role removed
  first (docs/DEPLOY.md, "Roll back").
- 0.2.0 (Claude): identity and access. Staff roles can be granted, but MFA is not built yet: grant staff roles only to
  people who need them until 0.3.0.
- 0.1.0 (Claude): foundation and deploy workflow. Not verified on core-node yet; first run commands are in `docs/DEPLOY.md`.
