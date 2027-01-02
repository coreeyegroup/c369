#!/usr/bin/env bash
# Backups outside the server (0.29.0, DEC-40). Every night at 3:00 (India) a timer makes one encrypted file with the
# database, photos and settings, and copies it to the place you choose here.
#
#   bash scripts/server-backup.sh setup          choose where copies go (another server, cloud storage or a second disk)
#   bash scripts/server-backup.sh show-key       show the key that opens the backups: keep it somewhere that is not this server
#   bash scripts/server-backup.sh run            make one now
#   bash scripts/server-backup.sh status         the last backups and rehearsals
#   bash scripts/server-backup.sh test-restore   fetch the newest copy, restore it into a spare database, check it, remove it
#
# Must never: delete a copy at the destination, touch the live database in a rehearsal, or print the key unless asked.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# The timer's entry points: already the app user, with settings and secrets loaded by systemd or as_app.
case "${1:-}" in
  nightly | rehearse)
    # shellcheck source=scripts/lib/backup.sh
    . "$HERE/lib/backup.sh"
    "backup_$1"
    exit 0
    ;;
esac

# shellcheck source=scripts/lib/server.sh
. "$HERE/lib/server.sh"
usage() { sed -n '5,9p' "${BASH_SOURCE[0]}" | sed 's/^# *//'; }
SCRATCH=c369_restore_check
STATE=/var/lib/c369/backup

setting() { # <name> <value>: in c369.env (not secret)
  sudo sed -i "/^$1=/d" "$C369_ETC/c369.env"
  printf '%s=%s\n' "$1" "$2" | sudo tee -a "$C369_ETC/c369.env" >/dev/null
}
run_now() {
  sudo systemctl start c369-backup.service || { sudo journalctl -u c369-backup.service -n 15 --no-pager >&2; die "The backup failed (messages above)."; }
  sudo journalctl -u c369-backup.service -n 20 --no-pager -o cat | grep '^Backup ' | tail -n 1
}
show_status() {
  as_app bash -c 'psql "$DATABASE_URL" -P pager=off -c "SELECT to_char(at AT TIME ZONE '"'Asia/Kolkata'"', '"'DD Mon HH24:MI'"') AS \"when (India)\", kind, ok, off_server AS outside, pg_size_pretty(bytes) AS size, detail FROM backup_run ORDER BY id DESC LIMIT 10"'
  printf 'Copies go to: %s\n' "${BACKUP_DEST:-nowhere yet (run: bash scripts/server-backup.sh setup)}"
  systemctl list-timers c369-backup.timer --no-pager 2>/dev/null | sed -n '1,2p'
}

do_setup() {
  local kind dest
  sudo install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$STATE"
  echo "Where should the copies go?"
  echo "  1  Another server, over SSH"
  echo "  2  Cloud storage (Amazon S3, Backblaze, Google Drive and many more, through rclone)"
  echo "  3  A second disk or network folder mounted on this server"
  read -r -p "1, 2 or 3: " kind
  case "$kind" in
    1)
      command -v rsync >/dev/null || sudo apt-get install -y -q rsync
      sudo test -f "$STATE/id_ed25519" || sudo -u "$APP_USER" ssh-keygen -q -t ed25519 -N '' -C "c369-backup" -f "$STATE/id_ed25519"
      echo "Add this line to ~/.ssh/authorized_keys of the user on the other server:"
      sudo cat "$STATE/id_ed25519.pub"
      read -r -p "Then type user@server:/folder (the folder must exist): " dest
      [[ $dest =~ ^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:/[A-Za-z0-9._/-]+$ ]] || die "That does not look like user@server:/folder."
      dest="rsync:${dest%/}"
      ;;
    2)
      command -v rclone >/dev/null || sudo apt-get install -y -q rclone
      echo "rclone asks for your storage account next. Choose n for a new remote, give it the name backup, and q when done."
      sudo -u "$APP_USER" rclone --config "$STATE/rclone.conf" config
      read -r -p "Bucket or folder for the copies (for example linkup369-backups): " dest
      [[ $dest =~ ^[A-Za-z0-9._/-]+$ ]] || die "Use letters, numbers, dots, dashes and slashes."
      dest="rclone:backup:${dest%/}"
      ;;
    3)
      read -r -p "Folder (for example /mnt/backup/c369): " dest
      [[ $dest =~ ^/[A-Za-z0-9._/-]+$ ]] || die "Give the full path."
      sudo test -d "$dest" || die "$dest does not exist."
      sudo chown "$APP_USER" "$dest"
      dest="dir:${dest%/}"
      # The nightly job may write only where its unit allows.
      sudo mkdir -p /etc/systemd/system/c369-backup.service.d
      printf '[Service]\nReadWritePaths=%s\n' "${dest#dir:}" | sudo tee /etc/systemd/system/c369-backup.service.d/folder.conf >/dev/null
      sudo systemctl daemon-reload
      ;;
    *) die "Nothing changed." ;;
  esac
  setting BACKUP_DEST "$dest"
  ok "Copies go to ${dest#*:}. Making the first one now."
  run_now
  cat <<'NEXT'

Two things left, both important:
  bash scripts/server-backup.sh show-key       write this key down somewhere that is not this server; without it the copies cannot be opened
  bash scripts/server-backup.sh test-restore   prove that a copy can be restored
NEXT
}

test_restore() {
  local port user
  port=$(sudo sed -n 's#^DATABASE_URL=.*@[^:/]*:\([0-9]*\)/.*#\1#p' "$C369_ETC/secrets.env")
  user=$(sudo sed -n 's#^DATABASE_URL=postgresql://\([^:]*\):.*#\1#p' "$C369_ETC/secrets.env")
  pg_tool() { (cd / && sudo -u postgres "$@"); }
  pg_tool dropdb -p "${port:-5432}" --if-exists "$SCRATCH"
  pg_tool createdb -p "${port:-5432}" -O "$user" "$SCRATCH"
  say "Restoring the newest copy into a spare database (the live site is not touched)"
  local good=0
  as_app bash -c 'RESTORE_URL=$(printf %s "$DATABASE_URL" | sed "s#/[^/?]*\(?.*\)\?\$#/$2\1#") exec bash "$1" rehearse' _ "$C369_HOME/current/scripts/server-backup.sh" "$SCRATCH" || good=1
  pg_tool dropdb -p "${port:-5432}" --if-exists "$SCRATCH"
  [[ $good == 0 ]] || die "The rehearsal failed (message above). Keep the older copies until this is fixed."
  ok "The backup can be restored."
}

case "${1:-}" in
  setup | run | status | test-restore | show-key)
    require_normal_user
    load_settings
    ensure_backup_key
    ;;
  *) usage; exit 1 ;;
esac
case "$1" in
  setup) do_setup ;;
  run) run_now ;;
  status) show_status ;;
  test-restore) test_restore ;;
  show-key)
    echo "The key that opens your backups. Keep it in a password manager or on paper, away from this server:"
    sudo sed -n 's/^BACKUP_PASSPHRASE=//p' "$C369_ETC/secrets.env"
    ;;
esac
