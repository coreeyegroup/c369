# Server runbook (Ubuntu)

Step-by-step guide with expected output and the staff and tour workflows: `docs/OPERATOR-GUIDE.md`.

Server: `coreeye@core-node`, checkout `~/c369`, site `https://linkup369.com`. Run every command as `coreeye`
(not root); the scripts ask for sudo when they need it. Every script is safe to run again.

## What is where

| Path | What |
|---|---|
| `~/c369` | Git checkout. Only `main` is deployed; never edit files here (changes go through pull requests). |
| `/opt/c369/current` | Link to the live release folder in `/opt/c369/releases/` |
| `/opt/c369/toolchain/node` | Node.js pinned by `.node-version` (separate from any other Node on the server) |
| `/etc/c369/c369.env` | Settings: domain, ports, environment (readable) |
| `/etc/c369/secrets.env` | `DATABASE_URL` with the generated password (`root:c369`, mode 640) |
| `/var/backups/c369/` | Database backup (`.dump`) and photos backup (`-media.tar.gz`, 0.9.0) taken before every deploy (newest 14 of each kept) |
| `/var/backups/c369/nightly/` | Encrypted nightly backup of database, photos and settings (0.29.0), copied outside the server once set up |
| `/var/lib/c369/media/` | Uploaded tour photos (0.9.0); created by systemd (`StateDirectory`) for `c369-api` |
| `/etc/caddy/Caddyfile` | Shared with other sites; c369's block sits between `# >>> c369 managed site` marker lines |
| services | `c369-api` (127.0.0.1:4100), `c369-web` (127.0.0.1:3100), `caddy`, `postgresql` |

## First time (once)

DNS: `linkup369.com` must point to this server (an A record; if it goes through Cloudflare, SSL mode "Full (strict)").

```
cd ~/c369 && git fetch origin && git switch main && git pull --ff-only origin main
bash scripts/server-install.sh
bash scripts/server-deploy.sh
```

Options for the first install (put them before `bash`): `C369_DOMAIN=…`, `C369_API_PORT=…`, `C369_WEB_PORT=…`,
`C369_ENABLE_FIREWALL=1` (turns ufw on with SSH, 80 and 443 open; leave it off if other services need ports).

## Every update

```
cd ~/c369 && git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh
```

The deploy builds a new release folder while the site keeps running, backs up the database, applies migrations,
switches, restarts and checks health. If the check fails it switches back by itself and says so. When `.node-version`,
`deploy/systemd/*` or `deploy/Caddyfile` change in the repository, the deploy applies them too. When the release
notes say a new install step was added, run `bash scripts/server-install.sh` before the deploy.

## Move to another web address

The site started on `c369.coreeye.in` and moves to `linkup369.com` (DEC-35) when the owner runs this once. Until then
the live address stays `c369.coreeye.in`, whatever this page shows.

1. At the company where the domain is registered, create an A record for `linkup369.com` with this server's IP address
   (the one `c369.coreeye.in` has), and one for `www.linkup369.com`. Remove any "parking" record.
2. Deploy 0.25.0 or later, then:
   ```
   cd ~/c369 && bash scripts/server-domain.sh linkup369.com
   ```

It checks DNS first and changes nothing if the domain does not point here. Then it changes `C369_DOMAIN`, `PUBLIC_URL`
and `C369_REDIRECT_DOMAINS` in `/etc/c369/c369.env` (previous file kept), redeploys, and gets the HTTPS certificate.
The old address and `www` send visitors to the same page on the new one, so keep the `c369.coreeye.in` DNS record.
If the deploy fails, the old address is put back. People sign in again once. To move back, run it with the old address.
Through Cloudflare, add `--skip-dns-check`. The sending email address does not change; see the operator guide 8.9.
A code rollback below 0.25.0 does not know the redirects: its next deploy would drop them, so roll forward again.

## Accounts

`<login>` is an email, mobile number, user ID (like `admin.c369`) or Member ID.

```
bash scripts/server-admin.sh create admin.c369 "Developer" developer --set-password   # asks for the password (not shown)
bash scripts/server-admin.sh create you@example.com "Your Name" admin                 # generated password shown once
bash scripts/server-admin.sh list
bash scripts/server-admin.sh grant <login> booking_operator
bash scripts/server-admin.sh grant <login> owner                                      # the business owner (DEC-16)
bash scripts/server-admin.sh revoke <login> booking_operator
bash scripts/server-admin.sh reset-password <login> [--set-password]                  # temporary password; sessions end
bash scripts/server-admin.sh reset-2fa <login>                                        # lost phone: two-step sign-in off
bash scripts/server-admin.sh disable <login>
```

