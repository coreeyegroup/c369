# LinkUp369 operator guide (v0.15.x)

This guide is for the people who run LinkUp369: the owner, office staff and whoever looks after the server. It
explains every step in order, what each command or button does, what you should see, how to check it worked, and
what to do when it does not.

Everything here was checked against the code at v0.11.0; 0.12.0 changes only the look of the public site; 0.13.0 adds the booking-journey settings in 8.10; 0.14.0 adds the effect settings there; 0.15.0 adds the theme, the gold arcs and the Private Travel settings there and the Enquiries desk in 8.13 (section 8.10 grew in 0.11.0 with the home page settings; 8.11 and 8.12 are new in 0.10.0) and walked through in a browser on a fresh copy of the app
(14 Dec 2026): staff accounts were created, a tour was drafted with photos, published by a second person, shown on the
home page, booked by a guest and confirmed at the booking desk, and the booking emails were checked in sandbox mode
and against a real mail server. Where something is not built yet, the guide says so plainly (section 10).

Contents

1. How LinkUp369 is put together (read once)
2. Server: first-time setup
3. Server: every update (deploy), checking, rolling back
4. Your first sign-in and the Developer account
5. Creating staff accounts and giving roles
6. Two-step sign-in (authenticator app)
7. Permission sets, approvals, Owner and access settings
8. Tours: from draft to on sale to confirmed booking (photos, emails, website texts, legal pages, complaints)
9. Members and Customers
10. What is not built yet
11. Troubleshooting
12. Quick reference (all commands, pages and roles)

---

## 1. How LinkUp369 is put together

| Part | What it is | Where it lives on the server |
|---|---|---|
| Website | The pages people see (Next.js) | service `c369-web`, port 3100 on the server only |
| API | The business rules and the database access (NestJS) | service `c369-api`, port 4100 on the server only |
| Database | PostgreSQL database `c369` | service `postgresql` |
| Caddy | Puts the site on `https://linkup369.com` with a free certificate | service `caddy`, `/etc/caddy/Caddyfile` |
| Code | A copy of the GitHub repository | `~/c369` (user `coreeye`) |
| Releases | One folder per deployed version; `current` points to the live one | `/opt/c369/releases/`, `/opt/c369/current` |
| Settings | Domain, ports, environment | `/etc/c369/c369.env` |
| Secrets | Database password and `DATA_KEY` (encrypts two-step secrets) | `/etc/c369/secrets.env` |
| Backups | A database backup and a photos backup before every deploy (newest 14 of each kept) | `/var/backups/c369/` |
| Photos | Tour photos uploaded by staff (0.9.0) | `/var/lib/c369/media/` (created by systemd for `c369-api`) |
| Email | Booking emails: written to an outbox in the database, then sent by the API (section 8.9) | provider set in `/etc/c369/c369.env`, password in `/etc/c369/secrets.env` |

Three rules that explain most of what you will see:

- **Two people for every important change.** A tour version is published by someone other than the person who
  submitted it. A permission set or an access request is approved by someone other than the person who asked. Nobody
  can change their own roles or status. For the pilot you need **at least two staff accounts**, used by two people.
- **A reason for every change.** Most staff buttons ask for a reason or note. It is saved in the audit log
  (staff menu, "Audit log").
- **The website never needs an account to browse or book.** Customers can book as guests. Members sign in on their
  own page. Staff sign in on the staff page.

---

## 2. Server: first-time setup

Do this once on the Ubuntu server `core-node`, signed in over SSH as `coreeye` (not root). The scripts ask for your
sudo password when they need it. Every script is safe to run again: if a step is already done, it is skipped.

### Step 2.1 Point the domain at the server

In your DNS provider, create an **A record** for `linkup369.com` pointing to the server's public IP address. If the
domain goes through Cloudflare, set SSL mode to **Full (strict)**.

Check: on your own computer run `ping linkup369.com`; it should show the server's IP. DNS can take a few minutes.

### Step 2.2 Get the code

```
cd ~
git clone https://github.com/coreeyegroup/c369.git   # only if ~/c369 does not exist yet
cd ~/c369 && git fetch origin && git switch main && git pull --ff-only origin main
```

What it does: downloads the latest approved code (`main`). Expected: `Already up to date.` or a list of changed files.

### Step 2.3 Install everything the app needs

```
bash scripts/server-install.sh
```

What it does, in order (each line of output starts with `==>` for a step, ` OK` for success, `WARN` for something
to note, `ERROR` when it stopped):

1. Installs missing base packages (curl, git, PostgreSQL if no database server exists yet). Packages already
   installed are left alone.
2. Installs Caddy from Caddy's official repository if it is not installed.
3. Creates the system user `c369` and the folders `/opt/c369`, `/etc/c369`, `/var/backups/c369`.
4. Installs the Node.js version pinned in `.node-version` into `/opt/c369/toolchain` (separate from any other Node).
5. Writes `/etc/c369/c369.env` (domain, ports). Existing values are kept.
6. Creates the PostgreSQL user and database `c369` with a generated password saved in `/etc/c369/secrets.env`.
7. Firewall: never switched on unless you ask (see options below). If ufw is already on, ports 80 and 443 are opened.
8. Installs the `c369-api` and `c369-web` services and adds the c369 block to Caddy (other sites are not touched).

Expected last line: `==> Install complete. Next: bash scripts/server-deploy.sh`

Options (first run only; type them before `bash`):

| Option | Default | Use it when |
|---|---|---|
| `C369_DOMAIN=…` | `linkup369.com` | You use another domain |
| `C369_API_PORT=…` / `C369_WEB_PORT=…` | 4100 / 3100 | Another program already uses those ports |
| `C369_DB_NAME=…` | `c369` | You want another database name |
| `C369_ENABLE_FIREWALL=1` | off | You want ufw switched on with SSH, 80 and 443 open (leave off if other services need other ports) |

Example: `C369_API_PORT=4110 C369_WEB_PORT=3110 bash scripts/server-install.sh`

If it fails: read the `ERROR` line. Common ones are in section 11. Fix the cause and run the same command again.

### Step 2.4 First deploy

```
bash scripts/server-deploy.sh
```

This is the same command as every update; section 3 explains each step. Expected last lines:

```
 OK v0.7.0 (abc1234) is live
 OK https://linkup369.com serves v0.7.0
==> Done. Rollback if needed: bash scripts/server-rollback.sh
```

If the last check says `did not answer correctly yet (DNS, certificate or proxy)`, the app itself is running; the
public address is not ready. Wait a few minutes for DNS and the certificate, then run `bash scripts/server-status.sh`.

### Step 2.5 Back up the secrets file

Copy `/etc/c369/secrets.env` somewhere safe off the server (a password manager is fine). Without `DATA_KEY`,
two-step sign-in has to be reset for every account that uses it.

```
sudo cat /etc/c369/secrets.env
```

Then go to section 4 to create the first account.

---

## 3. Server: every update, checking, rolling back

### 3.1 Deploy an update

When a new version is merged on GitHub (the pull request title starts with its version, for example `0.7.1: …`):

```
cd ~/c369 && git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh
```

What each part does:

| Part | What it does |
|---|---|
| `cd ~/c369` | Go to the code folder |
| `git switch main` | Make sure you are on the approved branch |
| `git pull --ff-only origin main` | Download the newest approved code; refuses if the folder was edited by hand |
| `bash scripts/server-deploy.sh` | Build, back up, migrate, switch, check (below) |

What the deploy does, in order. The live site keeps running until step 5.

1. Refuses to run if files in `~/c369` were edited by hand (`ERROR This checkout has local changes…`).
2. If this exact version is already live and healthy it says `is already live` and stops.
3. Builds a new release folder in `/opt/c369/releases/<date>-v<version>-<commit>` (`OK Built …`). If the build fails:
   `ERROR Build failed. Nothing changed on the live site.`
4. Backs up the database (`OK Database backup /var/backups/c369/….dump`) and the tour photos (`OK Photos backup
   …-media.tar.gz`, from 0.9.0, once photos exist), then applies new database changes
   (`[migrate] applying 0007_…` lines). If a migration fails it is undone and the old version keeps running.
5. Switches `/opt/c369/current` to the new release and restarts the two services.
6. Health check on the server. If it fails, it **switches back to the previous release by itself** and prints the
   last log lines: `ERROR Deploy of v… failed and was rolled back.`
7. Checks the public address `https://linkup369.com`.
8. Keeps the newest 3 releases and 14 backups, deletes older ones.

Expected end: the three lines shown in step 2.4.

Options: `bash scripts/server-deploy.sh --force` rebuilds and redeploys even if the version is already live (use it
after changing `/etc/c369/c369.env`). If the release notes say a new install step was added, run
`bash scripts/server-install.sh` first, then the deploy.

