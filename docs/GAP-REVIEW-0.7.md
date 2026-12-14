# Gap review of v0.7.0: where the product still feels like a skeleton

Method: the app was built from `main` (v0.7.0), run against a fresh PostgreSQL 16 database, and walked in a browser as
every working role (Developer, Owner, Admin, Booking operator, Independent approver, Member, guest Customer) on
14 Dec 2026. The full tour flow worked end to end (draft → departure → submit → publish by a second person → guest
price, hold, checkout → desk confirm → customer sees Confirmed). The gaps below are about usability, navigation and
missing pieces, not broken core logic. Each item names the evidence and a proposed fix. Nothing listed as "build" has
been changed; those need the owner's go-ahead. Every fix keeps the existing options and settings (standing rule).

**Status after 0.9.0 (14 Dec 2026):** done: 1, 2, 3 (owner chose full controls for the Developer, DEC-18), 4 (booking
emails; SMS still open), 5, 6, 7, 8, 9, 10, 13, 16, 17, 18, 20, 22. Open: 11, 12, 14, 15, 19, 21, 23.

Priority: **P1** blocks or confuses daily work now · **P2** makes it feel unfinished · **P3** polish.

## P1: blocks or confuses daily work

| # | Gap | Evidence | Proposed fix | Size |
|---|---|---|---|---|
| 1 | No operator guide; release notes were command lists | Owner feedback | `docs/OPERATOR-GUIDE.md` (this pull request) | done |
| 2 | Admin dashboard is one very long page (about 6,000 px): accounts, create form, permission sets, a 60-box permission picker, settings, audit log and roles all stacked, no section links | Screenshot of `/admin` as Developer | Split into tabs or sub-pages: Overview · Accounts · Access (sets, requests, settings) · Audit log · Travel. Keep every control; only move them | M |
| 3 | Developer cannot reach tours or the booking desk, and so cannot change booking options, although the booking options page says the "configure settings" permission is enough | Built-in Developer set has no `catalog.*` / `bookings.*`; `/admin/bookings` answers 404 for the Developer | Decision for owner: (a) add read-only `catalog.read` + `bookings.read` to the Developer set, or (b) keep it and fix the wording. Recommend (a), read-only | S |
| 4 | Customers are never told that their booking was confirmed or not available | No email/SMS adapter yet | Notification adapter (email first, SMS behind the same adapter) with booking-confirmed / not-available / hold-expired messages; until then the desk card shows "Tell the customer" with the contact | M |
| 5 | Staff dashboard "Dashboards" page tells a booking operator that travel operations "arrive later (Phase 2–3)" although they are live | `apps/web/app/dashboard/page.tsx` `STAFF_LATER` | Remove `booking_operator` and `independent_approver` lines there; link straight to Tour catalogue / Booking desk | S |
| 6 | Role description says Booking operator "Publishes departures", but publishing needs a second person | Roles panel text (migration 0002 data) | Migration that updates the description text | S |
| 7 | After **Send back** on a first version, the editor opens empty ("Start v1") and the reviewer's note is not shown; the operator must retype the tour | `catalog.service.ts` `adminList` filters out `rejected`; `TourManager` falls back to blank | Show the latest rejected version and its review note; prefill the next draft from it; show the true next version number | S |
| 8 | Booking operator's Admin dashboard shows two empty panels ("Your role does not include the account list", "The audit log could not be loaded…") | Screenshot `/admin` as booking operator | Hide panels the person cannot use (show them only in preview mode) | S |

## P2: makes it feel unfinished

| # | Gap | Evidence | Proposed fix | Size |
|---|---|---|---|---|
| 9 | Public home page shows a technical "System status" table (versions, schema) to customers; no featured tours, no brand content | Screenshot `/` | Home: hero, featured published tours, how booking works, contact; move system status to the Developer dashboard (already there) | M |
| 10 | Tours have no photos | No image field | Image upload through a storage adapter (build plan: storage adapter task) with alt text; gallery on tour page and card | M |
| 11 | No staff booking detail page; the desk is a single list with no search by reference, name, mobile or date | `/admin/bookings` | Search and date filters; booking detail page with history, notes and contact actions | M |
| 12 | Staff cannot create a booking for a phone customer (`bookings.create` exists, no screen) | Permission catalogue | Staff booking form reusing the public quote/hold, with "on behalf of" contact | M |
| 13 | Same departure dates can be added twice without warning | Two identical departures created in the walk | Warn on duplicate dates (allow with a confirm, for split allotments) | S |
| 14 | Tour editor uses typed formats (`title | details`, `code | name | price | per`, `days | %`) | `TourManager` | Row editors with add/remove buttons; keep paste-in as an option | M |
| 15 | No forgot-password self-service | Reset only by an administrator | Reset by email or SMS code once the notification adapter exists; administrator reset stays | M |
| 16 | No top navigation inside staff areas: pages link back with a text line only | `/admin/tours`, `/admin/bookings` | Staff side menu (Overview, Tours, Bookings, Accounts, Access, Audit) shown by permission | S |
| 17 | Success messages are plain text under the title and easy to miss; new-tour form stays open after creating | Walk screenshots | Styled toast/banner; collapse the form and open the new tour | S |
| 18 | Discounts per departure are impossible from the form (negative supplement refused) | `paise()` in `TourManager` | Add a discount option or allow a signed amount | S |
| 19 | Member dashboard is nine "Phase 4" placeholders | Screenshot `/member` | Until Phase 4: show the Member ID, profile, published tours to share, and a plain explanation; Phase 4 builds the rest | S now, L later |

## P3: polish

| # | Gap | Proposed fix |
|---|---|---|
| 20 | Departure table squeezes headers ("Supplem ent", "Stat us") | Wider layout or stacked rows on narrow widths |
| 21 | Audit log shows codes such as `account.password_changed` | Plain words for each action, with a filter and export (permission exists) |
| 22 | Raw status words on the desk filters ("hold expired") | Use the same customer-friendly words as the booking page, with counts per status |
| 23 | No favicon, logo or brand colours | Brand pack from the owner |

## Proposed order of work (each one branch and release)

1. **0.7.1 (this pull request):** operator guide, this review, roles list in `docs/DEPLOY.md` corrected.
2. **0.8.0, "usable staff area":** items 2, 3 (after the owner's choice), 5, 6, 7, 8, 13, 16, 17. Mostly screens,
   one small migration; no business rules change.
3. **0.9.0, "customer-ready storefront":** items 9, 10 (with the storage adapter), 18, 20, 22, and the notification
   adapter for item 4 in sandbox mode.
4. **Then Phase 2 follow-ups and Phase 3** as in `docs/progress.md` (staff bookings 12, desk search 11, payments).

Decisions needed from the owner: item 3 (Developer read access to tours and bookings) and whether to start 0.8.0.