Passwords set here are temporary: they must be changed at the first sign-in (add `--no-forced-change` after
`--set-password` to skip that). Minimum length 6.

Roles: customer, member, freelancer, booking_operator, supplier_operator, support, compliance, plan_author,
finance_preparer, independent_approver, auditor, admin, developer, owner, payout_releaser. Only a Developer (or this command line) can give
or remove admin, developer and owner from the website.

Tours and bookings (0.7.0, DEC-17): a person with `booking_operator` drafts tours and departures and works the
booking desk (`/admin/tours`, `/admin/bookings`); someone else with `catalog.publish` (`independent_approver` or
`owner`) publishes each version. One person cannot publish a version they submitted, so the pilot needs two staff
accounts. Booking options (hold time, cut-off, guest checkout, waitlist…) are on the booking desk page.

Sign-in pages: Member `/member/sign-in`, office staff `/admin/sign-in`, Developer `/developer/sign-in`, optional
customer account `/sign-in`. The website itself needs no sign-in. Every change is recorded in `audit_event`.

`/etc/c369/secrets.env` holds the database password and `DATA_KEY` (encrypts two-step sign-in secrets). Back it up;
if `DATA_KEY` is lost, run `reset-2fa` for accounts that used two-step sign-in.

## Check

```
bash scripts/server-status.sh
```

Logs: `sudo journalctl -u c369-api -u c369-web -f` · Caddy: `sudo journalctl -u caddy -n 50`

## Roll back

```
bash scripts/server-rollback.sh            # the release before the live one
bash scripts/server-rollback.sh --list     # all kept releases
bash scripts/server-rollback.sh <id>       # a specific one
```

Rollback changes code only. Migrations are additive (AGENTS.md §5), so older code runs on the newer schema.

From 0.3.0 the screens skip role codes they do not know, so a later release's new roles never lock anyone out after
a rollback. **Rolling back to 0.2.0** (the one release before that rule) needs one step first, while 0.3.0 is still live:
remove the Developer role from every account (`bash scripts/server-admin.sh list`, then
`bash scripts/server-admin.sh revoke <email> developer`; keep at least one Admin), then roll back. Under 0.2.0 the role
list on the account page is empty because of the new Developer row; that is cosmetic and goes away on the next deploy.

**Rolling back below 0.4.0** (to 0.3.0): 0.3.0 expects every account to have an email. While 0.4.0 is still live, check
`bash scripts/server-admin.sh list` for accounts shown by user ID or mobile only (such as `admin.c369`); give each an
email or disable them first, and keep an email-based Developer or Admin to sign in with. Otherwise 0.3.0's account list
fails to load. From 0.4.0 on, screens accept accounts without an email.

**Rolling back below 0.5.0** (to 0.4.0) needs no step first: 0.4.0 ignores the permission-set tables and checks roles
again, so people with only a custom permission set lose that access until 0.5.0 is back; roles keep working.

**Rolling back below 0.6.0** (to 0.5.0) needs no step first and fails closed: access given as "only when activated"
or covering less than all records is stored as `conditional`, which 0.5.0 does not read, so it gives nothing until
0.6.0 is back (it never turns into always-on, all-records access). 0.5.0 does not apply the two-step rule, so approvals
work again without two-step sign-in. Owner and Payout releaser role holders keep their built-in sets.

**Rolling back below 0.7.0** (to 0.6.0) needs no step first: 0.6.0 does not read the tour and booking tables, so the
website stops showing tours and bookings until 0.7.0 is back; nothing is lost. Holds that expire meanwhile are
released by 0.7.0's sweep within a minute of its return.

**Rolling back below 0.29.0** (to 0.28.0) needs no step first: 0.28.0 ignores the ledger and payout tables. Payouts already sent
stay recorded; nothing is sent or posted until 0.29.0 is back, which then catches up. Do not pay by hand meanwhile. The nightly
backup stops too, because it runs from the live release.

## Restore the database (only when data itself must go back)

```
sudo systemctl stop c369-api c369-web
sudo ls -1t /var/backups/c369/ | head                  # choose a file
sudo -u c369 bash -c 'set -a; . /etc/c369/secrets.env; pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "$1"' _ /var/backups/c369/<file>.dump
sudo systemctl start c369-api c369-web && bash scripts/server-status.sh
```