### 3.2 Check that everything is healthy

```
bash scripts/server-status.sh
```

It only reads; it changes nothing. What a healthy result looks like:

```
==> Live release: /opt/c369/releases/20261214-…-v0.9.0-abc1234
==> Services
    c369-api     active
    c369-web     active
    caddy        active
    postgresql   active
==> Health on this server
    PASS  web /healthz     200 v0.9.0 production
    PASS  web home page    200
    PASS  api /api/health  200 v0.9.0 production
    PASS  api /api/ready   200 db=true schema=0009_storefront
==> Health through https://linkup369.com
    PASS  … (the same four lines)
==> Latest backups
==> Recent errors since this release went live (2026-12-14T…Z)
    none
```

Any `FAIL`, or a service that is not `active`, is a problem: see section 11. "Recent errors" lists warnings only
from the moment the live release passed its deploy check; lines from earlier releases are left out. To see the whole
history: `sudo journalctl -u c369-api -u c369-web -p warning -n 50`. In the browser, the home page
`https://linkup369.com` also shows a "System status" table with green dots for Web, API, Database and Schema.

Live logs (press Ctrl+C to stop watching): `sudo journalctl -u c369-api -u c369-web -f`

### 3.3 Roll back to the previous version

Use this when a new version misbehaves after a successful deploy.

```
bash scripts/server-rollback.sh --list     # shows kept releases; * marks the live one
bash scripts/server-rollback.sh            # goes back one release
bash scripts/server-rollback.sh <id>       # goes back to a specific one from --list
```

Expected: `OK Live: <release id>. The next 'server-deploy.sh' deploys the checked-out commit again.`

A rollback changes the code only; the data stays. That is safe because database changes are always additive. Special
cases for very old versions are listed in `docs/DEPLOY.md`, "Roll back".

### 3.4 Restore the database from a backup

Only when the data itself must go back (for example, a mistaken bulk change). It erases everything written after the
backup was taken.

```
sudo systemctl stop c369-api c369-web
sudo ls -1t /var/backups/c369/ | head                  # pick a file
sudo -u c369 bash -c 'set -a; . /etc/c369/secrets.env; pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "$1"' _ /var/backups/c369/<file>.dump
sudo systemctl start c369-api c369-web && bash scripts/server-status.sh
```

Photos are backed up next to each database backup (`…-media.tar.gz`). To put the photos back as they were at that
backup (photos uploaded after it are removed):

```
sudo systemctl stop c369-api
sudo mv /var/lib/c369/media /var/lib/c369/media.before-restore
sudo tar -xzf /var/backups/c369/<file>-media.tar.gz -C /var/lib/c369
sudo systemctl start c369-api
```

Restore the database and the photos from the same backup time, so every photo the database names exists. These
backups are on the same server; set up copies outside it once (section 3.6).

### 3.5 Move to another web address

Use this once to move the live site from `c369.coreeye.in` to `linkup369.com`. Until you do, the site stays on
`c369.coreeye.in`, so read that address wherever this guide says `https://linkup369.com`.

1. Where the domain is registered, create an **A record** for `linkup369.com` with the server's IP address, and one for
   `www.linkup369.com`. Check: `ping linkup369.com` shows the same IP as `ping c369.coreeye.in`.
2. On the server: `cd ~/c369 && bash scripts/server-domain.sh linkup369.com`

If the domain does not point at the server yet, it says so and changes nothing. Expected end:
`==> The site now uses https://linkup369.com`. The old address keeps sending visitors to the same page on the new one,
so links in old emails and Member share links still work; keep its DNS record. Everyone signs in again once.

### 3.6 Backups outside the server (0.29.0)

Do this once. It needs a second place: another server, cloud storage or a second disk.

1. `cd ~/c369 && bash scripts/server-backup.sh setup` and answer the questions. It ends with "copied outside the server".
2. `bash scripts/server-backup.sh show-key` and write the key down somewhere that is not this server.
3. `bash scripts/server-backup.sh test-restore`. It ends with "The backup can be restored."

After that a copy is made every night at 3:00. Finance and the Developer page warn when one is late. Repeat step 3 every three
months. When the whole server is lost: `docs/DEPLOY.md`, "Backups outside the server".

---

## 4. Your first sign-in and the Developer account

Accounts are created on the server with `scripts/server-admin.sh`, or later on the website by an administrator.

### Step 4.1 Create the Developer account (the software super-administrator)

```
cd ~/c369
bash scripts/server-admin.sh create admin.c369 "Developer" developer --set-password
```

It asks for a password twice (not shown while you type; at least 6 characters). Expected output:

```
Created admin.c369 with roles developer.
The password must be changed at the first sign-in.
```

Without `--set-password` it makes a random password and prints it once (`Temporary password (shown once): …`).
Either way the password is temporary: you choose a new one at first sign-in. Add `--no-forced-change` after
`--set-password` to skip that.

### Step 4.2 Create the business Owner account

```
bash scripts/server-admin.sh create owner@yourdomain.in "Owner Name" owner
```

Note the temporary password it prints. The Owner role can only be given from this command line or by a Developer.

### Step 4.3 Sign in

1. Open `https://linkup369.com/developer/sign-in`.
2. In **Member ID, mobile, email or user ID** type `admin.c369`. Type the password. Press **Sign in**.
3. You land on **Set your own password**. Type the temporary password, your new password twice, press the button.
4. You arrive at the **Developer dashboard**.

Which sign-in page to use:

| Who | Page | Lands on |
|---|---|---|
| Developer | `/developer/sign-in` | `/developer` |
| Owner and office staff | `/admin/sign-in` ("Staff sign-in" in the footer) | `/admin` |
| Member | `/member/sign-in` ("Member login" in the footer) | `/member` |
| Customer (optional account) | `/sign-in` ("Sign in" at the top, "Customer account" in the footer) | `/customer` |

Each page only lets in accounts that belong there; otherwise it says "This account has no … access" and signs out.
Five wrong passwords lock the account for 15 minutes. The top bar shows **Dashboards** (every dashboard you can open)
and your name (your account page).

### Step 4.4 The staff menu

Every staff page has the same menu under its title. It only shows the areas your roles can open:

| Menu item | Page | What is there |
|---|---|---|
| **Overview** | `/admin` | What needs your attention (for example "turn on two-step sign-in"), account counts, one card per area, and the panels planned for later phases |
| **Tours** | `/admin/tours` | Tour catalogue: drafts with photos, departures, review and publishing (section 8) |
| **Bookings** | `/admin/bookings` | Booking desk with counts per status, the emails sent to each customer, waitlist and booking options (section 8) |
| **Commissions** | `/admin/commissions` | Commission plans, where they apply, tour costs, and what each sale earned (section 9.1). Plan author, Independent approver, Finance preparer, Owner, Auditor, Developer |
| **Accounts** | `/admin/accounts` | Find, create and change accounts and roles (section 5) |
| **Access and approvals** | `/admin/access` | Permission sets, requests waiting for approval, access settings (section 7) |
| **Enquiries** | `/admin/enquiries` | Private consultation requests from the Private Travel page; move New, In conversation, Closed with internal notes (section 8.13). Support, Compliance and Auditor (read), Developer |
| **Complaints** | `/admin/grievances` | Complaints from the public with their ticket, due dates and overdue flags; acknowledge and resolve (section 8.12). Support, Compliance (read), Developer |
| **Website** | `/admin/website` | Business name, contact details, featured tours, company details, Grievance and Nodal Officers, complaint timers, hidden tours (section 8.10). Owner and Developer |
| **Legal and help pages** | `/admin/pages` | About, help and legal pages: write a version, a second person publishes it (section 8.11). Admin and Developer write; Owner, Independent approver and Developer publish |
| **Audit log** | `/admin/audit` | The latest 100 changes with who, when and why, and the list of roles |
| **System** | `/developer` | Developer only: versions, database, every dashboard |

### Step 4.5 What the Developer can do

