# Changelog

One entry per release, newest first. Heading: `## [x.y.z] · YYYY-MM-DD · Agent: <name>`. Each entry is the hand-over
note for the next agent or person: what changed, decisions (DEC), what was verified and what was not, what is next.
Rules: `AGENTS.md`.

## [0.29.0] · 2027-01-02 · Agent: Claude
- **Payouts, finance ledger and backups outside the server, build plan Phase 6** (owner, 2 Jan: "proceed to phase 6, build - merge -
  push - give command to update"; DEC-40). **No real money can be sent:** there is no live payout company, and on the live server
  payouts are off until the owner approves one.
  - **Finance** in the staff menu (`/admin/finance`): checks that compare the books with sales, payouts and the bank; payouts; bank
    details; ledger with entries by two people and exports; supplier bills and payments; closing months; settings.
  - **Ledger:** double entry, append-only, written only from evidence and never twice.
  - **Payouts** in batches by three different people. Everyone left out is listed with the reason. A declined, returned or unanswered
    payout, and a refund after payment, end in the right balance. The bank statement has the last word.
  - **Members and Freelancers** have a Payouts page: what is owed, what waits and why, each payout, and their bank details (closed until
    the Owner opens it).
  - **Backups:** `scripts/server-backup.sh` (`setup`, `show-key`, `run`, `status`, `test-restore`) and a nightly timer. Encrypted before
    they leave the server. Late copies, missing rehearsals and silent background jobs are shown on Finance and the Developer page, and
    emailed when an address is set.
  - **When something goes wrong:** `docs/INCIDENTS.md`.
- Faster with many sales: bringing eligibility up to date for 12,500 sales takes 0.5 s instead of about 27 s (every minute and on every
  Finance page).
- Migration 0021 (additive). New settings: `PAYOUT_PROVIDER`; `BACKUP_DEST` and `BACKUP_PASSPHRASE` (made by the scripts).
- Verified: see the pull request; a sandbox month earned, closed, paid, confirmed and reconciled without a difference; 50,000 commission
  lines for 2,000 Members (`apps/api/load/period.ts`), total checked by arithmetic; a real encrypted backup restored; the 0.28.0 tests
  on the new database (183 of 184; the other one asserts that payout tables do not exist yet).
- Not verified: a real payout company, bank statement or settlement file; the nightly timer and the SSH and cloud copies on the real
  server; the CA's and counsel's points in `docs/research/finance-benchmark.md`; Safari, a real phone, a screen reader.
- Next: owner sets up the second backup place and runs the rehearsal; CA and counsel decisions; then a live payout adapter or a bank
  upload file (proposal); build plan Phase 7.

## [0.28.0] · 2027-01-02 · Agent: Claude
- **Commission Control Center, build plan Phase 5** (owner, 2 Jan: "ok proceed to phase 5"; DEC-39). Nothing is paid and **no rate is
  set**: until two people approve a plan, its use and the tour's costs, every sale awards nothing.
  - **Commissions** in the staff menu (`/admin/commissions`), four tabs. **Plans:** Direct and Sunflower / Unilevel, versions, the
    depth editor (on or off, percentage, fixed per booking or traveller, monthly tiers, base, limits, own sales, order), strict or
    compressed, deepest paid step apart from the search limit, repeat bookings, caps, company floor; the plan in words with
    warnings; changes since the last version; preview on a described sale, a real booking, after a refund, and over past bookings.
    **Where plans apply:** departure, tour, category, company default, or an explicit "No commission". **Costs** per tour or
    departure. **Earnings:** months, entries, how each was worked out, sales waiting for a person, corrections, closing a month.
  - Every step has two people. A plan that pays beyond the seller cannot go live until counsel's review of that exact version is
    recorded by someone other than its author.
  - A booking freezes its plan, costs and terms at checkout. Awards are calculated once the sale is eligible, never twice; a refund,
    cancellation or credit correction adds a change in the current month. A Member who bought the trip is skipped.
  - Members: earnings by month with reasons and a CSV, an earning or estimate per sale, and the terms of each tour on Share.
- Negative rupees now read "-₹196", and paise show two digits ("₹80.40"), everywhere.
- Migration 0020 (additive). New grants: finance preparer and Owner read plans; the Owner reads earnings. New option
  `earnings_estimates` (on). Bookings made before this release have no frozen plan and earn nothing.
  - From the automatic review: corrections shrink with the sale's budget and leave with a moved credit; sales waiting for costs never
    block later ones; the replay over past bookings keeps monthly limits and tiers.
- Verified: see the pull request; the build plan's ₹1,400, ₹1,300 and ₹1,250 examples, skip against compression, No commission,
  later versions, repeated and parallel calculation, refunds, month closing; browser tests on desktop and phone sizes.
- Not verified: real rates, costs and counsel's review (owner), real payments, a real phone, Safari, a screen reader, the live server.
- Next: the owner's costs and rates, counsel's review, then Phase 6 (ledger, payout batches). Binary, Matrix and the other
  families stay in Phase 8. Proposals: awards on add-ons, first-customer and seasonal awards.

## [0.27.0] · 2026-12-29 · Agent: Claude
- **One signed-in area for Customers and Members** (owner, 29 Dec: "lets start build user/member dashboard"; DEC-38). It
  replaces the long single Member page and the Customer page that still said "arrives with Phase 3" for payments and
  documents that have worked since 0.23.0.
  - **Home** (`/customer`, `/member`): "Needs your attention" (seats on hold, deposit or balance to pay, agreement to accept,
    suspension, KYC while it is on, a new answer), the next trip with its photograph and the days to go, and for Members their
    credited sales in states and their link. The list is worked out in `lib/my-space.ts` from facts the API returns.
  - **Trips** (`/customer/trips`) and **Payments and documents** (`/customer/payments`: what is due, every receipt, invoice,
    voucher and credit note to open or print, payments and refunds).
  - **Business**, Members only: `/member/sales` (filter by state or month), `/member/share` (link, Member ID, trips on sale with
    share buttons), `/member/statements`, `/member/membership`, `/member/questions`. Later-phase panels stay listed with
    their phase under Statements.
  - The menu stands at the side on wide screens and in two short rows on phones; tables become labelled blocks on phones
    (before, the credited bookings could not be read there).
  - Someone with only their own area goes straight to it after sign-in; people with staff or Freelancer access still choose.
  - A Customer sees nothing about the Member Program in this area, because buying never asks anyone to join.
- Fixes: the two signed-in header buttons were cut off (now one, with the first name; the phone menu opens the area too); the
  globe on the home page no longer offers "See trips" where every trip is sold out (the search then found nothing);
  the question and PAN forms keep no old text after sending; a signed-in person's booking page links back to their trips.
- **The missing pieces** (owner, 29 Dec: "proceed to build missing"):
  - **Change my details** on Profile: name, mobile and email, confirmed with the password (`POST /api/auth/details`). One way to
    sign in must stay; an address or number used by another account is refused; a wrong password counts as a failed sign-in.
  - **Change details** on each row of Accounts: the same plus the user ID, for staff who may already reset passwords
    (`access.users.update`), with a reason (`POST /api/admin/accounts/:id/details`). Not their own account there, and only a
    Developer changes an Admin, Developer or Owner account. Both record `account.details_changed`, addresses and numbers masked.
  - **Statement download**: one CSV per month (`/member/statements/YYYY-MM`), customers by initials, sale values labelled as not earnings.
- No migration; two new API routes; no change to money, attribution, eligibility or permissions.
- Verified: see the pull request; typecheck, build, script, web and API tests, browser tests on desktop and phone sizes, with new
  ones for the menu, every Member page, a Customer's held, paid and documented booking, and 404 for non-Members.
- Not verified: a real phone, Safari, a screen reader, the live server's data.
- Next: owner looks at it; then a confirmation code to a new mobile or email (needs real SMS and email
  sending; until then a new address is as unconfirmed as one given at registration), and the Commission Control Center (Phase 5), which brings real earning amounts here.

## [0.26.1] · 2026-12-26 · Agent: Claude
- **The home page globe moves like the approved preview** (owner, 26 Dec: "we need glob movement as attached"; DEC-37).
  - Cause found by running both pages on the same slow (software-rendered) computer: 0.26.0 lowered the Earth's sharpness
    after about 8 seconds and then stopped the movement for good after 12, while the preview kept moving.
  - The globe no longer stops. On a slow device the Earth is drawn plainer only while it turns, and sharp again when it
    arrives; at rest it is drawn once. It stands still only where even the plainest picture takes half a second.
  - The tour is again the approved journey round the world. It begins at a place on sale; a place on sale by its own name joins
    after its nearest stop. In 0.26.0 all places on sale came first, so the globe made only short hops.
  - Photographs slide in from the side where the next place lies. The next region's sharp map loads before the globe
    arrives. The sharpest map of Asia is used on computers with 4 GB of memory too (before: 8 GB).
  - Kerala Backwaters now offers "See trips" when a Kerala tour is on sale.
- No migration, no change to money, bookings or permissions.
- Verified: typecheck, build and web tests; browser tests on desktop and phone sizes, with a new one that watches the tour go on;
  the same slow computer went from a stopped globe to a moving one (about 20 to 60 frames a second, preview 3); pin
  size and tip position equal to the preview's at 1440, 1920 and 390 wide.
- Not verified: the owner's own computer and phone, Safari, a real graphics card. The live site could not be opened from here.
  "Effects: how they move" set to "still" in the Website settings, or "reduce motion" on the device, still stops the globe on purpose.
- Next: the owner checks the movement on their own devices; spelling of the name; full-size photographs.

## [0.26.0] · 2026-12-26 · Agent: Claude
- **New home page design "Earth" with the LinkUp369 logo** (owner, 25 Dec: "add this logo"; approved the globe and the
  whole page on 26 Dec: "Yes, build it"; DEC-36). The content and page order stay those of the quiet-trust page.
  - First screen: a realistic Earth that can be turned by hand, with 96 famous places as small logo pins. One opens into
    the large logo pin with its photograph, closes, and the logo's plane flies to the next. Buttons show only Beach,
    Mountains, Heritage or Wildlife places. "See trips" fills the search where a tour is on sale; elsewhere the button
    leads to planning a trip. Destinations on sale that are not famous join the globe with their library photograph.
  - Below: the logo pin as photo frame, a departures board, the plane along the four steps of a custom trip, a map with the
    places on sale and their prices. Light and dark. Navy, ivory and gold on every page through tokens (`app/earth.css`).
  - `home_layout` gains `earth`, the new default. `trust` and `classic` are unchanged and one setting away. A site whose
    owner saved a layout keeps it until it is changed under Website.
  - The logo is in the header, footer, browser tab, phone home-screen icon and shared-link picture. A site renamed in the
    settings gets its word mark in the header and footer instead.
  - `lib/home.ts` prepares the facts once for both the Earth and quiet-trust pages. Photo credits list the globe's photographs.
  - The tour search ignores accents and punctuation (`lib/search-text.ts`, shared with the globe), so "See trips" at
    Chichén Itzá finds a tour written "Chichen Itza".
  - Fixes on the way: misplaced text on the photo credits page; the staff Website page wider than a phone.
- New dependency: `three` (MIT), loaded in the browser only on the Earth home page. New pictures: about 21 MB in the
  repository; a visitor downloads only what the screen needs (sharp maps wait for the region, and are skipped with data saver).
- No migration, no change to money, bookings or permissions.
- Verified: typecheck and build; 21 script, 17 web and 145 API tests; browser tests on desktop and phone sizes, with new ones in
  `e2e/earth.spec.ts` and `apps/web/lib/globe.test.mjs`; the moving globe on computer and phone sizes (a tour never opens
  two places at once, every pressed pin opened its own place, a pushed globe settles exactly on a place); no sideways
  scrolling at 390, 834, 1440 and 1920 wide; the `trust` and `classic` layouts still show as before, with the new logo.
- Not verified: a real phone or graphics card, Safari, a screen reader; the look with the owner's real tours and photographs.
  The globe's drawing was checked with software rendering. A device too slow for it gets a plainer, then a still globe.
- Next: owner looks at it, merges and deploys; confirms the spelling (the artwork reads "Linkup369", the site "LinkUp369");
  full-size originals of the photographs before launch.

## [0.25.0] · 2026-12-25 · Agent: Claude
- **The business is now LinkUp369, at linkup369.com** (owner, 25 Dec: "we finalised the company name and domain,
  linkup369.com, we need to modify the names according to this"; DEC-35).
  - New name on every page title, the site, emails, the two-step sign-in label, the Member and Freelancer agreement
    texts, guides and specs (`docs/specs/Connect369-*.md` are now `LinkUp369-*.md`).
  - Migration 0019 changes the old name inside saved Website settings. It leaves the registered company name, legal
    pages people approved, accepted agreements, issued documents and sent emails alone. No table changes.
  - New `scripts/server-domain.sh <domain>`: checks DNS, changes the address settings, redeploys, and keeps earlier
    addresses (and www) as redirects with the same path. Puts the old address back if the deploy fails.
  - The deploy health check recognises the home page by its word mark, not the business name, so changing the name in
    Website settings can no longer fail a deploy.
- Unchanged on purpose: repository, folders, services, database, cookies and `C369-` booking references.
- Verified: typecheck, build, script, web and API tests (migration 0019 has its own case), browser tests on desktop and phone;
  14 public pages at both sizes show no old name; the address move, a failed move and moving back in a simulated server
  with real Caddy (old link answered 307 to the same path on linkup369.com).
- Not verified: the move on the real server, linkup369.com's DNS and certificate. Any website page the owner publishes with
  the old name in it must be edited under Website pages (none of the live public pages looked at on 25 Dec needed it).
- Next: owner confirms the spelling and gives the registered company name; owner deploys, creates the DNS records and
  runs `bash scripts/server-domain.sh linkup369.com`; email sending for the new domain.

## [0.24.0] · 2026-12-17 · Agent: Claude
- **Phase 4: Member and Freelancer workspaces** (owner, 17 Dec: "now proceed to next build, build everything in
  detail, build/ test - merge - push - commands to update"; DEC-34). Migration 0018 (additive: new tables, one new
  permission `freelancers.manage`, grants, programme settings; backfills enrolments for current Member and Freelancer
  role holders and credits from existing share-link rows on checked-out bookings).
  - **Enrolment and agreements**: apply as a Member (free, declarations, sponsor by Member ID or invite) or as a
    Freelancer; staff approve or decline (never their own); versioned agreement acceptance with the text's SHA-256;
    resign; suspend and reinstate. Joining, sponsoring and enrolment never create money, points or payouts.
  - **Sponsor relationship**: effective-dated, append-only history; staff change it with a reason; loops refused.
  - **KYC (switch, off)**: PAN sealed with the data key, last four shown, reveal audited and limited to Compliance
    and the Owner; staff verify or reject.
  - **Attribution** `priority-v1` (Member ID at checkout > share link > repeat customer), frozen per booking,
    append-only versions; conflicts and self-purchases recorded; corrections requested by one person and decided by
    another who is neither the requester nor a Member involved. Optional "Did a Member recommend this trip?" box at
    checkout and in phone bookings.
  - **Eligibility** `eligibility-v1`: credit basis = min(booking value, paid − refunded − disputed); pending until
    paid, delivered and past the hold days (14); holds, suspension and cancellation stop it. Shown as estimated
    sales credit only; nothing is payable (commission plans are Phase 5, payouts Phase 6).
  - **Member page**: membership and agreement, link and Member ID, earnings summary (pending/eligible, never
    payable), credited bookings with masked customers, monthly statements, questions and disputes.
  - **Freelancer workspace**: onboarding, assignments (accept, decline, submit), fee review approved by someone
    other than the creator or the Freelancer, fee statements separate from Member credit.
  - **Staff**: Members and Freelancers desks (people, enrolments, attribution and corrections, holds, KYC,
    disputes, work orders, programme settings).
  - **Counsel switches, off by default**: `member_enrolment`, `freelancer_applications`, `kyc_collection`,
    `invite_links`, `self_purchase_counts`. Placeholder agreement pages `member-agreement`, `freelancer-agreement`.
  - **Review fixes** (Codex on PR 25): Member and fee statements group by the Asia/Kolkata month; checked-out
    bookings without a share link are backfilled as unattributed, so staff can find and correct them.
- **Verified**: `npm run typecheck`, `npm run build`, unit tests (30 pass), API tests against PostgreSQL 16 (144 pass,
  15 new in `member-workspaces.test.ts`), migrations 0001–0018 on a fresh database, smoke test, Playwright desktop
  and phone (dashboards and the new `members.spec.ts` pass; full run 37 pass before the panel-name fix, rerun of the
  changed specs passes).
- **Not verified**: counsel review of agreements and switches, a real KYC provider, real phones and Safari, a screen
  reader pass.
- **Next**: counsel approves agreements and switches (owner); Phase 5 commission plans (versioned, simulated,
  approved by two people) read the eligibility rows built here.

## [0.23.0] · 2026-12-17 · Agent: Claude
- **Phase 3: payments, delivery and aftercare, in a sandbox** (owner, 17 Dec: "now proceed to next build, build
  everything in detail, build/ test - merge - push - commands to update"; DEC-33). Migration 0017 (additive: new
  tables, new columns with defaults, one new permission, new booking options).
  - **Payments behind an adapter**: `PAYMENT_PROVIDER` `sandbox` (test payment page, signed events) or `off`
    (standard on the server). No live provider exists; any other value refuses to start. Deposit (25%), full or
    balance with amounts fixed by the server; one open payment per booking; signed, de-duplicated, append-only
    events; the provider is asked again before an unpaid order closes; late captures never revive a booking (a refund
    is raised); overpayments and chargebacks become exceptions; balance reminders.
  - **Offline payments** (bank transfer, UPI, cash, cheque) recorded by one person, verified by another.
  - **Cancelling confirmed bookings** (whole or some travellers) by the customer or desk, decided by another person;
    refunds from the booking's frozen tiers (100% for operator or supplier cause), approved by a person other than
    the requester and by the Owner above ₹50,000; refunds retried safely and settled offline when needed.
  - **Documents**: receipts, invoices, travel vouchers and credit notes numbered per financial year, printable, TEST
    in sandbox; vouchers once fully paid.
  - **Aftercare**: traveller substitution, add-ons, itinerary changes (each re-prices and tells the customer),
    delivery outcome, suppliers and their confirmations, departure manifests, supplier recoveries.
  - **Phone bookings** by staff, **automatic waitlist offers** (24 hours), **booking texts** through the outbox
    (sandbox, never sent), stale-confirmation alerts, reconciliation against the settlement report.
  - **Review fixes** (Codex on PR 24): refund approvals lock the booking first, so two approvals cannot spend the same
    payment twice; verifying or reviewing a payment, closing a dispute and marking an offline refund paid check the
    booking is in the person's scope; a partial cancellation counts per-person add-ons changed after booking.
  - **Screens**: Payment and documents on the customer's booking page; test payment page; staff Payments and
    Suppliers desks, "Book for a caller", and "Payments and aftercare" on each booking card. 12 new booking options.
- **Verified**: `npm run build`, `npm run typecheck`, unit tests (30 pass), API tests against PostgreSQL 16 (129 pass,
  15 new in `payments.test.ts`: full journey, partial and full cancellation with the Owner threshold, late capture,
  forged and delayed events, offline two-person payments, waitlist offer and phone booking, suppliers and changes,
  not-available refund, lost refund answer), smoke test, Playwright desktop and phone (36 pass, 4 skipped as before;
  the booking journey now pays in the sandbox and opens the receipt).
- **Not verified**: a real payment company (none is connected), real SMS delivery, GST lines on invoices (need a CA),
  printing on paper, real phones and Safari, a screen reader pass.
- **Next**: choose a payment company and approve live keys (owner); CA review of invoice tax lines; SMS gateway.

## [0.22.0] · 2026-12-17 · Agent: Claude
- **Quiet Trust website** (owner, 16 Dec: chose "C: Quiet Trust" after the benchmark of Black Tomato, Aman,
  Abercrombie & Kent, Oberoi and Coutts; 17 Dec, after the four-page preview: "build this, build - merge - push -
  commands to update"; DEC-32). No migration: four new Website settings with defaults.
  - **Home (`home_layout`, default `trust`; `classic` brings back the 0.21.0 page with every section and switch)**:
    ivory, deep green and gold, Libre Caslon Text and IBM Plex Sans (packaged). Headline "Travel arranged by people you
    can name. Promised in writing."; a trip finder with Group trip, Custom trip and Privilege tabs (where, India or
    abroad, month, travellers to `/tours`); promises from `trust_points`; the three ways to travel; group departures
    as a table (featured tours first, `featured_count`, seats from real counts); custom trips for families, honeymoons
    and friends with four steps; the privilege band (`private_enabled`); places split India and international; written
    undertakings (`grievance_ack_hours`, `show_operator`, memberships); "Who runs your trip" (the company sells and
    answers, licensed partners deliver, five checks); people from `team` and published reviews; share band; contact.
    The owner's tagline is the line above the headline.
  - **Top bar** (phone, hours, Find your booking, Member Program, Member area) and a **"Work with us" footer
    column**. Traveller pages carry no earnings language; the Member Program is reached from the top bar and footer.
  - **`/member-program`** (`member_program_page`, on): how it works, the three commission kinds by name with no rates,
    five stages, rules (what earns and what never does), Member tools, link to the direct selling disclosures.
  - **`/travel-partners`** (`travel_partners_page`, on; `partners_contact`): what partners do, kinds of partner,
    the five checks, how to apply (contact only, no form yet).
  - **Member area**: "My trips" (the Member's bookings, status and link) beside "My business" (the existing panels).
  - Sitemap lists the two new pages while switched on.
- **Verified**: `npm run build`, `npm run typecheck`, script and web unit tests (30 pass), API tests against
  PostgreSQL 16 (115 pass), smoke test, Playwright desktop and phone (36 pass, 4 skipped: Wide Open only runs on the
  classic layout, one trust test runs on desktop only). Screenshots checked at desktop and phone widths.
- **Not verified**: real phones and Safari, a screen reader pass, the page with the live catalogue and photo library.
  Local Node is 22 (CI uses 26); unit tests were run with explicit file lists.
- **Next**: polishing pass with the owner (footer still in the older style, hero copy, photo choices); a partner
  application form; commission rates on the Member Program page only after counsel approves.

## [0.21.0] · 2026-12-16 · Agent: Claude
- **People connecting people** (owner, 16 Dec: "change it rebuild - merge - push - commands, check what is good n
  fits in current c369.coreeye.in", then "Ok proceed"; DEC-31). Migration 0016 (additive: two new append-only tables).
  - **Kept from the live site**: the Wide Open opening (0.20.0), the globe, photos, search, every section and the
    owner's saved home order and switches. Checked against c369.coreeye.in settings on 16 Dec.
  - **Home: "Passed from person to person"**: people joined by lines with a point of light passing from one to the
    next, and plain words: share a journey, the people you share with see the same price, get the same care and never
    sign up for anything. New switch `home_passed` (default on); it is placed after Destinations even where a saved
    Home order predates it (the live site's does), and can be moved or switched off in Website settings.
  - **Share links finished**: each Member gets one link (`/s/<code>`); share buttons on a journey use it while the
    Member is signed in. A booking held within `share_window_days` (new setting, default 30) of opening a link records
    that Member once, in the hold's transaction (`booking_share`, append-only, rule `latest-link-v1`). Own-link
    bookings are kept as `self_share` and never count. Prices and bookings never change; nothing creates money.
  - **Member page welcome**: "Share journeys you believe in", the link with a Copy button, the rules in four lines,
    and counts of bookings that followed the link. Sign-in page text welcomes Members back.
  - **"Shared with you by <first name>"** under the header works now but stays off (`shared_by_line`), as does the
    Partner page, until counsel approves. Counsel also: the privacy notice must mention the `c369_by` cookie.
  - Verified: `npm run typecheck`, `npm test` (API 114 incl. new `share-links.test.ts` 7, web 10, scripts 20),
    `npm run build`, Playwright 38 passed (2 phone-only skips); locally: link creation, redirect and cookie
    (HttpOnly, Lax), shared-by line off and on, legacy home order shows the section, switch hides it. Screenshots
    in the project folder `c369-0.21.0/`. Not verified: real phones and Safari, the cookie behind the live proxy.
  - Security fix (review on this release): `safeNext` refused "//host" but a path such as "/.//evil.example"
    normalised to "//evil.example", an open redirect through `/s/<code>?to=` and the sign-in return path. Now
    refused, and the share route also checks the final origin; covered in `apps/web/lib/safe-next.test.mjs`.
  - Next: Phase 4 credits read `booking_share`; counsel review of the three switched-off items.

## [0.20.0] · 2026-12-16 · Agent: Codex

- Integrate the approved Wide Open homepage (DEC-30). It adds the large two-line opening, an interactive destination sequence, and the journey finder with the existing search fields. Website settings can restore the previous banner.
- The public catalogue, booking, Member Program visibility, navigation and legal pages retain their established routes. The Faroe opening photo is packaged locally and attributed on Photo credits. Uploaded banner photos take precedence. No new migration.
- Verification evidence is recorded in the release handover.

## [0.19.0] · 2026-12-16 · Agent: Claude
- **The home page is built on one idea: the world, connected** (owner, 16 Dec, on 0.18.0: "its looking just like
  others ordinary design, i need some extraordinary, more meaningful, metaphor connection universe, world, globe";
  DEC-29). No migration.
  - **A living globe as the banner** (new Website setting `hero_style`, default `globe`; `photo` brings back the
    0.18.0 photographs): the real continents drawn in points of light (Natural Earth, public domain, 45 KB of points
    in `apps/web/public/globe/land-dots.json`), and every place with a journey on sale shown as a round window holding
    that place's own photograph, standing at its true position and joined to India by an arc of light. The globe
    turns from place to place on its own; a card beside the chosen window gives the place, its coordinates, how many
    journeys go there and the lowest published price, and opens it. Visitors can drag to turn it, click a window, or
    use previous, pause and next buttons. Reduced motion, or the "still" effect speed, stops the tour; dragging and
    the buttons still work. Paused off screen and in background tabs; about 30 frames a second on phones.
  - **The page reads as one journey**: a thread of gold light joins the sections, each section starts at a point on
    it; destination tiles and the featured story carry their coordinates; "From India to the world" becomes a
    departures board of the same places with coordinates, journeys and prices (the second globe returns with the
    photo banner).
  - Kept: everything in 0.18.0 (photo library, stand-ins and credits, search, phone search sheet, every section and
    setting, light, dark and device modes, booking and all other pages). `fx_arcs` still controls the arcs.
  - Verified: `npm run typecheck`, `npm test` (API 107, web 10 incl. new `places.test.mjs`, scripts 20),
    `npm run build`, Playwright 36 tests on desktop and phone; in Chromium: next/previous, drag, card link and
    reduced motion with no console errors; about 60 frames a second on a phone-sized page (15 with the CPU slowed
    four times, software rendering). Screenshots before (0.18.0) and after, desktop and phone, light and dark.
    Not verified: real phones and Safari, a screen-reader pass of the globe controls.
  - Next: the owner's own photographs in Website → Photo library show up in the globe windows automatically.

## [0.18.0] · 2026-12-16 · Agent: Claude
- **The public website becomes photographic** (owner, 16 Dec: the "Connect369 website redesign" prompt, then "now
  build - merge - push - commands"; DEC-28). Migration 0015 (additive: media can now be a site photo).
  - **Photo library** (Website → Photo library, `site_photos`): one list of photos for the banner (up to 5, turning
    every 8 seconds with a pause button and dots, `hero_rotate`), the featured story, Private travel, the closing
    invitation, each place (`place:Kerala / Alleppey / …`) and each holiday style. Staff upload their own photo
    (JPEG, PNG or WebP, audited, private until a slot uses it) or pick a stand-in; each line has alt text, credit,
    licence, focus point and, for the banner, a caption and link.
  - **40 licensed stand-in photos** ship in `apps/web/public/photos/stock` (AVIF 640/1024 and WebP, about 7.8 MB),
    from the Open Images dataset, each licensed CC BY 2.0 by its Flickr author, credited on the new `/photo-credits`
    page and in the library. They are stand-ins: replace them with the owner's own photos before launch
    (`npm run launch:check` now counts the stand-ins still shown and the journeys with no photo).
  - **No photo, no broken look**: a journey uses its own cover, else its place's library photo, else a lettered tile
    (the place name on a deep colour with the emblem). Journeys with a photo are featured first.
  - **Home page, in an order staff can change** (`home_order`): photographic banner with search (on phones a
    "Where to?" button opens a full-screen search sheet), promises, travel by feeling (photo mosaic; a swipe row on
    phones), a featured destination story (`story_place`, `story_title`, `story_text`, `story_season`), departing
    soon (cards with a heart to save, real low-seat notes and the operator's name), "From India to the world": a globe
    of the real places on sale joined to India (`globe_line` with real counts; click a point to open it; listed as
    links too), destinations mosaic with region tabs, Private travel and closing bands with full photographs,
    specialists, reviews (only when real) and optional seasonal ideas (`collections`, off by default).
  - **Header and menu**: transparent over the banner, solid after; Destinations opens a panel of regions with photos
    and places on sale; a search icon; the colour switch on wide screens; on phones a full-screen menu with large
    links, find booking, shortlist, help, appearance, and WhatsApp and call buttons.
  - **Other pages**: tour pages open with a photo gallery and viewer (else the place photo, else the lettered tile);
    destination, region, travel-style, tour list and Private travel pages use library photos.
  - **Switches, off by default**: `shared_by_line` (ready for when share attribution exists; shows nothing today),
    `partner_page` (a "Partner with us" page and menu/footer link for the Member Program; the text is a draft for
    counsel; it promises no income and pays only on verified retail sales).
  - Kept: booking, enquiries, complaints, legal pages and footer, staff desks, every earlier Website setting and
    switch (`fx_field` now drifts behind the promises band; `fx_arcs` draws the globe's arcs), light, dark and device
    modes, reduced motion, hidden tours, operator credit, reviews rules. No money, ledger or attribution change.
  - Verified: `npm run typecheck`, `npm test` (API 107, web 8, scripts 20 incl. new photo tests), `npm run build`;
    Playwright end-to-end 38 tests on desktop and phone (all pass after updating the home, account and private
    specs for the new markup); screenshots before and after at 1440 px and on an iPhone 13 size, light and dark,
    with 11 sample journeys. Not verified: real devices, Safari, the optional banner film (`hero_film`, needs a
    file under 6 MB), a screen-reader pass, uploads larger than a few MB (no server-side resizing yet).
  - Next: the owner replaces stand-in photos (Website → Photo library); proposals in DEC-28.

## [0.17.0] · 2026-12-15 · Agent: Claude
- **The website audit's 21 gaps are fixed, and launch items are ready to switch on** (owner, 15 Dec: "audit it, give
  me gaps an missing", then "now build - merge - push - command to update"; DEC-27). Migration 0014.
  - **Trust before launch**: placeholder texts never reach a traveller (footer identity, About, Contact and the
    complaints officers hide `[Placeholder]` lines and show a plain fallback); `npm run launch:check` lists every
    setting, legal page and public page still holding a placeholder, `example.com` or staff wording. New settings:
    `reply_promise` (shown after a request and in emails), `memberships` (IATA, TAAI and similar, footer and About),
    `team` (About), `tcs_note` (tax collected at source on trips abroad).
  - **Talk to a person**: a "Talk to us" button in the header (WhatsApp, or phone), a WhatsApp or call button in the
    phone booking bar, a help box on every tour with call, WhatsApp, email and "Ask about this journey", and a Contact
    page rebuilt as "Talk to us" with a custom-trip form (`/contact#plan`). Enquiry services gain
    `journey_question` and `custom_trip`.
  - **Tour pages answer the traveller's questions**: new tour fields in the tour editor (start and end point, group
    size, guide, meals, fitness, best season, where you stay night by night, documents, questions and answers) shown
    as "At a glance", "Where you stay", "Before you travel" and "Questions about this journey"; cancellation shown as
    day ranges with "No refund"; seats as "Available" or "Only N left"; breadcrumb, Save to shortlist, WhatsApp
    share, copy link, print or save trip notes (`share_tools`).
  - **Booking**: the price appears by itself as choices change (no "Get price" step); rooms fold into one line;
    "Hold N seats and continue"; statuses in plain words; the step bar no longer hides under the phone header.
    Journeys abroad ask for nationality, date of birth and a passport-validity confirmation (passport numbers are
    not stored; `international_details`); an optional GSTIN for a business invoice.
  - **Browse**: `/destinations`, `/destinations/<region>`, `/travel-styles/<style>` with optional photos and
    intros (`region_photos`, `region_intros`, `style_intros`), and `/shortlist` (kept in the visitor's browser).
  - **Reviews, ready to switch on** (`reviews_enabled`, off): a traveller whose confirmed journey has ended can rate
    it from the booking page; staff with catalog.publish publish or hide each one with a note (`/admin/reviews`, not
    on a review of their own booking, audited); published ratings show on tours, the home page and in search results.
  - **Search engines, ready to switch on** (`search_indexing`, off): page titles and descriptions, sharing previews,
    canonical links, travel, breadcrumb and FAQ structured data, `sitemap.xml`, `robots.txt` (closed until switched
    on) and `/favicon.ico`.
  - **Copy**: Help rewritten as about 22 questions in six groups; About gains "How we price"; How booking works
    gains "You never need to join anything"; Private Travel texts shortened and plainer; booking emails reworded;
    "tour desk" removed everywhere.
  - **Accessibility and speed**: colour contrast fixed (gold wordmark, small gold labels, private tagline, dark search
    buttons); the globe draws at about 30 frames a second on phones and small processors.
- **Kept underneath**: every 0.16.0 page, setting and staff screen; existing bookings read with empty new fields.
- **Verified**: typecheck; build; scripts and web unit tests 26 of 26; API tests 103 of 103 (new
  `traveller-trust.test.ts`: tour facts round trip, journey abroad asks for passport details, review lifecycle with
  separation of duties, new enquiry types, settings defaults); Playwright 26 passed, 2 skipped on the changed specs
  (desktop and phone); axe WCAG A and AA clean on 13 public pages in light and dark; before-and-after screenshots.
  Run on Node 22 (`.node-version` asks for 26). **Not verified**: real photos, real contact numbers, emails sent
  through a live provider, search-engine indexing.
- **Not built (proposals)**: online payment (deposits, UPI, card EMI) belongs to the payments phase with ledger rules
  and needs a gateway account and the owner's approval of live credentials; prices in other currencies; other
  languages.

## [0.16.0] · 2026-12-15 · Agent: Claude
- **The public website is rebuilt for travellers** (owner, 15 Dec: "design as customer facing, do not instruct me …
  whole design need rearchitect"; 14 Dec: light, dark and system modes, design for international travel, 369 as
  metaphor symbols, visual effects; DEC-26). Migration 0013.
  - **Light, dark and device modes.** The site follows each visitor's device by default; a three-button switch in the
    header (sun, moon, screen) lets anyone choose, kept in their own browser and applied before the page paints. New
    setting `color_mode` (system, light or dark) replaces `site_theme`; `mode_toggle` hides the switch.
  - **New home page**: a night-sky banner in both modes with the whole globe turning beside the words and one search;
    four promises; "Where in the world?" with world-region tabs (India, Asia, Middle East, Europe, Africa, Americas,
    Oceania, from each destination's country); departing soon; "Travel your way" led by a Private Travel tile with the
    369 orbits and holiday-style tiles; a closing invitation over the orbits.
  - **369 by shape, not text**: the emblem beside the brand name, gold arcs and pulses on the globe, and slow orbits of
    a triangle, hexagon and nonagon. "The meaning of 369", "Who does what" and "How booking works" leave the home page
    by default (`home_meaning`, `home_roles`, `home_how`).
  - **Copy for travellers**: new headline ("The world, connected."), tagline, introduction, promises and custom-trip
    text; tour pages speak of hosts and a travel specialist instead of the tour desk; About, How booking works, Help
    and Accessibility rewritten without notes to staff; the "Standard text" label is gone. Migration 0013 removes the
    seeded tagline and intro rows only where they still hold their first wording; anything staff changed is kept.
  - **Look**: rounded cards with soft shadows, pill buttons, drawn scenes where a tour or destination has no photo,
    region filter on the tour list (`?region=`), sliding journey cards on phones, sign-in in the phone menu, header
    simplified (help and phone moved to the menu and footer, which gains Explore and contact columns).
- **Kept underneath**: tours, search, booking, checkout, enquiries, complaints, staff desks, every Website setting.
  Legal pages keep their counsel placeholders.
- **Verified**: typecheck; unit and API tests 121 of 121 (new: region and colour-mode settings, region filter);
  Playwright 36 passed, 2 skipped (new: mode switch survives a reload, region filter, symbols without the 369 text);
  desktop and phone screenshots in light and dark. **Not verified**: real photos (the demo uses drawn images), very
  old browsers without `color-mix` (they fall back to a solid header).
- **Next**: prices in other currencies (needs a rates provider and wording approval), other languages, region photos.

## [0.15.0] · 2026-12-14 · Agent: Claude
- **Complete redesign in noir and gold, with the Private Travel & Experiences service** (owner, 14 Dec: "I need
  complete re design with visual effects, add special service that features are as attached file … eligt visual
  spect feel effects, metafer 369, connect universe energy", with four reference designs; DEC-25). Migration 0012.
  - **Noir and gold theme, now the default**: near-black warm surfaces, champagne-bronze serif headings in a gold
    gradient, letter-spaced small capitals, thin gold rules, gold buttons, cinematic warm tone on banner photos. Every
    page follows it (public, booking and staff screens). The 0.12.0 ivory and navy look stays as a choice
    (`site_theme`). Colours are now tokens, so a theme restates them in one place.
  - **New structure and alignment**: centred crests (rules with a gap, small capitals, short rule, title, italic line),
    side headings with a gold bar, centred italic taglines between rules, reasons to book as an icon row with gold
    dividers, section heads closed by a short gold rule.
  - **369 energy in the same language**: fine gold arcs sweep across the banner and dark sections in groups of three
    and six, with a light travelling along them (`fx_arcs`); the globe, emblem and meaning sections restyled in gold.
  - **Private Travel & Experiences** at `/private`, in the menu and featured on the home page: overview, philosophy
    with six values (Discretion, Privacy, Individuality, Precision, Integrity, Continuity), the ten-item scope of
    arrangements with fine-line icons, Privacy & Discretion, Private Engagement, taglines, the disclaimer that
    specialist arrangements are coordinated through authorised independent providers, and a private consultation form.
    Wording follows the owner's latest reference (the softer "Privacy", "Destination insight and travel advisory").
  - **Consultation requests reach the staff desk**: new table `enquiry` with its history. The visitor gets a
    reference (`P-XXXXXXX`) and nothing else back; consent to be contacted is required; a robot trap stores nothing.
    New staff screen **Enquiries** (`/admin/enquiries`, cases.read to see, cases.update to move New, In conversation,
    Closed with an internal note; each step audited).
  - **Owner control**: 26 new Website settings: theme, arcs, the service on or off, its home feature, and every text
    of the page (lists take an icon name per line, for example `lock | Discretion`), plus an optional banner photo.
- **Verified**: typecheck and build; API 96/96 (new `private.test.ts`: defaults, wrong values refused, request to
  desk, consent, robot trap, permissions, audit trail, banner photo made public, long queue); web 4/4; Playwright 32 passed, 2 skipped (new
  `e2e/private.spec.ts` on desktop and phone); no horizontal overflow at 390 px on home, private, tour list, tour and
  contact pages; light theme checked by screenshots; no console errors.
- **Review fixes**: a photo chosen as the Private Travel banner is now served to visitors (and must exist in the
  library, else the setting is refused); a status change on the Enquiries desk answers with that enquiry even when the
  queue holds more than 500.
- **Not verified**: the live server; real photography (sample drawings used; the private stage uses a drawn backdrop
  until a photo is chosen); contrast of the gold gradient on every phone screen by a person.
- **Next**: owner to supply a private-travel photo and confirm the texts; optional email acknowledgement of an
  enquiry and a desk reply template; custom-trip requests through the same Enquiries desk.

## [0.14.0] · 2026-12-14 · Agent: Claude
- **Signature effects: "Connect369, the connected universe"** (owner, 14 Dec: "I need more visual effects, global
  connect 369, connect universe and its energy, which metaphor meaning"; DEC-24). Web only, no migration.
  - **The 3-6-9 emblem**: three rings joined by a triangle, a hexagon and a nine-sided figure around one centre point.
    It appears above the banner headline, over each home page section heading, by the footer word mark, as the site
    icon, and large in a new section.
  - **Turning globe**: a planet of light points rises under the banner headline and turns slowly. Gold arcs join
    places on it, and a pulse of light travels along each arc. Faint stars twinkle behind. It is drawn on one canvas
    with no library. Phones get fewer points. It stops while off screen or in a background tab.
  - **"The meaning of 369"**: a dark section after the reasons to book. Three, six and nine are given meanings (three
    hands joined, six clear steps, one full circle), each an editable Website setting. The emblem's rings light in turn.
  - **Energy field**: drifting points joined by fine gold lines behind the "Our promise" band.
  - **Scroll reveal**: sections rise gently into view the first time they reach the screen. Nothing is hidden without
    script.
  - New Website settings: `fx_globe`, `fx_field`, `fx_reveal`, `fx_motif` (each on by default), `fx_speed` (still,
    calm by default, or lively) and `brand_meaning`. A visitor who asks for reduced motion gets no motion whatever is
    set. Older releases ignore unknown settings.
- **Verified**:
  - typecheck and build;
  - Playwright 28 passed, 2 skipped (fresh database, desktop and phone), including a new check that the globe is
    hidden from screen readers, "The meaning of 369" shows and reduced motion leaves no section faded;
  - API 92/92 (effect settings default on and refuse wrong values) and web 4/4;
  - about 60 frames a second in headless Chromium on desktop, and no horizontal overflow at 390 px;
  - screenshots and a short banner recording.
- **Review fixes**: the "still" speed also stops the emblem; printing shows every block even before it was scrolled to.
- **Not verified**: frame rate on a low-end phone; the live server; real photos (sample photos used).
- **Next**: owner to confirm or rewrite the three meanings; optional real destination points on the globe once tours
  carry coordinates.

## [0.13.0] · 2026-12-14 · Agent: Claude
- **The customer journey, end to end** (owner, 14 Dec: "What is the meaning of UiUX? Why are you not considering
  this"; DEC-23). 0.12.0 changed the look; this release changes how each step works. Web only, no migration.
  - **Find a tour**: one search bar with where, month (only months with open dates), travellers, budget per person and
    trip length; holiday style chips; a result count always shown; each active filter shown with an × to remove it
    alone; sort by recommended, soonest, price either way or length; an empty result offers to widen the search or plan
    a custom trip. Everything is in the address, so a search can be shared.
  - **Decide**: tour page with breadcrumbs, key facts first (length, from price, next date, styles), a section menu with
    price and "Check dates" that stays at the top, numbered itinerary, included and not included side by side, a dates
    and prices table whose "Choose" picks that date in the booking panel, cancellation as a table, "How booking works"
    in four steps, and a help box (call, WhatsApp with the tour named, email). Phones get a bottom bar with the price
    and "Check dates".
  - **Price and hold**: numbered steps, minus and plus buttons, a live check that rooms fit the adults exactly (the
    API's rule) before "Get price", "Only N seats left" only when true, and plain words on what holding means.
  - **Checkout**: progress line (choose, your details, request sent, confirmed, payment); summary beside the form; the
    lead traveller is the contact by default; every field checked before sending, with a list of what to fix linking to
    each field; a warning in the last five minutes of a hold.
  - **After the request**: "Request received" with "What happens next" (a Website setting), copy link and print, the
    tour desk's contacts with the reference, a complaint link, history folded away; a way back after a hold ends or a
    booking is cancelled or not confirmed.
  - **States**: a site-styled "page not found" (still status 404) with search and ways on; an error page with "Try
    again"; a loading outline on the booking page.
  - New Website settings: `tour_sort_default`, `budget_steps` (paise; typed in rupees), `low_seats_alert`, `next_steps`.
    Older releases ignore unknown settings, so a rollback is safe.
- **Fixed**: section headings on tour and booking pages were 16 px (smaller than body text); on phones the tour page's
  body collapsed to zero width after the 0.12.0 layout (now one column); the booking progress line widened phone pages.
  Review fixes: the search form resets when a filter chip is removed; "Choose" in the dates table always applies and
  clears an older quote (the address follows the date radio).
- **Verified**: typecheck; build; Playwright 26 passed, 2 skipped (fresh database, desktop and phone; booking and home
  specs updated for the new checkout and filters); API 92/92 (journey settings have defaults and refuse wrong values); web 4/4
  (budget, length and order); scripts 18/18; colour contrast AA (gold 4.6:1, muted 5.5:1 on ivory); before and after
  screenshots on desktop and phone.
- **Not verified**: the live server; screen-reader run (structure and names checked by Playwright roles only); real
  photos; browsers other than Chromium.
- **Next**: online payment step (Phase 3) completes the progress line; customer account "My trips" polish; reviews
  from completed bookings; a custom-trip request form (W2).

## [0.12.0] · 2026-12-14 · Agent: Claude
- **Classic look for the public website** (owner, 14 Dec: "It must and should feel elite, classic and must feel
  trustworthy"; DEC-22). Visual change only: no feature, setting, route or data change, no migration.
  - Type: a classic serif (Cormorant Garamond) for headings and the word mark, Inter for text; both packaged with the
    app (no third-party font requests). Lining figures for prices.
  - Palette: deep navy, warm ivory paper, muted gold accents and hairline rules; square edges; more white space.
  - Home page: full-height photo banner with a centred headline and a square search bar; small gold section labels
    (Journeys, Destinations, Ways to travel, Our promise, How it works, Bespoke) over centred serif headings; tour cards
    with tall photos and serif titles; destination tiles; holiday styles as a ruled list with journey counts; the
    promise ("Who does what") on a navy band; numbered steps; a quiet custom-trip invitation; navy footer.
  - Header: upper-case tracked word mark, quiet browse links and a "Sign in" link; the phone menu is unchanged.
- **Verified**: typecheck; web build; Playwright 26 passed, 2 skipped (fresh database); web and script unit tests;
  screenshots on desktop and phone with sample tours. API tests not re-run (no API change; 92/92 at 0.11.0).
- **Not verified**: the live server; real photos (sample photos used); browsers other than Chromium.
- **Next**: owner's photos and legal details; marketplace saving (`WRITABLE_SELLING_MODELS`); operator records; W2.

## [0.11.0] · 2026-12-14 · Agent: Claude
- **Home page redesign** (owner approved the design on 14 Dec 2026; DEC-21; migration `0011_home_redesign`, additive).
  - New look for every public page: brand colours, packaged fonts (no third-party font requests), a slim bar with the
    tour desk's hours and numbers, a header with India, International, Holiday styles, All tours and Plan a custom trip
    (a menu button on phones), and a dark footer with the word mark.
  - Home page: photo banner (`hero_tour`, else the first featured tour with a photo) with headline and a tour search
    (where, month, travellers); reasons to book; tours departing soon; destinations built from the tours on sale;
    holiday styles with tour counts; "Who does what on your trip"; how booking works; a custom-trip invitation.
    Every text is a Website setting; an emptied list hides its section. No invented reviews, ratings or numbers.
  - Tour list: search and filters in the address (`q`, `month`, `travellers`, `style`, `category`), a result line,
    and an empty state that offers a custom trip.
  - Tour cards and pages name the operator who runs the trip (`show_operator`, on by default).
- **Holiday styles on tours**: staff tick styles from the Website list in the tour editor; reviewed and published with
  the version.
- **Three selling models kept open** (owner: "Keep option Open for both"): each tour is sold as principal, agent or
  marketplace; new tours start with the Website setting `default_selling_model` (agent). The tour page names the seller
  accordingly. Marketplace is read and shown everywhere from this release but can be saved only from the next one, so
  rolling back to 0.10.x stays safe (expand, deploy, then use). Tax, contracts and payouts per model wait for the
  operator work and counsel and CA sign-off.
- Verified: `npm run typecheck`; `npm test` (API 92/92 on PostgreSQL 16 including the new `home.test.ts`: styles
  stored once, operator shown and hidden by the setting, marketplace read and shown but not yet saved, unknown models
  refused, setting validation; web 3/3 including `tour-filter.test.mjs`; scripts 18/18); `npm run build`; Playwright desktop and phone
  on a fresh database, 26 passed, 2 skipped (new `e2e/home.spec.ts`: banner search to results with the search in the
  address, empty search offers a custom trip, holiday style filter, phone menu); no sideways scrolling at 390 and
  1440 px; screenshots with sample tours and pictures.
- Not verified: the live server (owner deploys); the owner's own photos (the banner uses a tour's cover photo).
- Review fixes: marketplace saving deferred a release (rollback safety); choosing "1 traveller" now also needs an open
  departure with a seat.
- Next: allow saving marketplace (next release); owner adds photos and operator names to tours and checks the
  Website texts; operator records (legal details,
  checks, contracts, payouts) and marketplace seller details; website plan W2.

## [0.10.0] · 2026-12-14 · Agent: Claude
- **Trust and legal pages** (website plan W1; owner, 14 Dec: "Partner with us" in menu and footer, "Keep dummy now,
  I'll update later" for legal details; DEC-20; migration `0010_trust_pages`, additive).
  - **Footer on every page** with Help links (About, How booking works, Help, Contact, Find your booking, Complaints) and
    Legal links (Terms, Booking conditions, Cancellation and refund, Privacy, Direct selling disclosures,
    Accessibility), the registered company name, offices and registration numbers. Sign-in links only when signed out.
  - **Legal identity settings** on Website: company name, registered and branch offices, registration numbers,
    Grievance and Nodal Officers (name, designation, email, phone), complaint timers (48 hours, 30 days) and **hidden
    tours**. Defaults are marked placeholders; the Website page warns until all are replaced.
  - **Legal and help pages** (`/about`, `/how-it-works`, `/help`, `/terms`, `/booking-conditions`,
    `/cancellation-refund`, `/privacy`, `/direct-selling`, `/accessibility`; staff screen `/admin/pages`): versioned,
    effective date, written by `site.pages.edit` (Admin, Developer), published or returned by a different person with
    `site.pages.publish` (Owner, Independent approver, Developer). Standard texts ship with the release; legal ones are
    marked placeholders for counsel.
  - **Complaints**: `/grievance` (officers, timelines, form), ticket number at once with an email, `/grievance/track`
    by ticket and email; staff queue `/admin/grievances` ("Complaints") with due dates and overdue flags; acknowledge
    (`cases.update`) and resolve (`cases.close`) with notes emailed to the customer. Support can now use staff sign-in.
    Complaints carry no owner, region or branch yet, so only an "all" grant of `cases.*` reaches them; an own, region
    or branch grant lists none and cannot act (fails closed, DEC-16).
  - **Hidden tours** leave the home page, tour list and tour page and cannot be quoted (for test tours or a pause).
  - Contact page `/contact`.
- Verified: `npm run typecheck`, `npm test` (API suite on PostgreSQL 16 including the new `trust.test.ts`: placeholders,
  two-person publish incl. a Developer holding both permissions, future effective date, returned versions, complaint
  ticket, email, lookup by ticket and email, 48-hour overdue flag, acknowledge and resolve, scoped `cases.*` grants see and change nothing, hidden tour refused for
  list, page and quote), `npm run build`, Playwright desktop and phone (`e2e/trust.spec.ts`: footer, legal page,
  complaint to ticket, support acknowledges, customer tracks; page drafted by Admin and published by Owner; earlier
  specs still pass).
- Not verified: the live server (owner deploys); counsel review of any text; real email delivery of complaint emails
  (sandbox, same outbox as 0.9.0).
- Next: owner replaces the placeholders on Website and has counsel approve the legal pages; website plan W2
  (storefront quality: own photos, richer tour pages, filters, destinations, custom trip request).

## [0.9.0] · 2026-12-14 · Agent: Claude
- **Customer-ready storefront** (owner, 14 Dec: "ok proceed"; DEC-19; migration `0009_storefront`, additive). Gap
  review items 4 (email), 9, 10, 20, 22.
  - **Tour photos.** Staff upload JPEG, PNG or WebP photos into a tour's library from the draft editor, describe each
    (alt text), order them and save; the reviewer sees them in the summary and they go public only when a second
    person publishes. Storage adapter (`MediaStore`, local disk at `/var/lib/c369/media` by default); type read from
    the bytes; `MEDIA_MAX_MB` (5); stored by SHA-256. Tour cards show the cover; the tour page shows a gallery.
  - **New home page**: business name, tagline and introduction, featured tours with photos, how booking works, how to
    reach the tour desk. The system status table moved off the public page (Developer dashboard keeps it).
  - **Website settings** (`/admin/website`, staff menu "Website", `system.settings.configure`): name, tagline,
    introduction, contact email, phone, WhatsApp, office hours, address, featured tours and how many. Standard defaults;
    each change needs a reason and is audited.
  - **Booking emails**: received, confirmed, not available, cancelled, hold ended. PostgreSQL outbox written in the
    booking's own transaction (one per booking and event), sent by a worker in the API, retried at 1, 2, 4, 8, 16
    minutes, then "Failed" until **Send again**. `EMAIL_PROVIDER=sandbox` (default: written and shown on the desk,
    never sent), `smtp` (any SMTP service via `SMTP_URL` in secrets.env) or `off`. Booking option "Email the customer
    about their booking" (default Yes). `scripts/server-email-test.sh` sends a test.
  - **Booking desk**: plain status words with counts on the filters; each booking lists its emails, their status and
    text.
  - **Layout**: departure table headers no longer break mid-word; wide tables scroll inside their box on phones
    instead of widening the page.
  - **Server**: `c369-api` unit gets `StateDirectory=c369` and `MEDIA_DIR`; each deploy also backs up the photos
    (`…-media.tar.gz`, 14 kept). New dependency `nodemailer` (SMTP).
- Docs: operator guide 8.2a (photos), 8.9 (booking emails, sandbox and turning on SMTP), 8.10 (website texts),
  restore of photos, troubleshooting rows; DEPLOY.md; DEC-19; gap review status.
- Verified: typecheck; `npm test` (18 script tests, 1 web test, 85 API tests including 6 new storefront tests);
  build; Playwright 20/20 desktop and phone (new `e2e/storefront.spec.ts`); browser walk with screenshots (home on
  desktop and phone, tour gallery, photo editor, desk emails, website settings); a booking email and the test command
  sent through SMTP to a local mail server (`smtp-server`), with reply-to from Website settings; shellcheck;
  `systemd-analyze verify` on both units.
  Not verified: a real email provider (none chosen yet: the owner picks one and adds credentials; until then the
  server stays in sandbox), deploy on the server (owner runs it), photos backup on the server.
- Next: owner fills Contact email and phone on the Website page, chooses an email provider when ready (section 8.9).
  Open gap items 11, 12, 14, 15, 19, 21, 23 wait for the owner's go-ahead.

## [0.8.1] · 2026-12-14 · Agent: Claude
- **Fix: deploys no longer log the website as failed** (owner, 14 Dec: 0.8.0 status showed
  `c369-web.service: Failed with result 'exit-code'` at every deploy time). Cause: `next start` exits with code 143
  when systemd stops it with SIGTERM, so each restart during a deploy, rollback or `systemctl restart` was recorded as
  a failure. The site was healthy throughout. `deploy/systemd/c369-web.service` now has `SuccessExitStatus=143 SIGTERM`
  (the deploy installs the changed unit and reloads systemd). `Restart=on-failure` is unchanged, so a real crash still
  restarts the service. The API unit is unchanged (NestJS exits 0 and never logged the line).
- `scripts/server-status.sh`: "Recent errors" now covers only the time since the live release passed its deploy check
  (`ACTIVATED`), says `none` when clean, and falls back to the last 10 lines when that file is missing. The guide gives
  the command for the full history; nothing is hidden from the journal itself.
- Docs: `docs/OPERATOR-GUIDE.md` status example (0.8.1, schema 0008) and a troubleshooting row for the old line.
- Verified: locally `next start` exits 143 on SIGTERM; the rendered unit passes `systemd-analyze verify` (systemd 255);
  `bash -n` on the status script; `journalctl --since @<epoch>` accepted; new `scripts/tests/systemd-units.test.mjs`.
  Not verified: a deploy on the server (owner runs it). After deploying 0.8.1, the switch from 0.8.0 still logs the
  line once (the old unit stops the old process) and it is outside the new window; later deploys log nothing.
- Next: 0.9.0 (customer-ready storefront, `docs/GAP-REVIEW-0.7.md`) waits for the owner's go-ahead.

## [0.8.0] · 2026-12-14 · Agent: Claude
- **Usable staff area** (owner, 14 Dec: go ahead with 0.8.0; "keep every control with developer along with admin and
  staff"; DEC-18). Items 2, 3, 5–8, 13, 16–18 of `docs/GAP-REVIEW-0.7.md`.
  - **Staff menu** on every staff page (Overview, Tours, Bookings, Accounts, Access and approvals, Audit log, System),
    showing only the areas the person's permissions open.
  - The 6,000-pixel Admin dashboard is split: `/admin` is an overview (what needs attention, account counts, one card
    per area, later-phase panels); new pages `/admin/accounts`, `/admin/access`, `/admin/audit` (latest 100 events and
    the roles). The Developer dashboard keeps system status and every dashboard; its accounts and access moved to the
    same pages. Every control is kept; staff no longer see empty "your role does not include" panels (pages answer
    404 without the permission).
  - **Developer holds every control** (migration `0008_developer_full_controls`): every permission in the catalogue
    except the approving or releasing side of each separation-of-duties pair (payout approve/release, refund approve,
    plan approve, adjustment approve, journal post, KYC approve), which stay with the Owner and Independent approver
    (AGENTS.md §4 rule 6). The Developer now drafts and publishes tours (never its own submission), works the booking
    desk and changes booking options. Approve, release and reveal permissions still need two-step sign-in.
  - **Sent-back versions:** the reviewer's note is shown on the tour, and the editor starts from the version sent back
    with the right next version number (it used to open blank). The public tour never includes review notes.
  - **Departures:** the same dates are refused unless "Add even if these dates exist" is ticked; a minus supplement
    gives a per-departure discount (the API already allowed it; the form refused it).
  - Clearer results: green success banners on tours, bookings and access; the new-tour form closes after creating.
  - Text fixes: Booking operator role says a second person publishes (was "Publishes departures"); the Dashboards page
    no longer says live travel tools "arrive later"; the Developer's stale "Two-step sign-in, Phase 1" panel is gone
    (built in 0.4.0).
- **Operator guide** `docs/OPERATOR-GUIDE.md` (owner, 13 Dec: "I need proper steps… everything looks raw"), updated
  for 0.8.0: server setup and every update with what each command does, expected output, checks and failures;
  rollback and restore; first sign-in; the staff menu; accounts and roles; two-step sign-in; permission sets,
  approvals, Owner and access settings; the full tour flow; Members and Customers; what is not built; troubleshooting;
  quick reference. Linked from `README.md` and `docs/DEPLOY.md`.
- **Gap review** `docs/GAP-REVIEW-0.7.md`: 23 prioritized gaps with evidence and fixes; status after 0.8.0 at the top.
- Doc fixes: role list in `docs/DEPLOY.md` and the `server-admin.sh` header include `owner` and `payout_releaser`.
- Tests: 79 API tests (5 new in `staff-area.test.ts`: the Developer set equals the catalogue minus one side of each
  duty pair and holds no pair; Developer drafts, cannot publish its own submission, another Developer publishes, desk
  and booking options work; sent-back version and note returned, saving makes v2, note never public; duplicate dates
  refused then allowed on purpose with a discount). 18 browser tests updated for the new pages and passing (desktop
  and phone), including the staff menu for Developer, office Admin and a custom-set clerk. Screens checked in Chromium.
- Not verified: deploy of 0008 on core-node (owner runs it); two-step sign-in with a real phone.
- Rollback: code-only rollback to 0.7.x is safe; 0008 only adds grants and changes two descriptions. Under 0.7.x the
  Developer keeps the extra grants (they are data), so it would still see tours in 0.7.x's Admin dashboard.
- Next: 0.9.0 "customer-ready storefront" (gap review items 9, 10, 18-follow-ups, 20, 22 and the notification adapter).

## [0.7.0] · 2026-12-13 · Agent: Claude
- **Phase 2: the first customer booking journey** (owner, 13 Dec: "proceed to phase 2"; DEC-17). Built with standard
  defaults and every option a setting (DEC-16 rule).
  - **Tour catalogue for staff** (`/admin/tours`): create a tour, edit its draft (itinerary, domestic/international,
    nights, inclusions, room-occupancy prices, child/infant prices and ages, add-ons, cancellation tiers, policy text,
    internal supplier and principal/agent), submit it, and a different person with `catalog.publish` publishes or
    sends it back. Changes are new versions; the previous version stays on sale until the new one is published.
    Departures with seats, rooms, supplement or offer, confirmed or on-request allotment, close and reopen.
  - **Public website:** `/tours` (all, domestic, international) and `/tours/<code>` with itinerary, prices, policy,
    departures with seats left, and the booking form: departure, travellers, rooms, extras → itemised price from the
    API → hold seats. Sold out offers the waitlist. Home page and top bar link to Tours.
  - **Booking page** `/booking/<reference>`: hold countdown, traveller and contact details, then status, agreed price,
    agreed cancellation policy and history; cancel before confirmation. Guests use their private link (no-referrer)
    or `/booking/lookup` with reference + email. Signed-in Customers see **My bookings** on their dashboard.
  - **Booking desk** (`/admin/bookings`): queue with waiting-for-confirmation first, confirm / not available / cancel
    with a reason, waitlist, booking options with their defaults (quote 30 min, hold 30 min, close 2 days before,
    20 travellers, guest checkout on, waitlist on, infants take no seat).
  - Access: Booking desk staff and Independent approvers now open the Admin dashboard (Travel operations panel);
    Independent approver and Owner get `catalog.publish`; Independent approver and Booking desk `catalog.read`. Staff
    booking views follow access scopes (DEC-16). The staff sign-in page uses the Admin dashboard's role and
    permission list.
  - Phones: fields stay 16 px (no zoom on focus), wide staff tables scroll sideways, the top bar wraps.
- Migration `0007_tour_booking` (new tables only): `tour_package`, `tour_version`, `departure`, `quote`, `booking`
  (`C369-100001` references), `booking_traveller`, `booking_event`, `waitlist_entry`, `booking_setting`; built-in set
  grants above.
- Tests: 74 API tests (10 new: draft not public and second-person publish; line-by-line pricing; **two concurrent
  holds for the last seats give exactly one**, the other offered the waitlist; **an expired hold releases capacity
  once** under three concurrent sweeps; guest token privacy, traveller and age checks, lookup; **the booking keeps
  its price and policy after the tour is repriced and republished**; desk confirm and Phase 3 refusal to cancel a
  confirmed booking; signed-in Customer booking and cancel returning seats; scopes; cut-off, guest checkout switch and
  settings validation and audit). The last-seat test passed 5 runs in a row. 18 browser tests (new, desktop and phone:
  desk drafts a tour and departure, approver publishes, guest prices, holds and checks out, desk confirms, guest
  sees it and finds it again by email, the link without its token shows nothing).
- Not built yet (proposals; options stay open): automatic waitlist offers, withdrawing a submitted version,
  staff-created bookings, region/branch on bookings, per-departure price overrides. Payments, invoices, vouchers and
  refunds (and cancelling confirmed bookings) are Phase 3.
- Review fixes (Codex): the waitlist follows the person's bookings.read scope like the queue; checkout refuses a
  child or infant without an age; the reviewer sees the submitted version's full content (itinerary, prices, extras,
  policy, supplier) before publishing; the reference + email lookup view is read-only (changes need the booking link,
  the account, or the desk). 75 API tests.
- Rolling back to 0.6.0 needs no step (new tables only); see docs/DEPLOY.md.
- Not verified: the real server deploy (owner runs it); email or SMS notifications do not exist yet, so guests must
  keep their booking link or use reference + email.

## [0.6.0] · 2026-12-13 · Agent: Claude
- **The five permission options, each built with a standard default and a setting to change it** (owner, 13 Dec:
  "keep standard as default and keep all options/features/control open", DEC-16):
  1. **Owner** role and built-in set above Office administrator: reads everything, approves everything (plans,
     refunds, payouts, journals, KYC, access sets and requests), changes settings; never prepares, drafts or releases.
     Only a Developer or `server-admin.sh grant <login> owner` gives it; office admins cannot change the Owner's
     account. Developer or Owner now approve power over access and access for Admin/Developer/Owner holders. New
     built-in **Payout releaser** role and set.
  2. **Scopes** on each access request: all records, one region, one branch, or own records. Switched on by default:
     all and own; region and branch are one setting away. Effective access shows what each permission covers.
     Record filtering applies as records arrive (Phase 2) through the tested `inScope` check.
  3. **Amount limits:** a money permission in a set can carry a rupee limit (stored in paise, versioned and approved
     with the set); above ₹50,000 only the Owner approves refunds and payouts (amount and list are settings).
     `GET /api/access/amount-check` answers for any person and amount.
  4. **Eligible mode:** payout release (setting) and any assignment given as "only when activated" work only after the
     person activates them with a two-step code and a reason, for up to 8 hours (setting); "End now" stops early.
     Activations are audited.
  5. **Two-step sign-in required** for every approve, release and reveal permission (the list is a setting). Without
     two-step sign-in these are withheld (not the whole account); the dashboard says what to turn on.
- **Access settings** panel (Admin/Developer dashboards): each option with its value; Developer or Owner changes it
  with a note; audited with before and after (`PUT /api/access/settings`, `system.settings.configure`).
- **Your access** panel on the dashboards: what needs two-step sign-in, and the activation form.
- Migration `0006_permission_options` (additive): roles owner and payout_releaser with built-in sets, scope and mode
  columns on assignments (wider scope CHECK), amount limit on set grants, `access_setting` with defaults,
  `access_activation`.
- **After the update:** Developers and Admins must turn on two-step sign-in (Account page) before approving sets or
  access; everything else works without it. Give the owner's account the Owner role with
  `bash scripts/server-admin.sh grant <login> owner`.
- Tests: 63 API tests (11 new: pure policy checks for withheld permissions, scopes and amounts; defaults; two-step
  rule; settings validation and audit; the Owner; scopes; amount limits; eligible mode by setting and by assignment);
  16 browser tests (new: access settings shown with defaults, scope choices, payout releaser told to turn on two-step
  sign-in). The browser tests' Developer now signs in with two-step sign-in.
- Not built yet (proposals, all options stay open): approval for activations, periodic access reviews, masked fields
  with audited reveal, Owner-approved separation-of-duties exceptions.
- Review fixes (Codex): amount limits count only sources usable now (an unactivated eligible set cannot raise the
  allowance); activation codes respect the sign-in lock; eligible or narrower-than-all access is stored as
  `conditional`, so a code rollback to 0.5.0 fails closed instead of turning it into always-on access. 64 API tests.
- Race fix (found by CI): the per-person conflict check compared access times with `now()`, the start of its own
  transaction, so a check that had waited for a concurrent approval could miss it; it now uses
  `statement_timestamp()`. This was the intermittent failure seen once locally.
- Rolling back to 0.5.0 needs no manual step (fails closed); see docs/DEPLOY.md.
- Not verified: the real server deploy (owner runs it).

## [0.5.0] · 2026-12-13 · Agent: Claude
- **Granular admin permissions (owner point 7, DEC-15).** Built from the structure the owner reviewed:
  - **Permission catalogue:** 72 permissions named `module.resource.action` across 18 modules (accounts and access,
    audit, system, members, KYC, customers, catalog, bookings, payments, refunds, suppliers, attribution, plans,
    earnings, adjustments, payouts, ledger, freelancers, work orders, cases, compliance). Later-phase modules are listed
    now so sets and conflict rules can be planned; their screens arrive with their phase. No permission exists for
    enrolment, recruitment or placement money (AGENTS.md §4.2; checked by a test).
  - **Built-in sets** for the 11 staff roles (Developer, Office administrator, Booking desk, Supplier desk, Support,
    Compliance, Plan author, Finance preparer, Independent approver, Auditor). Giving a role gives its set, as before.
  - **Custom sets:** drafted and sent for approval by one person, published only after someone else approves; changes
    are new versions and the old version stays in force until the change is approved.
  - **Access requests:** a custom set is given to a person (by Member ID, mobile, email or user ID) only after a
    second person approves; an optional last day ends access automatically (India time). Removal is immediate.
  - **Rules:** nobody approves their own set, request or access for themselves (also database CHECKs); power over
    accounts, access or settings, and changes to Admin/Developer accounts, need a Developer; eight separation-of-duties
    pairs (prepare/approve payouts, approve/release payouts, draft/approve plans, request/approve refunds,
    collect/approve KYC, request/approve adjustments, prepare/post journals, change bank details/release payouts) can
    never be held by one person through any mix of roles and sets. Every step is in the audit log.
  - **API:** every route now declares `@Public`, `@SignedIn` or `@Can(permission)`; a route without a rule answers
    403. `/api/auth/me` returns the person's permissions. New `/api/access/*` (catalogue, sets, versions, decisions,
    assignments, revoke, effective access).
  - **Admin dashboard:** new panel "Permission sets and access": waiting approvals (your own shown as "someone else
    must approve"), current access with Remove, request form with last day, all sets with their permissions, new or
    changed set with permissions grouped by module and an instant conflict warning, and "effective access" showing
    each permission a person holds and where it comes from. Account controls follow their own permissions. A person
    with a custom set that includes account, access or audit reading opens the Admin dashboard without an admin role.
- Migration `0005_permission_sets` (additive): `permission`, `permission_set`, `permission_set_version`,
  `permission_set_grant`, `access_assignment`. Rolling back to 0.4.0 is safe: 0.4.0 ignores the new tables and keeps
  checking roles (custom sets then give nothing until 0.5.0 is back).
- Tests: 49 API tests before review (7 new: catalogue equals the database, permissions on routes, the full custom-set flow,
  office-admin vs Developer approvals and the self-approval CHECK, separation of duties across sets, roles and
  requests, versioning and conflict on publish, end dates); 14 browser tests on desktop and mobile (new: Admin drafts a
  set, Developer approves, Admin requests it for a clerk with a last day, Developer approves, the clerk opens the Admin
  dashboard and reads the audit log only, effective access, removal closes it again).
- Not done, waiting for the owner's answers (structure doc): an Owner set above Office admin, region/branch scopes,
  amount limits, eligible (just-in-time) mode for payout release, required two-step sign-in for approve/release/reveal
  holders. Also later: periodic access reviews and masked fields with audited reveal (with the Member/KYC screens).
- Review fixes (Codex): creating an account with conflicting roles is refused; approving a new version of a set
  follows the same rules as giving it (not if you hold it, a Developer when an Admin/Developer holds it); access past
  its last day is closed as `expired`, so a new period can be requested; changes to one person's permissions are
  serialised (advisory lock per person, set row lock), so two concurrent approvals cannot together give both sides of
  a duty. Tests: 52 API tests (3 new). Also fixed a 30-second-boundary flake in the 0.4.0 two-step sign-in test.
- Not verified: the real server deploy (owner runs it).

## [0.4.0] · 2026-12-13 · Agent: Claude
- **Owner's sign-in decisions (13 Dec, DEC-14):**
  - **Open website.** Browsing never needs an account; the top bar shows "Member login", the footer links Customer
    account and Staff sign-in. Customer accounts stay available but optional (guest booking comes with Phase 2 checkout).
  - **One sign-in box** for Member ID, mobile number, email or user ID on every sign-in page. Member IDs (`M000001` …)
    are given with the Member role and never reused. Registration takes a mobile number, an email, or both.
  - **Minimum password length 6.**
  - **Optional two-step sign-in** on the account page: QR code for an authenticator app, confirm with a code, 10 recovery
    codes shown once; sign-in then asks for the code; turning it off needs password and code; Admin/Developer can turn it
    off for someone who lost their phone (`server-admin.sh reset-2fa` too). Secrets are encrypted (AES-256-GCM,
    `DATA_KEY`, generated by the deploy script into `/etc/c369/secrets.env`). Wrong codes count towards the 15-minute lock;
    a code cannot be used twice.
  - **Temporary passwords.** Accounts created by staff or the server, and password resets, must set their own password
    at first sign-in; until then the API allows only "me", sign-out and password change. New: change password page,
    Admin "Reset password" button (`POST /api/admin/accounts/:id/password-reset`).
  - **Developer login `admin.c369`:** created on the server with `server-admin.sh create admin.c369 "Developer" developer
    --set-password` (the password is typed at the prompt, so it is never in the repository or shell history).
- Migration `0004_sign_in_options` (additive): username, mobile, member_code, must_change_password, TOTP columns,
  `mfa_recovery_code`, `login_challenge`; email becomes optional.
- Tests: 42 API tests (8 new: stale code step after password change, identifier parsing, sign-in by every identifier and 6-character minimum, Member IDs,
  temporary passwords, RFC 6238 test vectors, two-step sign-in end to end, code failures lock); 12 browser tests on
  desktop and mobile (new: open website, two-step sign-in, forced password change, Member sign-in by mobile and by
  Member ID). Verified on the simulated server: see docs/progress.md.
- Not done: SMS codes (needs a paid SMS provider; ask first), guest checkout (Phase 2), granular admin permissions
  (structure proposed separately, build next).
- Rollback to 0.3.0: 0.3.0's account list fails when any account has no email; docs/DEPLOY.md ("Roll back") gives the
  steps to run first. Existing Members get Member IDs in the migration (oldest first).
- Review fixes (Codex): a code step started before a password change or reset can no longer finish; Member ID
  backfill; rollback steps documented.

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