Restoring replaces the data written since that backup. Restore the photos from the same time too:
`sudo systemctl stop c369-api && sudo mv /var/lib/c369/media /var/lib/c369/media.old && sudo tar -xzf /var/backups/c369/<file>-media.tar.gz -C /var/lib/c369 && sudo systemctl start c369-api`.
Copies outside the server: next section.

## Backups outside the server

Every night at 3:00 (India) `c369-backup.timer` makes one encrypted file with the database, the photos, `c369.env` and
`secrets.env` in `/var/backups/c369/nightly/` (newest 2 kept). Until you choose a second place it stays on this server, which
does not help if the whole server is lost. Choose one, once:

```
bash scripts/server-backup.sh setup          # another server (SSH), cloud storage (rclone) or a second disk; makes the first copy
bash scripts/server-backup.sh show-key       # the key that opens the files: keep it away from this server
bash scripts/server-backup.sh test-restore   # fetches the newest copy, restores it into a spare database, checks it, removes it
```

Later: `bash scripts/server-backup.sh run` makes one now, `status` lists the last ones. Each run is recorded and shown on the
Finance and Developer pages, with a warning when a copy is late or a rehearsal is missing or older than three months.

- Without the key nobody can open the copies, and without `DATA_KEY` (inside them) bank details and PANs cannot be read.
- Nothing is ever deleted at the destination. Set a rule there (for example keep 30 days) as your CA and counsel advise. At a cloud
  provider, give the key for this server permission to add files only, if it offers that, so a break-in here cannot erase the copies.
- Cloud storage may cost money; choosing it is your decision.

**The server is lost.** On a new Ubuntu server: clone the repository, run `bash scripts/server-install.sh`, copy the newest file
there, then (it asks for the key):

```
mkdir restore && gpg --decrypt <file>-c369.tar.gpg | tar -x -C restore
sudo sed -i -e '/^DATA_KEY=/d' -e '/^BACKUP_PASSPHRASE=/d' /etc/c369/secrets.env
grep -E '^(DATA_KEY|BACKUP_PASSPHRASE)=' restore/c369/secrets.env | sudo tee -a /etc/c369/secrets.env >/dev/null
sudo -u c369 bash -c 'set -a; . /etc/c369/secrets.env; pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"' < restore/c369/database.dump
bash scripts/server-deploy.sh
sudo cp -r restore/media/. /var/lib/c369/media/ && sudo chown -R c369:c369 /var/lib/c369/media
rm -rf restore
```

An error about `transaction_timeout` from `pg_restore` is harmless (its version is newer than the database).
The two `DATA_KEY` lines keep the old key, without which stored bank details and sign-in secrets cannot be read. Then run
`bash scripts/server-backup.sh setup` again on the new server.

## Change a setting

Edit `/etc/c369/c369.env` (e.g. ports), then `bash scripts/server-deploy.sh --force` so the services and the Caddy
site pick it up. To rotate the database password: delete the `DATABASE_URL` line from `/etc/c369/secrets.env`, run
`bash scripts/server-install.sh`, then `sudo systemctl restart c369-api`.

Customer email (0.9.0, DEC-19): `EMAIL_PROVIDER=sandbox` (default, nothing sent), `smtp` or `off`, plus `EMAIL_FROM`
in `/etc/c369/c369.env`; `SMTP_URL=smtps://user:password@host:465` in `/etc/c369/secrets.env`. Then
`sudo systemctl restart c369-api` and `bash scripts/server-email-test.sh you@example.com`. Step by step:
`docs/OPERATOR-GUIDE.md` section 8.9.

## Troubleshooting

| Symptom | Check |
|---|---|
| Deploy says "local changes" | `git status` in `~/c369`; `git stash` or `git checkout -- .` (code changes belong in a pull request) |
| Deploy says "Port … is already used" (first install) | Choose other ports: `C369_API_PORT=4110 C369_WEB_PORT=3110 bash scripts/server-install.sh` |
| Build failed | Nothing changed on the live site. Read the npm error; usually a failed download, retry |
| Health check failed, rolled back | Logs printed above the error; `sudo journalctl -u c369-api -n 100` |
| Services healthy but https fails | DNS for the domain, Cloudflare SSL mode, `sudo journalctl -u caddy -n 50` (certificate) |
| Caddy rejected the config | The previous Caddyfile was restored; the message names the problem (often the same domain defined in another file) |
