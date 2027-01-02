#!/usr/bin/env bash
# Deploy the commit checked out in this folder (normally the latest main). Safe to run again.
#
#   cd ~/c369 && git switch main && git pull --ff-only origin main && bash scripts/server-deploy.sh
#
# Steps: build a fresh release folder (the live site keeps running) → back up the database → apply migrations →
# switch /opt/c369/current to the new release → restart → health check. If the health check fails, the previous
# release is switched back automatically. Migrations are forward-only and are not undone by a rollback (AGENTS.md).
# Options: --force  rebuild and redeploy even if this commit is already live.
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"

FORCE=0
[[ ${1:-} == --force ]] && FORCE=1
require_normal_user
load_settings
cd "$REPO_DIR"

[[ -z $(git status --porcelain --untracked-files=no) ]] \
  || die "This checkout has local changes. Code changes go through a pull request; see: git status"
COMMIT=$(git rev-parse HEAD)
VERSION=$(tr -d '[:space:]' < VERSION)
BRANCH=$(git rev-parse --abbrev-ref HEAD)
[[ $BRANCH == main ]] || warn "Deploying branch '$BRANCH', not main."
PREV=$(current_release)

if [[ $FORCE == 0 && -n $PREV && $(release_commit "$PREV") == "$COMMIT" ]]; then
  say "v$VERSION (${COMMIT:0:7}) is already live: $PREV"
  apply_units && apply_caddy
  smoke_local --commit "$COMMIT" --wait 30 && exit 0
  warn "Health check failed for the live release; redeploying."
fi

# 1. Toolchain, services and Caddy site as this commit defines them (each only changes when the repo changed it).
ensure_node
ensure_data_key
ensure_backup_key
apply_units
export PATH="$NODE_BIN:$PATH"

# 2. Build a new release folder from the committed files only.
ID="$(date -u +%Y%m%d-%H%M%S)-v$VERSION-${COMMIT:0:7}"
REL="$C369_HOME/releases/$ID"
say "Building v$VERSION (${COMMIT:0:7}) in $REL"
mkdir -p "$REL"
git archive "$COMMIT" | tar -x -C "$REL"
printf 'commit=%s\nversion=%s\nbranch=%s\nbuilt_at=%s\nbuilt_by=%s\n' "$COMMIT" "$VERSION" "$BRANCH" "$(date -u +%FT%TZ)" "$(id -un)" > "$REL/RELEASE"
if ! (cd "$REL" && npm ci --no-audit --no-fund --loglevel=error && GIT_COMMIT=$COMMIT npm run build --silent); then
  rm -rf "$REL"
  die "Build failed. Nothing changed on the live site."
fi
mkdir -p "$REL/apps/web/.next/cache"
sudo chown -R "$APP_USER:$APP_USER" "$REL/apps/web/.next/cache"
ok "Built $ID"

# 3. Database backup, then migrations (each migration runs in its own transaction).
BACKUP="$C369_BACKUPS/$(date -u +%Y%m%d-%H%M%S)-before-v$VERSION.dump"
as_app bash -c 'pg_dump --format=custom --file="$1" "$DATABASE_URL"' pg_dump "$BACKUP" \
  || { sudo rm -rf -- "$REL"; die "Database backup failed; nothing changed. Check: sudo systemctl status postgresql"; }
ok "Database backup $BACKUP"
# Uploaded photos (0.9.0) are files, not database rows: copy them next to the database backup.
MEDIA_DIR=${MEDIA_DIR:-/var/lib/c369/media}
if sudo test -d "$MEDIA_DIR"; then
  if sudo tar -czf "${BACKUP%.dump}-media.tar.gz" -C "$(dirname "$MEDIA_DIR")" "$(basename "$MEDIA_DIR")"; then
    ok "Photos backup ${BACKUP%.dump}-media.tar.gz"
  else
    warn "Photos backup failed; continuing (the photos themselves are untouched)."
  fi
fi
if ! as_app "$NODE_BIN/node" "$REL/apps/api/dist/db/migrate.js"; then
  sudo rm -rf -- "$REL"
  die "Migration failed (it was rolled back). The live site still runs ${PREV:-nothing}. Backup: $BACKUP"
fi

# 4. Switch, restart, check. Roll back automatically if the new release does not answer correctly.
say "Switching to $ID"
switch_to "$REL"
if smoke_local --commit "$COMMIT" --wait 60; then
  date -u +%FT%TZ > "$REL/ACTIVATED" # only releases that passed this check are rollback targets
  ok "v$VERSION (${COMMIT:0:7}) is live"
else
  sudo journalctl -u c369-api -u c369-web -n 30 --no-pager >&2 || true
  if [[ -n $PREV && -d $PREV ]]; then
    warn "Health check failed. Switching back to $(basename "$PREV")"
    switch_to "$PREV"
    sudo rm -rf -- "$REL" # a failed release is never a rollback target
    smoke_local --wait 60 || true
    die "Deploy of v$VERSION failed and was rolled back. Logs above; database backup: $BACKUP"
  fi
  die "Deploy of v$VERSION failed and there is no previous release to return to. Logs above."
fi

# 5. Caddy site (validated, restored if rejected), then the public address.
apply_caddy
if "$NODE_BIN/node" "$REPO_DIR/scripts/smoke.mjs" "https://$C369_DOMAIN" --commit "$COMMIT" --wait 20; then
  ok "https://$C369_DOMAIN serves v$VERSION"
else
  warn "The services are healthy on this server, but https://$C369_DOMAIN did not answer correctly yet (DNS, certificate or proxy). Check: bash scripts/server-status.sh"
fi

# The nightly backup runs from the live release, so its timer starts only now.
sudo systemctl enable --now c369-backup.timer >/dev/null 2>&1 || warn "The nightly backup timer could not be started: systemctl status c369-backup.timer"
[[ -n ${BACKUP_DEST:-} ]] || warn "Backups stay on this server only. Choose a second place once: bash scripts/server-backup.sh setup"

# 6. Housekeeping: keep the newest releases (never the live one or the one before it) and backups.
cd "$C369_HOME/releases"
for old in $(ls -1t | tail -n +$((KEEP_RELEASES + 1))); do
  [[ $C369_HOME/releases/$old == "$REL" || $C369_HOME/releases/$old == "$PREV" ]] && continue
  sudo rm -rf -- "${C369_HOME:?}/releases/$old"
done
sudo find "$C369_BACKUPS" -name '*.dump' -type f | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r sudo rm -f --
sudo find "$C369_BACKUPS" -name '*-media.tar.gz' -type f | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r sudo rm -f --
say "Done. Rollback if needed: bash scripts/server-rollback.sh"