From v0.8.0 the Developer holds **every control on every screen**: accounts, access, audit, tours, bookings and
booking options, next to Admin and staff (owner's decision, DEC-18). Two limits stay, because they are legal and
financial safety rules: a Developer never publishes a tour version they submitted themselves, and never holds the
approving or releasing side of money, KYC or journal work it could also prepare (payout approval and release,
refund approval, plan approval, adjustment approval, journal posting, KYC approval; these arrive in later phases and
stay with the Owner and Independent approver). Approve, release and reveal permissions need two-step sign-in
(section 6).

---

## 5. Creating staff accounts and giving roles

You need the Developer or Admin role (or a permission set with "Create accounts" / "Give and remove built-in roles").

### 5.1 On the website

1. Sign in and choose **Accounts** in the staff menu (`/admin/accounts`).
2. In **Accounts and roles**, fill **Reason for changes** first (for example `new booking desk staff, approved by
   owner`). Every button below uses this reason.
3. Scroll to **Create an account**. Fill **Name** and at least one of **Email**, **Mobile number**, **User ID**.
   Tick the roles. Press **Create account**.
4. A blue box shows the temporary password once. Give it to the person (in person or by phone, not by email if you
   can avoid it), then press **I have handed it over**.
5. The person signs in on their page and chooses their own password.

On each account row you can:

| Control | What it does |
|---|---|
| **Give role…** + **Give** | Adds a role |
| **×** on a role chip | Removes that role |
| **Disable** / **Enable** | Blocks or restores sign-in |
| **Change details** | Corrects the name, email, mobile or user ID. Check who is asking first: these are what they sign in with |
| **Reset password** | Makes a new temporary password (shown once) and ends their sessions |
| **Turn off two-step** | For a lost phone (shown only when two-step is on) |

Use **Find** to search all accounts by part of an email, name or a role (for example `member`).

Limits that are on purpose: nobody can change their own account here (your own name, mobile
and email are on your account page, with your password); only a Developer can give or remove Admin,
Developer or Owner, or change those accounts; the last active Admin or Developer cannot be removed or disabled.

### 5.2 On the server (same results, useful when locked out)

```
bash scripts/server-admin.sh list                                   # all accounts, Member ID, status, 2-step, roles
bash scripts/server-admin.sh create ravi@yourdomain.in "Ravi" booking_operator
bash scripts/server-admin.sh grant <login> independent_approver
bash scripts/server-admin.sh revoke <login> independent_approver
bash scripts/server-admin.sh reset-password <login> [--set-password]
bash scripts/server-admin.sh reset-2fa <login>
bash scripts/server-admin.sh disable <login>    |   enable <login>
```

`<login>` is an email, mobile number, user ID or Member ID. Every change is in the audit log as "system".

### 5.3 Which role for whom (what works today)

| Role (code) | Works today | Notes |
|---|---|---|
| Developer (`developer`) | Every control: accounts (including Admin/Owner), access, settings, audit, tours, bookings, booking options, system status | Never publishes its own submission; never approves or releases money it could prepare (step 4.5) |
| Owner (`owner`) | Reads everything (accounts, tours, bookings, audit), publishes tours and legal and help pages, approves permission sets and access, changes access settings and booking options | Approvals need two-step sign-in on (section 6). Cannot create accounts or draft tours |
| Admin (`admin`) | Creates accounts, gives roles (not Admin/Developer/Owner), permission sets and access requests, audit log; writes legal and help pages (8.11) | Approving sets or access needs two-step sign-in on. No tours or bookings |
| Booking operator (`booking_operator`) | Creates and edits tours, departures and seats; submits for review; works the booking desk | Cannot publish; cannot change booking options |
| Independent approver (`independent_approver`) | Publishes or sends back submitted tour versions and page versions; reads tours | Also approves refunds, commission plans, costs and corrections (9.1); payouts arrive in Phase 6 |
| Auditor (`auditor`) | Reads accounts, permission sets, tours, bookings, audit log | Changes nothing |
| Compliance (`compliance`) | Reads accounts and the audit log | Cases, holds and KYC arrive later |
| Member (`member`) | Member sign-in and dashboard; gets a Member ID (M000001…) | Earnings under Business, Statements (9.1) |
| Customer (`customer`) | Customer dashboard with their bookings | Anyone can also register at `/register` |
| Support (`support`) | Staff sign-in; **Complaints**: reads, acknowledges and resolves complaints (8.12) | Other cases arrive in later phases |
| Plan author (`plan_author`) | Writes, previews and submits commission plans, their use and tour costs (9.1) | Never approves them |
| Finance preparer (`finance_preparer`) | Payments and refund requests (8.15); reads plans and earnings, asks for corrections and month closing (9.1) | Payout batches arrive in Phase 6 |
| Freelancer, Supplier operator, Payout releaser | Sign-in works | See sections 8.15 and 10 |

Recommended pilot set-up: the Owner (`owner`), one or more booking desk staff (`booking_operator`), and the
Developer. The Owner then publishes what the desk submits. If the Owner should not publish, give a second person
`independent_approver`.

---

## 6. Two-step sign-in (authenticator app)

Two-step sign-in is optional for each person, but some permissions only work when it is on. By default these are
every **approve**, **release** and **reveal** permission, for example "Approve or reject permission sets" and
"Approve or reject access requests". When a person holds one without two-step sign-in, their dashboard shows a yellow
box: "Turn on two-step sign-in to use: …". Publishing tours does **not** need it.

Turn it on:

1. Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy or similar).
2. Click your name in the top bar (account page). In **Two-step sign-in** press **Set up two-step sign-in**.
3. Scan the QR code with the app (or type the key shown under it).
4. Type the 6-digit code from the app and press **Turn on**.
5. Ten recovery codes appear **once**. Save them somewhere safe, then press **I have saved them**. Each works once
   if you lose your phone.

From then on, after your password the sign-in page asks for **Code from your authenticator app** (or a recovery
code). If the code is refused, check that the phone's clock is set automatically.

Turn it off: account page, type your password and a current code, press **Turn off two-step sign-in**.

Lost phone and no recovery codes: an administrator presses **Turn off two-step** on your row, or on the server:
`bash scripts/server-admin.sh reset-2fa <login>`.

---

## 7. Permission sets, approvals, Owner and access settings

Roles come with a **built-in permission set** (listed under **Permission sets**, "comes with the role"). When a
role does not fit, make a **custom permission set** and give it to a person for a period. Both steps need a second
person.

Everything is on **Access and approvals** in the staff menu (`/admin/access`). Fill **Note or reason** at the top
first: every button there uses it.

### 7.1 Make a custom permission set

1. Under **New permission set** type a **Name** (for example `Tour reviewer`) and an optional **Description**.
2. Tick the permissions. Those marked "works from phase n" have no screen yet. For money permissions you can type an
   optional limit in rupees.
3. If two ticked permissions must be done by different people (for example preparing and approving payouts), a red
   message explains it and the button stays off.
4. Press **Send for approval**. The set appears under **Waiting for approval**.
5. A second person with "Approve or reject permission sets" (Admin, Developer or Owner, with two-step sign-in on)
   presses **Approve set** or **Reject**. Sets that include power over accounts, access or settings need a
   Developer or the Owner.

To change a set later: open it under **Permission sets**, press **Change this set**, adjust, **Send for approval**.

### 7.2 Give a custom set to a person

1. Under **Request access for a person** type their Member ID, mobile, email or user ID.
2. Pick the **Permission set**.
3. **Covers**: "All records" or "Own records only" (Region and Branch can be switched on in access settings).
4. **Mode**: "Always on", or "Only when activated" (the person switches it on for a few hours with a two-step code
   and a reason, from the **Your access** box on their dashboard).
5. **Last day** (optional): access ends automatically after that day.
6. Press **Send request**. A second person presses **Approve access** or **Reject**. Nobody approves their own access
   or a request they made.

**Current access from custom sets** lists who holds what; **Remove** takes it away. **Effective access** shows every
permission a chosen person has and where it comes from.

### 7.3 The Owner

The Owner role is given only by a Developer or the server command line (step 4.2). It reads everything, gives the
final approvals and changes business settings. The Owner signs in at `/admin/sign-in` and should turn on two-step
sign-in first (section 6), because approvals need it.

### 7.4 Access settings (standard defaults, every option kept)

At the bottom of **Access and approvals**. Only a Developer or the Owner can change them; each change needs the
note at the top and is audited. Open a line, change it, press **Save**.

| Setting | Default | What it controls |
|---|---|---|
| Scope levels that can be given | All records, Own records only | Switch on Region and Branch when you need them |
| Above this amount the Owner must approve | ₹50,000 | For refunds and payout batches (Phases 3 and 6) |
| Approvals the Owner amount applies to | Approve refunds, Approve payout batches | Which approvals the amount covers |
| Permissions that work only while activated | Release approved batches to the bank | Payout release must be switched on for a few hours |
| Longest activation (hours) | 8 | 1 to 24 |
| Permissions that need two-step sign-in | every approve, release and reveal permission (19) | Add or remove any permission |

---

## 8. Tours: from draft to on sale to confirmed booking

This is the full business flow that works today. It needs two staff people: one who prepares (booking operator) and
a different one who publishes (Owner or independent approver).

### 8.1 Who does which step

| Step | Who | Page |
|---|---|---|
| Create tour, edit draft, add departures, submit | Booking operator or Developer | `/admin/tours` |
| Publish or send back | Owner, Independent approver or Developer (never the submitter) | `/admin/tours` |
| Browse, price, hold, book | Anyone (guest or signed in) | `/tours` |
| Confirm, mark not available, cancel | Booking operator or Developer | `/admin/bookings` |
| Change booking options | Owner or Developer | `/admin/bookings` |
| Change website texts and featured tours | Owner or Developer | `/admin/website` |
| Turn on real email sending | The person who runs the server | `/etc/c369/…` (section 8.9) |

**Tours** and **Bookings** appear in the staff menu only for people whose roles include them.

### 8.2 Create a tour (booking operator)

1. Sign in at `/admin/sign-in`, choose **Tours** in the staff menu.
2. Click **New tour** to open the form.
3. **Web address**: the end of the tour's address, lower-case letters, digits and dashes (for example
   `coorg-coffee-trails` gives `/tours/coorg-coffee-trails`). It cannot be changed later.
4. **Title**, **Type** (Domestic or International), **Destination**, **Nights** (0 for a day tour), **Summary**.
5. **Itinerary**: one day per line, written as `title | details`, for example
   `Arrive Madikeri | Raja seat sunset`.
6. **Included** and **Not included**: one item per line.
7. **Prices per person in ₹**: fill only what you offer (adult single, double, triple room; child with bed; child
   without bed; infant, where 0 means free). Commas are fine (`9,500`). Set the child and infant age limits.
8. **Optional extras**: one per line, `code | name | price | person or booking`, for example
   `guide | Private guide | 1200 | booking`.
9. **Cancellation refunds**: one tier per line, `days before departure | refund %`, for example `30 | 90` and
   `7 | 50`.
10. **Policy text shown to customers**. **Holiday styles**: tick the styles the tour belongs to (the list comes from
    the Website setting "Holiday styles"); customers browse by them. **Tour operator**: the company that runs the
    trip; customers see "Hosted by …" on the tour page while the Website setting "Name the tour operator"
    is Yes. **How this tour is sold**: Principal (we sell our own package and answer for it), Agent (we sell on behalf
    of the operator) or Marketplace (the operator sells through our site; we run the platform, payment and
    complaints). New tours start with the Website setting "How new tours are sold" (Agent). Ask counsel and your CA
    which model fits each operator before selling to real customers.
11. Press **Create draft**. A green message "Tour created as a draft. Open … above to add departures and submit it."
    appears, the form closes, and the tour appears in the list as **Not on sale · v1 draft**.
12. Photos are added after creating the tour (the form says so): see 8.2a.

### 8.2a Add photos (booking operator)

Photos are part of the draft, so the reviewer sees them and they go on sale only when a second person publishes.

1. Open the tour (click its name). In the edit form, find **Photos (the first one is the cover)**.
2. Press **Choose Files** under **Upload photos** and pick one or more JPEG, PNG or WebP files (from a phone or a
   computer). Landscape photos look best. Each file can be up to 5 MB (setting `MEDIA_MAX_MB`). While it works the
   page says "Uploading 1 of 3…", then "3 photos uploaded and added below. Describe each one, then save the draft."
3. Under each photo, fill **Describe photo n** in a few words, for example `Coffee estate at sunrise`. This text is
   read aloud to blind customers and shown if a photo cannot load; at least 3 characters.
4. Order them with **↑** and **↓**. The first one is the cover on the tour card and the large photo on the tour page.
   **Remove** takes a photo off this draft (it stays in the tour's library, listed under "In this tour's library but not
   shown", where **Show** puts it back).
5. Press **Save draft**. Then submit as in 8.4.

What you should see: after publishing, the tour card on the home page and on `/tours` shows the cover photo, and the
tour page shows all photos (the first one large). Before publishing, the photos are visible only to staff.
If a file is refused: "Only JPEG, PNG or WebP photos can be uploaded" (convert it, for example save as JPEG) or
"The photo is larger than 5 MB" (save it smaller). Without photos, the card shows the destination on a coloured band.

### 8.3 Add departures (booking operator)

1. Click the tour's name to open it. Scroll to **Departures**.
2. Fill **Start** and **End** dates, **Seats** (default 20), **Rooms** (default 10), optional **Supplement ₹ per
      person** (an extra charge for that date; type a minus, for example `-500`, for a discount), **Allotment**
   ("Confirmed" when you hold the rooms, "On request" when the supplier must confirm each booking).
3. Press **Add departure**. Repeat for each date. If those exact dates already exist, it refuses with "A departure
   with these dates already exists". To add a second departure on the same dates on purpose (for example a separate
   allotment), tick **Add even if these dates exist** and press **Add departure** again.

Change a departure later in its row: new seat and room totals plus a **Reason**, then **Save**; or **Close** /
**Reopen** (with a reason) to stop or restart sales. Totals cannot go below what is already held or booked.

### 8.4 Submit for review (booking operator)

1. In the open tour, optionally type a **Note for the reviewer** (what changed).
2. Press **Submit v1 for review**. The tag changes to **v1 waiting for review**. The draft cannot be edited while it
   waits.

### 8.5 Publish (Owner or independent approver, a different person)

1. Sign in at `/admin/sign-in`, choose **Tours** in the staff menu, click the tour.
2. Read the summary of exactly what will go on sale (prices, itinerary, photos with their descriptions, policy,
   supplier).
3. Type a **Review note** (for example `Checked prices and itinerary`).
4. Press **Publish v1**, or **Send back** to refuse it.
5. After publishing, the tag shows **On sale · v1** and the tour appears on `/tours` and on the home page (section
   8.10 decides which tours the home page shows first).

If the submitter tries to publish, the page says "You submitted it, so someone else must publish it."

**When a version is sent back:** the tour shows **v1 sent back** and a yellow note with the reviewer's words. The
edit form starts from the version that was sent back, so nothing has to be typed again. Fix what the note asks,
press **Save draft** (this makes the next version, for example v2), then submit it again.

To change a tour that is on sale: open it, edit the form **Start v2 (copy of what is on sale)**, press **Save draft**,
then submit again; the second person publishes v2. Bookings already made keep the price and policy of their version.

### 8.6 What the customer does

1. Opens `https://linkup369.com` (the home page shows the business introduction, tours on sale with photos, how
   booking works and how to reach the tour desk) or `/tours` (filter: All, Domestic, International), and clicks a tour.
2. In **Book this tour**: chooses a departure (seats left are shown; dates inside the booking cut-off show "Closed for
   booking"), the number of adults, children and infants, the rooms, and any extras.
3. Presses **Get price**: an itemised price appears, valid for 30 minutes.
4. Presses **Hold 2 seats**: the seats are reserved for 30 minutes, with a countdown. No payment is taken.
5. Fills **Traveller and contact details** (each traveller's full name; age for children and infants; contact name;
   email or mobile) and presses **Send booking request**. If an email was given, the customer gets "We have received
   your booking …" (section 8.9).
6. The status becomes **Waiting for confirmation from our tour desk**. The page address contains a private link
   (`?t=…`): keeping it lets a guest come back without an account. Guests can also use **Find your booking**
   (`/booking/lookup`) with the reference (for example `C369-100001`) and the checkout email. Signed-in customers see
   it in their own area: **Home** while something is left to do, and **Trips** (`/customer/trips`).

The customer can cancel while seats are held or waiting for confirmation. If the hold runs out, the seats are
released automatically within a minute. If a departure is sold out, the form offers **Join the waitlist**.

### 8.7 Confirm the booking (booking operator)

1. Choose **Bookings** in the staff menu (`/admin/bookings`). Bookings waiting for confirmation come first. The
   filters at the top show each status with a count: **To confirm**, **Held**, **Hold ended**, **Confirmed**,
   **Waitlisted**, **Cancelled**, **Not available**.
2. Each card shows reference, tour, dates, seats, rooms, total, contact and travellers. "On request" means check with
   the supplier first.
3. Type a **Reason** (saved with the booking) and press:
   - **Confirm** once the hotel or operator has confirmed;
   - **Not available** when it cannot be confirmed (seats go back on sale);
   - **Cancel** to cancel a held or pending booking.
4. The customer's booking page now shows **Confirmed** (or the new status) with its history, and the customer gets an
   email: "Your booking … is confirmed", "… could not be confirmed" or "… was cancelled" (section 8.9). The reason you
   type stays internal; it is not put in the email.
5. Open **Emails to the customer (n)** on the card to see each email, when it was written and its status; **Show the
   text** shows exactly what was (or would be) sent.

A confirmed booking is cancelled through **Payments and aftercare** on its card (section 8.15), so the refund is
worked out and approved. Customers who gave a mobile number also get a text message (sandbox first, section 8.15).

The **Waitlist** section lists people waiting for sold-out dates. When seats free up they are offered automatically,
in order, for 24 hours (booking options); the **Offer** column shows who has been offered seats.

### 8.8 Booking options (Owner or Developer)

At the bottom of the booking desk. Only someone with "Change technical settings" can change them: the **Owner** and
the **Developer**. Everyone else sees the values only. Type the new value and a reason, press **Save**.

| Option | Default |
|---|---|
| A quote is valid for (minutes) | 30 |
| Seats are held for (minutes) | 30 |
| Bookings close this many days before departure | 2 |
| Most travellers in one booking | 20 |
| Book without an account | Yes |
| Waitlist when sold out | Yes |
| Infants take a seat | No |
| Email the customer about their booking | Yes |
| Customers can pay online | Yes (only works when the server has payments on, section 8.15) |
| Customers can pay before the desk confirms | No |
| Deposit to secure a booking (% of the price; 0 = pay in full) | 25 |
| Balance due this many days before departure | 30 |
| An online payment page stays open for (minutes) | 30 |
| Vouchers only once fully paid | Yes |
| Cancellation charge never more than what was paid | Yes |
| Offer freed seats to the waitlist automatically | Yes |
| A waitlist offer is kept for (hours) | 24 |
| Text the customer about their booking (SMS) | Yes |
| Flag bookings waiting for confirmation longer than (hours) | 48 |
| Remind about the balance this many days before it is due | 7 |

"Email the customer about their booking" switches booking emails off for the business even when the server can send
them (section 8.9).

### 8.9 Booking emails (sandbox first, then real sending)

The customer is emailed automatically when:

| When | Subject starts with |
|---|---|
| Checkout is finished | We have received your booking C369-… |
| The desk presses **Confirm** | Your booking C369-… is confirmed |
| The desk presses **Not available** | Your booking C369-… could not be confirmed |
| A booking waiting for confirmation is cancelled (by the desk or the customer) | Your booking C369-… was cancelled |
| A signed-in customer's hold runs out before checkout | Your held seats for … were released |

Each email names the tour, dates, travellers and total, links to **Find your booking**, and ends with the business
name and contact details from **Website** (8.10). Replies go to the contact email in Website settings (or
`EMAIL_REPLY_TO`). Each email is written once per booking and event, so a double click never sends two.

**Sandbox (the standard setting after install).** Emails are written and shown on the booking desk as "Not sent
(sandbox: email sending is off on this server)". Nothing leaves the server and nothing is paid for. Use this to read
the wording before turning sending on.

**Turn on real sending** (any SMTP email service: Amazon SES, Brevo, Zoho Mail, Google Workspace, SendGrid,
Postmark, Mailgun or your own mail server; choose one and create SMTP credentials there first, and set up the
SPF/DKIM records it asks for on `linkup369.com` so emails do not land in spam):

1. Settings (no password in this file):
   ```
   sudo nano /etc/c369/c369.env
   ```
   add these lines (with your own sending address):
   ```
   EMAIL_PROVIDER=smtp
   EMAIL_FROM=LinkUp369 <bookings@linkup369.com>
   ```
2. The SMTP password goes in the secrets file:
   ```
   sudo nano /etc/c369/secrets.env
   ```
   add one line, from your provider's SMTP settings (port 465 uses `smtps://`, port 587 uses `smtp://`):
   ```
   SMTP_URL=smtps://SMTP_USERNAME:SMTP_PASSWORD@SMTP_HOST:465
   ```
   If the password contains `@`, `:` or `/`, write it encoded (`@` as `%40`, `:` as `%3A`, `/` as `%2F`).
3. Restart the API so it reads them, then send yourself a test:
   ```
   sudo systemctl restart c369-api
   bash scripts/server-email-test.sh you@example.com
   ```
   What you should see: `Provider: smtp · From: LinkUp369 <bookings@linkup369.com>` and `Sent. Provider message id:
   …`, then the test email in that inbox. `Not sent: …` gives the provider's reason (wrong password, blocked port).
4. Emails written while in sandbox stay "Not sent". To send one now, press **Send again** next to it on the booking
   desk.

To stop sending: set `EMAIL_PROVIDER=sandbox` (or `off`, which writes nothing) and restart the API, or switch the
booking option "Email the customer about their booking" to No.

When sending fails (provider down, wrong password) the email is tried again after 1, 2, 4, 8 and 16 minutes, then
shows **Failed** with the reason on the booking desk. Fix the cause and press **Send again**.

### 8.10 Website texts and featured tours (Owner or Developer)

Choose **Website** in the staff menu (`/admin/website`). Each row shows the current value ("Now: …"), a box to change
it, a **Reason** and **Save**. Changes show on the site at once and are kept in the audit log.

| Setting | Standard value | Where it shows |
|---|---|---|
| Business name | LinkUp369 | Top and foot of every page (digits at the end show in orange), end of emails |
| Tagline | Journeys across India and the world | Small line above the home page headline; footer |
| Introduction | Handpicked journeys to the places you have always meant to see… | Under the home page headline |
| Contact email | empty (not shown) | Home page, footer, emails; replies to booking emails go here |
| Contact phone, WhatsApp number | empty (not shown) | Home page (tap to call or open WhatsApp), footer, emails |
| Office hours | Monday to Saturday, 10 AM to 6 PM IST | Home page, emails |
| Office address | empty (not shown) | Home page, Contact page |
| Featured tours | empty: the tours departing soonest | Home page "Departing soon". Type web addresses, one per line, in the order you want; the page lists the tours on sale to copy from. Tours not listed follow, soonest first |
| How many tours the home page shows | 6 | Home page; 0 hides the section. "See all n tours" links to `/tours` |
| Home page headline | The world, connected. | Large headline on the home page banner |
| Banner photo | empty: the cover photo of the first featured tour that has one | Type a tour's web address to use its cover photo (its first photo) behind the headline. Upload your best wide photo to that tour first |
| Reasons to book | four lines, for example `Checked operators \| Licence, insurance and past trips reviewed…` | Strip under the banner; one per line as `Title \| text`; empty hides it. Write only what is true |
| Holiday styles | Family holidays, Honeymoon, Pilgrimage, Weekend getaways, Adventure and treks, Senior-friendly, Group and corporate | Home page "Travel your way" (with the number of tours in each), filters on the tour list, and the tick boxes in the tour form |
| Name the tour operator | Yes | "Hosted by …" on the tour page (0.16.0: no longer on every card), and a line in the footer |
| How new tours are sold | Agent | The starting choice in the tour form; each tour can differ |
| Who does what: what we do / what the tour operator does | five and four lines | The "Who looks after your trip" band, shown only while "Home page: who does what" is Yes (0.16.0); either list empty hides it |
| Tour list: order shown first (0.13.0) | Recommended (featured tours first, then the soonest departures) | The tour list's "Sort by" starts here; visitors can pick Departing soonest, Price low to high or high to low, Shortest or Longest first |
| Budget choices (0.13.0) | 15,000, 25,000, 50,000 and 1,00,000 rupees | The "Budget per person" filter on the tour list, one amount per line in whole rupees, lowest first; empty hides the filter. A tour matches when its "From" price is at or below the amount |
| Low-seat alert (0.13.0) | 5 | "Only N seats left" on tour cards, the tour page and the booking panel when a departure has this many seats or fewer; 0 never shows it. It always uses the real count |
| Steps after a request (0.13.0) | three lines: we check with the operator, we confirm by email or phone, payment opens after confirmation | "What happens next" on the booking page after a customer sends a request; empty hides it. Write only what the desk really does, for example the reply time you can keep |
| Effects: globe, constellation, reveal, 3-6-9 emblem (0.14.0) | Yes, each | The turning globe in the home banner, the drifting points behind "Our promise", sections rising into view, and the emblem in headings, the footer and "The meaning of 369". Choose No to switch one off. Visitors who ask their device for reduced motion never see motion |
| Effects: how they move (0.14.0) | Calm | Still (drawn, not moving), Calm or Lively |
| The meaning of 369 (0.14.0) | Three, Six, Nine with a line each | The dark section after the reasons to book; three lines as `Title \| text`; empty hides it. Rewrite them in your own words |
| Colour theme (0.15.0) | Noir and gold (dark) | Retired in 0.16.0: use Colour mode. Kept only so older saved values stay readable |
| Colour mode (0.16.0) | Match each visitor's device | The whole site, staff screens included: follow the device (light by day, dark at night if the visitor's phone does so), or always Light, or always Dark |
| Header: let visitors switch modes (0.16.0) | Yes | The sun, moon and screen buttons in the header; each visitor's choice is kept in their own browser |
| Home page: browse by world region (0.16.0) | Yes | "Where in the world?" with tabs for the regions that have journeys on sale. The region comes from the last part of a tour's destination, for example `Bali, Indonesia` is Asia; India tours are India |
| Home page: the meaning of 369, who does what, how booking works (0.16.0) | No, each | Brings back each older home section. The same facts stay on tour pages, the footer and the help pages |
| Home page: closing invitation title (0.16.0) | Where will the world take you next? | The night-sky section at the foot of the home page, above the custom trip text; empty hides the title |
| Effects: gold arcs (0.15.0) | Yes | Fine gold arcs across the corners of the banner and the dark sections, with a slow light along them |
| Private Travel: show the page, menu link and form (0.15.0) | Yes | `/private`, the "Private travel" menu link and the consultation form; No hides all three (the page answers "not found") |
| Private Travel: feature on the home page (0.15.0) | Yes | The Private Travel tile that leads "Travel your way" (0.16.0) |
| Private Travel texts (0.15.0) | the owner's reference wording | Menu link text, small line, title, italic line, overview, philosophy, values row, scope heading and introduction, scope of arrangements, Privacy & Discretion, Private Engagement, two taglines with the lines under them, form introduction, disclaimer. Paragraph lists take one paragraph per line; an empty list hides its section. In the values row, the scope list and the reasons to book you may start a line with an icon name and a bar, for example `plane \| Private air and sea travel arrangements`; the page lists the icon names |
| Private Travel: banner photo (0.15.0) | empty: a drawn backdrop | Upload a photo on any tour, then paste its image address (right-click the photo, Copy image address) or its id. It shows, toned warm and dark, behind the Private Travel banner and the home feature |
| Custom trip invitation | Tell us where, when and who is travelling… | The "Want something made for you?" box with a **Plan a custom trip** button (Contact page) and, when a WhatsApp number is set, **WhatsApp the tour desk**; empty hides it |

From 0.10.0 the same page holds the company details the law asks a direct-selling website to show. Until you change
them they are **marked placeholders** ("[Placeholder] …", or an address ending in `placeholder@example.com`), and the
page shows a red note listing every one still to replace.

| Setting | Standard value | Where it shows |
|---|---|---|
| Registered company name | [Placeholder] Registered company name | Footer of every page, Contact page |
| Registered office address | [Placeholder] Registered office address | Footer, Contact page |
| Branch offices | empty (not shown) | Footer, Contact page; one per line |
| Registration numbers | [Placeholder] CIN and GSTIN | Footer |
| Grievance Officer: name, designation, email, phone | placeholders | Complaints page; end of complaint emails |
| Nodal Officer: name, designation, email, phone | placeholders | Complaints page |
| Acknowledge complaints within (hours) | 48 | Complaints page, complaint emails, the staff queue's due dates (1 to 168). Counted in calendar hours, which is stricter than the 48 working hours in the Rules |
| Resolve complaints within (days) | 30 | Same places (1 to 31) |
| Tours kept off the public site | empty | Tours listed here (web addresses, one per line) disappear from the home page, the tour list and their tour page, and cannot be quoted or booked; staff still see and edit them. Use it for test tours or a tour you want to pause |

A new due time applies to complaints that arrive after the change; complaints already received keep their dates.

From 0.13.0 the contact phone, WhatsApp number and email also appear in a "Talk to a travel specialist" box (0.16.0 wording) on every
tour page (WhatsApp opens with the tour's name and web address typed in) and in a "Need help with this booking?" box on
each booking page (with the booking reference). Customers quote those to the desk.

First thing to do after deploying: fill **Contact email** and **Contact phone**; before the public launch, replace
every placeholder (the red note disappears when none is left) and have counsel approve the legal pages (8.11).

### 8.11 Legal and help pages (Admin writes, a second person publishes)

The footer of every page links to nine pages: About us, How booking works, Help and FAQs, Terms of use, Booking
conditions, Cancellation and refund policy, Privacy notice, Direct selling disclosures and Accessibility (at `/about`,
`/how-it-works`, `/help`, `/terms`, `/booking-conditions`, `/cancellation-refund`, `/privacy`, `/direct-selling`,
`/accessibility`). Until someone publishes a version, each shows the **standard text** of the release: the help pages
describe how booking works today; the legal pages are clearly marked "[Placeholder]" drafts for you and counsel to
replace. The page footnote says "Standard text" or "Version n · effective from …".

1. Choose **Legal and help pages** in the staff menu (`/admin/pages`). Each page shows what the public sees now.
2. Writer (Admin or Developer): open **Write a new version** (or **Edit draft**). Change the title and text and choose
   **Effective from**. Text rules: a blank line between paragraphs; a line starting with `## ` is a heading; lines
   starting with `- ` make a list. Press **Save draft** (you can come back and change it).
3. Press **Submit for review**, with a note if useful. The draft is now locked.
4. Reviewer (Owner, Independent approver or another Developer; never the person who wrote or submitted it): read the
   version, write a note and press **Publish** or **Return**. A returned version stays in the history; write a new one.
5. The public sees the newest published version whose effective date has come (India time). A version with a future
   date waits and switches on by itself on that day. Published versions are never changed or deleted; the **History**
   lists every version with who wrote, published or returned it. Every step is in the audit log.

### 8.12 Complaints (Support)

Anyone can complain at `/grievance` (footer link "Complaints (Grievance Officer)"). The page names the Grievance and
Nodal Officers and the time limits. The person gets a ticket number at once (for example `G-7KQ2M9X`) and an email with
it, and follows the complaint at `/grievance/track` with the ticket and the same email address.

1. Choose **Complaints** in the staff menu (`/admin/grievances`). Open complaints come first, the soonest due first.
   Each shows the ticket, the subject, the dates it must be acknowledged and resolved by, the person's contact details,
   any booking reference and their message. Red labels show **Acknowledgement overdue** or **Resolution overdue**.
2. Write a note to the customer and press **Acknowledge** (needs `cases.update`). The note is emailed to them and
   shows on their tracking page.
3. When it is settled, write what was done and press **Resolve** (needs `cases.close`). A resolved complaint cannot be
   changed again.

Who: the Support role holds all three steps; Compliance and Auditor can read the queue; the Developer can do
everything. Complaint emails go through the same outbox as booking emails (8.9), so in sandbox mode they are written
but not sent. They are sent even when the booking option "Email the customer about their booking" is off.

### 8.13 Enquiries: private consultation requests (Support)

Visitors ask for a private consultation on `/private` (the form at the foot of the page). Name, email, a few lines
and consent to be contacted are required; phone, preferred way to be contacted, the kind of arrangement, places,
timing and number of travellers are optional. They get a reference at once (for example `P-7KQ2M9X`) and no email.

1. Choose **Enquiries** in the staff menu (`/admin/enquiries`). New requests come first. Each shows the reference,
   status, when it came, how the person prefers to be contacted, their details and their own words.
2. Contact the person in the way they asked. Write an internal note (never sent) and press **Mark in conversation**.
   Later notes: **Add note**. When it is settled or declined: **Close**. A closed enquiry can be **Reopened**.

Who: the same people as complaints. Support works them (cases.update); Compliance and Auditor can read them; the
Developer can do everything. Every step is in the audit log. Treat these requests as confidential: do not copy them
outside the desk, and share details with a provider only to fulfil the arrangement.

### 8.14 Before launch, reviews and search engines (0.17.0)

**Launch check.** On the server, `cd ~/c369 && npm run launch:check` lists every Website setting, legal page and public
page that still holds a placeholder, an `example.com` address or staff wording. It ends with "Ready" when nothing is
left. Until then, travellers see a plain fallback instead of a placeholder.

**New Website settings** (Website texts, Owner or Developer):

| Setting | What it does | Default |
|---|---|---|
| `reply_promise` | The reply time shown after a request and in booking emails | "We reply during office hours, usually the same working day." |
| `memberships` | Trade memberships, one per line (for example `IATA accredited agent`); footer and About | empty (hidden) |
| `team` | One line per person: `Name | Role | photo id`; About page | empty (hidden) |
| `region_photos`, `region_intros`, `style_intros` | Photo id and intro per region (`Europe | photo id`) or travel style | drawn scene, short standard intro |
| `tcs_note` | Tax collected at source note on journeys abroad | standard text |
| `international_details` | Ask nationality, date of birth and passport validity on journeys abroad | on |
| `share_tools` | Save, WhatsApp, copy link and print on tour pages | on |
| `reviews_enabled` | Travellers whose journey ended can leave a review; published ones show | off |
| `search_indexing` | Opens the site to search engines (robots.txt and page tags) | off: switch on at launch |

**Tour facts.** In Tours, each draft has an "At a glance" box: start and end, group size, guide, meals, fitness, best
season, where you stay (`nights | place | hotel` per line), documents and questions (`question | answer` per line).
They are published with the version, like the rest of the tour.

**Reviews** (`/admin/reviews`, catalog.publish). Waiting reviews come first. Publish or hide each with a short note.
You cannot decide on a review of your own booking.

### 8.15 Payments, cancellations, refunds, documents and suppliers (0.23.0)

**No real money moves.** The server has two payment modes, set in `/etc/c369/c369.env`:

| `PAYMENT_PROVIDER` | What customers see |
|---|---|
| `off` (standard on the server) | "Online payment is not open yet. Our team will send you bank transfer details." Staff record what was paid. |
| `sandbox` | Pay buttons open a **test payment page** marked SANDBOX (Pay successfully, Make it fail, Leave without paying). Receipts and invoices are marked TEST. |

To try the sandbox on the server: add `PAYMENT_PROVIDER=sandbox` to `/etc/c369/c369.env`, then
`sudo systemctl restart c369-api`. Remove the line (or set `off`) and restart to close it again. A real payment
company (Razorpay, Cashfree, PayU, Stripe) needs the Owner's approval, a new adapter and live keys; it is not built.

**What the customer does** (on their booking page, under **Payment and documents**): pays the deposit (25%) or in
full, later the balance; sees receipts, invoice, travel voucher and credit notes and prints them; asks to cancel the
whole booking or some travellers, sees the estimated refund first, and can withdraw the request.

**What the desk does** (Bookings, open **Payments and aftercare** on a booking card):

| Part | Who | What |
|---|---|---|
| Payments | Finance (record), a second person (verify) | Record a bank transfer, UPI, cash or cheque with its reference; another person verifies it against the bank statement. Online payments arrive by themselves. |
| Refunds | Finance asks, an approver decides | Ask for a refund (goodwill, overpayment). Approve or decline needs "Approve refunds" and a person other than the one who asked; above ₹50,000 only the **Owner** (Access settings, "Above this amount the Owner must approve"). An approved refund paid outside the payment company is marked **Paid** with the bank reference. |
| Cancellation | Desk asks, an approver decides | Cancel all or some travellers with a cause (customer, operator, supplier, force majeure). The refund follows the booking's own cancellation tiers; operator or supplier cause refunds 100%. Another person with "Approve cancellations" decides, and may change the refund with a reason. |
| Changes | Desk | Replace a traveller, add or remove add-ons, change the itinerary. Each change re-prices the booking, is kept in **Changes after booking**, and the customer is told. |
| Suppliers | Supplier desk | Link the hotel, transport or local operator with their confirmation number and cost; record money to recover from a supplier. |
| Delivery | Desk | After the trip, mark it completed, partly delivered or no-show. Issue (or re-issue) the travel voucher. |
| Documents | Desk | View and print the receipt, invoice, voucher and credit notes. Numbers run per financial year (RCT/2026-27/000001). |

**Payments** (staff menu) lists what needs a person: payments to review (late, overpaid, disputed), refunds and
cancellations waiting for a decision, bookings waiting for confirmation too long. **Reconcile** compares the
payment company's settlement report (fee and GST) with our records and lists differences.

**Suppliers** (staff menu) keeps hotels, transport, local operators and guides with contacts and GSTIN, departure
manifests (who travels, with which supplier) and supplier recoveries.

**Phone bookings**: Bookings, **Book for a caller**: choose the tour, departure and travellers; the customer gets the
same emails and booking link as if they had booked online.

**Texts (SMS)**: written for every booking message to customers with a mobile number and shown on the desk as
"Not sent (sandbox)". Real sending needs an Indian DLT-registered SMS gateway (proposal; Owner approval).

---

## 9. Members and Customers

**Members.** Create them on **Accounts** in the staff menu (tick **Member**) or with
`bash scripts/server-admin.sh create 9876543210 "Member Name" member`. Each Member gets a Member ID (M000001, M000002, …) shown in
the account list and on their account page. They sign in at `/member/sign-in` with the Member ID, mobile or email.
They land on **Home** (`/member`): what needs their attention, their next trip and their credited sales. The menu has **Trips**,
**Payments** (with receipts, invoices and vouchers) and **Business**: Sales, Share (link and Member ID), Statements,
Membership (agreement, leaving) and Questions. Sale values are not earnings. What a Member earned stands under Statements once a plan is in use (9.1); payouts are not open yet.

**Customers.** Nobody needs an account to book. A customer may create one at `/register` (name, mobile and/or email,
password). Their area `/customer` has **Home**, **Trips**, **Payments** and **Profile**, and nothing about the Member Program. Self-registration always creates a
Customer only; it never makes anyone a Member.

### 9.1 Commission plans (0.28.0)

No rate is set when you install this version. Until all four steps below are done for a tour, its sales earn nobody anything.
You need two people: one with the role **Plan author** (`plan_author`) and another with **Independent approver**
(`independent_approver`), both with two-step sign-in on (section 6). One person can never do both parts.

| Step | Who | Where | What you should see |
|---|---|---|---|
| 1. Write the plan, run the preview, save, submit | Plan author | Commissions, **Plans**, New plan | "Waiting for approval". The figures in a new plan are examples: replace them |
| 2. Approve it. If it pays anyone beyond the seller, record counsel's written review of it | Independent approver | **Plans** | "Approved", with counsel's review below it |
| 3. Enter what the tour costs the company; the other person approves | Plan author, then approver | **Costs** | "In use" |
| 4. Ask for the plan's use on a departure, a tour, all domestic or international tours, or everything; the other person approves | Plan author, then approver | **Where plans apply** | The tour shows the plan and "Approved" costs in the first table |

- Only bookings made after step 4 follow the plan. A booking keeps its plan and costs even when you change them later.
- An award appears under **Earnings** when the trip is paid in full, travelled and past the waiting period. **How** shows each step.
- To change a plan, make a new version and repeat the steps. To stop paying somewhere, assign **No commission** there.
- "Sales waiting for a person" lists eligible sales that cannot be worked out, usually because costs are missing. Approve the costs
  and the award follows by itself.
- A correction is asked by Finance and decided by the approver. A finished month is closed by the same two people and never reopens.
- Nothing on this page pays money. Entries marked "Test payment" came from the sandbox and will never be paid.
- To hide estimates from Members, switch off the estimates option under Members, Programme options.

### 9.2 Finance: ledger and payouts (0.29.0)

**No real money can be sent.** There is no live payout company; connecting one needs the Owner's approval. On the live server
payouts are off. Where payments run in the sandbox, test earnings can go through every step so the team can practise.

| Step | Who | Where (`/admin/finance`) | What you should see |
|---|---|---|---|
| 1. Open bank details for Members and Freelancers | Owner | **Settings** | Each person sees a form on their Payouts page and confirms with their password |
| 2. Check the details against a cheque or bank letter | Compliance, never the person themselves | **Bank details** | "Verified"; usable after the waiting days |
| 3. Close the month's commissions | Finance, then approver | Commissions, **Earnings** | The month is closed |
| 4. Prepare a batch | Finance preparer | **Payouts** | Who is paid, and for everyone else the reason why not |
| 5. Approve it | Independent approver; above the set amount the Owner | **Payouts** | "Approved" |
| 6. Release it | Payout releaser, a third person with the access activated | **Payouts** | Each payout moves from sent to processed |
| 7. Import the bank statement | Finance preparer | **Payouts** | "Settled". Anything that does not fit stays listed until someone explains it |
| 8. Look at the checks, then close the month in the books | Finance, then approver | **Checks**, then **Months** | No difference |

- A refund after someone was paid is taken from their next commissions. Nobody is asked to send money back by the system.
- A payout without an answer is asked about again; it is never sent a second time with a new number.
- Tax to withhold has no default. Your CA decides the percentage and the time; 0% is also a decision you must enter.
- Members see what they are owed, what waits and why, and each payout under **Payouts** in their own area.
- What to do when a payout, a check or a backup fails: `docs/INCIDENTS.md`.

---

## 10. What is not built yet

These panels are shown greyed with "Phase n" so nothing agreed is lost; they have no working screen today.

| Area | What is missing | Planned phase |
|---|---|---|
| Real payment company (live payments) | Sandbox and offline payments work (8.15); a live provider needs the Owner's approval and keys | proposal |
| Real SMS sending and WhatsApp | Texts are written and shown in sandbox (8.15); sending needs a DLT-registered gateway | proposal (same outbox) |
| GST breakdown on invoices | Invoices show the total; tax lines after a CA reviews them | proposal |
| Photos on other storage | Photos are on the server's disk (backed up with each deploy); S3-compatible storage (Amazon S3, Cloudflare R2, Backblaze B2) and automatic resizing are proposals | proposal |
| Forgot-password by email or SMS | An administrator resets the password | not scheduled; proposal |
| Sending real payouts | The whole flow works with test money (9.2); a live payout company needs the Owner's approval and keys | proposal |
| Binary, Matrix, rank and the other commission families | Not built | 8 |
| Support cases and compliance cases (other than public complaints, 8.12) | Not built | 3 to 6 |
| Member Program pages, Verify a Member, delisted list, Freelance work page | Not built (website plan W3; "Partner with us" in menu and footer, owner 14 Dec) | 4 to 5 |
| Staging site | Not built | 1 follow-up |

---

## 11. Troubleshooting

### Server

| What you see | What it means | What to do |
|---|---|---|
| `ERROR This checkout has local changes` | Files in `~/c369` were edited | `cd ~/c369 && git status`, then `git checkout -- .` to discard (changes belong in a pull request), deploy again |
| `git pull` says `Not possible to fast-forward` | The folder has commits that are not on GitHub | `git fetch origin && git reset --hard origin/main` (discards local commits), deploy again |
| `Port … is already used by another program` (install) | Another app uses 3100 or 4100 | `C369_API_PORT=4110 C369_WEB_PORT=3110 bash scripts/server-install.sh` |
| `ERROR Build failed. Nothing changed on the live site.` | Usually a failed download | Run the deploy again; if it repeats, send the error lines to the developer |
| `ERROR Database backup failed; nothing changed.` | PostgreSQL is down or the disk is full | `sudo systemctl status postgresql`, `df -h` |
| `ERROR Migration failed (it was rolled back)` | A database change could not apply | The old version keeps running. Send the error to the developer |
| `ERROR Deploy of v… failed and was rolled back` | The new version did not start | The old version is live again. Send the log lines printed above it to the developer |
| `did not answer correctly yet (DNS, certificate or proxy)` | App is fine, public address is not | Check DNS, Cloudflare SSL mode "Full (strict)", `sudo journalctl -u caddy -n 50` |
| Caddy rejected the config | The previous Caddyfile was restored | The message names the problem (often the same domain in another file) |
| `Nothing is deployed yet` (server-admin.sh) | No release exists | Run `bash scripts/server-deploy.sh` first |
| `Cannot sign in to PostgreSQL as c369` | Database login rules | `pg_hba.conf` must allow `scram-sha-256` for 127.0.0.1 |
| `Two-step sign-in is not set up on this server yet (DATA_KEY missing)` | Secret missing | Run `bash scripts/server-deploy.sh` (it creates `DATA_KEY`) |
| Email test says `Not sent: Invalid login` / `535` | Wrong SMTP user name or password | Copy them again from the provider into `SMTP_URL` (encode `@` as `%40`), `sudo systemctl restart c369-api`, test again |
| Email test says `Not sent: connect ETIMEDOUT` or `ECONNREFUSED` | The port is blocked or the host is wrong | Try port 587 with `smtp://` instead of 465 with `smtps://`; check the host name |
| API does not start after an email change; `journalctl -u c369-api` says `EMAIL_PROVIDER=smtp needs SMTP_URL` | `SMTP_URL` missing from `/etc/c369/secrets.env` or not starting with `smtp://` / `smtps://` | Add or fix it, restart; or set `EMAIL_PROVIDER=sandbox` |
| `WARN Photos backup failed` during deploy | Disk full or folder permissions | `df -h`; the deploy continues and the photos themselves are untouched |
| `c369-web.service: Failed with result 'exit-code'` in the journal at deploy times (0.8.0 and earlier) | The website was stopped for the switch to a new release and exited with code 143. Harmless: it was a clean stop | Nothing. From 0.8.1 the service treats that stop as normal and the line no longer appears. If it shows when no deploy, rollback or restart happened, send the lines around it to the developer |

### Website

| What you see | Why | What to do |
|---|---|---|
| "This account has no Admin access" (or Member, Developer) | Wrong sign-in page for the account | Use the page in the table of step 4.3 |
| "The sign-in details are wrong, or the account is locked…" | Wrong password, disabled account, or 5 wrong tries | Wait 15 minutes, or ask for **Reset password** |
| Lost phone for two-step sign-in | | Use a recovery code, or ask for **Turn off two-step** (or `reset-2fa`) |
| Yellow box "Turn on two-step sign-in to use: …" | Your approvals need two-step sign-in | Section 6 |
| No **Tours** in the staff menu | Your roles do not include tours | Ask for `booking_operator` (prepare) or `independent_approver` / Owner (publish) |
| "A departure with these dates already exists" | The same dates are already on this tour | Use the existing one, or tick **Add even if these dates exist** |
| "Someone else must review and publish a version you submitted." | Two-person rule | A different person publishes |
| "A version is waiting for review…" when saving | Submitted versions are locked | The reviewer publishes or sends it back first |
| Approve buttons missing on a set or request | You made it, it is for you, or you lack the permission | A different approver |
| "…a Developer or the Owner must approve it" | The set gives power over accounts or access | Developer or Owner approves |
| Tour not on `/tours` | Not published, or every departure closed or inside the cut-off | Check the tag and departures in the Tour catalogue |
| Customer: "This quote has expired" / "The hold has ended" | 30-minute limits | Get a new price and hold again |
| Customer lost their booking link | | **Find your booking** with reference and checkout email |
| Booking desk shows "Not sent (sandbox…)" | Real sending is not turned on | Section 8.9; then **Send again** |
| Booking desk shows **Failed** under an email | The provider refused it (reason in brackets) | Fix the cause (8.9), press **Send again** |
| No email for a booking | The customer gave only a mobile number, the option "Email the customer…" is No, or `EMAIL_PROVIDER=off` | Contact them yourself; check the option and the server setting |
| Photo upload refused | Not JPEG/PNG/WebP, or over 5 MB | Save as JPEG, or smaller |
| Photo missing on the public site | The version showing it is not published yet | Submit; a second person publishes |
| No **Website** in the staff menu | Needs "Change technical settings" | Owner or Developer |

Logs: `sudo journalctl -u c369-api -n 100` (API), `sudo journalctl -u c369-web -n 100` (website),
`sudo journalctl -u caddy -n 50` (HTTPS). Every change made by people is in **Audit log** in the staff menu.

---

## 12. Quick reference

Server commands (run in `~/c369` as `coreeye`):

| Command | Purpose |
|---|---|
| `bash scripts/server-install.sh` | One-time setup (safe to repeat) |
| `git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh` | Deploy the newest version |
| `bash scripts/server-deploy.sh --force` | Redeploy the same version (after a settings change) |
| `bash scripts/server-status.sh` | Health check, read-only |
| `bash scripts/server-rollback.sh [--list | <id>]` | Go back to an earlier release |
| `bash scripts/server-domain.sh <domain>` | Move the site to another web address (3.5) |
| `bash scripts/server-admin.sh list` | All accounts |
| `bash scripts/server-admin.sh create <login> "<name>" <role…> [--set-password [--no-forced-change]]` | New account |
| `bash scripts/server-admin.sh grant|revoke <login> <role>` | Give or remove a role |
| `bash scripts/server-admin.sh reset-password <login> [--set-password]` | Temporary password |
| `bash scripts/server-admin.sh reset-2fa <login>` | Turn off two-step sign-in |
| `bash scripts/server-admin.sh disable|enable <login>` | Block or restore sign-in |
| `bash scripts/server-email-test.sh you@example.com` | Send one test email with the server's email settings (8.9) |

Pages:

| Page | Who |
|---|---|
| `/` home, `/tours`, `/tours/<code>`, `/booking/lookup`, `/booking/<reference>`, `/contact`, `/grievance`, `/grievance/track`, `/about`, `/how-it-works`, `/help`, `/terms`, `/booking-conditions`, `/cancellation-refund`, `/privacy`, `/direct-selling`, `/accessibility` | Everyone |
| `/sign-in`, `/register`, `/customer`, `/customer/trips`, `/customer/payments` | Customers and Members |
| `/member/sign-in`, `/member`, `/member/sales`, `/member/share`, `/member/statements`, `/member/membership`, `/member/questions` | Members |
| `/admin/sign-in`, `/admin`, `/admin/tours`, `/admin/bookings`, `/admin/commissions`, `/admin/accounts`, `/admin/access`, `/admin/website`, `/admin/pages`, `/admin/grievances`, `/admin/audit` | Owner, Developer and office staff |
| `/developer/sign-in`, `/developer` | Developer |
| `/dashboard`, `/account`, `/account/password` | Anyone signed in |

Role codes: `customer member freelancer booking_operator supplier_operator support compliance plan_author
finance_preparer independent_approver auditor admin developer owner payout_releaser`.
