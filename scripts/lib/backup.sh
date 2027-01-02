# Backups outside the server (0.29.0, DEC-40): make one encrypted file with the database, photos and settings, copy it to
# another place, check the copy, and rehearse restoring it. Sourced by scripts/server-backup.sh; these functions run as the
# app user with c369.env and secrets.env loaded (the nightly timer, or as_app).
# Why: a server can be lost whole. DATA_KEY is inside the file, because bank details and PANs cannot be read without it.
# Must never: print or send a secret unencrypted, delete anything at the destination, or restore over the live database.
# shellcheck shell=bash

BACKUP_LOCAL=${BACKUP_LOCAL:-${C369_BACKUPS:-/var/backups/c369}/nightly}
BACKUP_STATE=${BACKUP_STATE:-/var/lib/c369/backup}   # the copying tools' own key or settings
BACKUP_ETC=${BACKUP_ETC:-/etc/c369}
KEEP_NIGHTLY=${KEEP_NIGHTLY:-2}                      # on this server; the destination keeps everything

bk_sql() { psql "$DATABASE_URL" --no-psqlrc -qAt -v ON_ERROR_STOP=1 "$@"; }

# Records a run where the Finance and Developer pages read it. Values are passed as variables, never pasted into SQL.
bk_record() { # <kind> <ok> <off server> <file> <bytes> <detail>
  bk_sql -v kind="$1" -v ok="$2" -v off="$3" -v file="$4" -v bytes="$5" -v detail="$6" <<'SQL'
INSERT INTO backup_run (kind, ok, off_server, file, bytes, detail) VALUES (:'kind', :'ok'::boolean, :'off'::boolean, :'file', :'bytes'::bigint, left(:'detail', 500));
SQL
}

bk_gpg() { # gpg with the passphrase from the environment, on its own descriptor
  gpg --homedir "$BK_WORK/gpg" --batch --quiet --yes --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$BACKUP_PASSPHRASE"
}

bk_ssh() { printf 'ssh -i %s/id_ed25519 -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=%s/known_hosts -o ConnectTimeout=20' "$BACKUP_STATE" "$BACKUP_STATE"; }
bk_rclone() { rclone --config "$BACKUP_STATE/rclone.conf" "$@"; }

# Copies a file to BACKUP_DEST and reads it back enough to know it arrived whole.
bk_send() { # <file>
  local name
  name=$(basename "$1")
  case "$BACKUP_DEST" in
    rsync:*)
      rsync -t --partial -e "$(bk_ssh)" "$1" "${BACKUP_DEST#rsync:}/" \
        && [[ -z $(rsync -n -c --out-format=%n -e "$(bk_ssh)" "$1" "${BACKUP_DEST#rsync:}/") ]] ;;
    rclone:*) bk_rclone copyto "$1" "${BACKUP_DEST#rclone:}/$name" && bk_rclone check --one-way "$(dirname "$1")" "${BACKUP_DEST#rclone:}" --include "/$name" ;;
    dir:*) [[ -d ${BACKUP_DEST#dir:} ]] && cp "$1" "${BACKUP_DEST#dir:}/$name" && cmp -s "$1" "${BACKUP_DEST#dir:}/$name" ;;
    *) echo "BACKUP_DEST must start with rsync:, rclone: or dir:" >&2; return 1 ;;
  esac
}

# The newest file at the destination (names start with the UTC time, so they sort by age).
bk_latest() {
  case "$BACKUP_DEST" in
    rsync:*) rsync --list-only -e "$(bk_ssh)" "${BACKUP_DEST#rsync:}/" | awk '{print $NF}' ;;
    rclone:*) bk_rclone lsf "${BACKUP_DEST#rclone:}" ;;
    dir:*) ls -1 "${BACKUP_DEST#dir:}" ;;
  esac | grep -E '^[0-9]{8}-[0-9]{6}-c369\.tar\.gpg$' | sort | tail -n 1
}
bk_fetch() { # <name> <target file>
  case "$BACKUP_DEST" in
    rsync:*) rsync -e "$(bk_ssh)" "${BACKUP_DEST#rsync:}/$1" "$2" ;;
    rclone:*) bk_rclone copyto "${BACKUP_DEST#rclone:}/$1" "$2" ;;
    dir:*) cp "${BACKUP_DEST#dir:}/$1" "$2" ;;
  esac
}

# A folder on this server's own disk is not "outside the server".
bk_outside() {
  [[ -n ${BACKUP_DEST:-} ]] || { echo false; return; }
  if [[ $BACKUP_DEST == dir:* && $(stat -c %d "${BACKUP_DEST#dir:}" 2>/dev/null) == "$(stat -c %d "$BACKUP_LOCAL")" ]]; then echo false; else echo true; fi
}

# Tables that only grow: a restored copy must have at least as many rows as were counted before the dump.
BK_COUNTS="SELECT (SELECT count(*) FROM schema_migrations) || ' ' || (SELECT count(*) FROM booking) || ' ' || (SELECT count(*) FROM payment) || ' ' || (SELECT count(*) FROM journal) || ' ' || (SELECT count(*) FROM audit_event)"

bk_fail() { # <kind> <step>: called by the exit trap
  bk_record "$1" false false '' 0 "Stopped while: $2" || true
  echo "FAILED while: $2" >&2
}

bk_clean() { # stops the gpg helper of this run, then removes its folder (it holds unencrypted data)
  gpgconf --homedir "$BK_WORK/gpg" --kill all >/dev/null 2>&1 || true
  rm -rf -- "$BK_WORK" || rm -rf -- "$BK_WORK" || true
}

backup_nightly() {
  set -euo pipefail
  umask 077
  BK_STEP='preparing' # not local: the exit trap reads it after the function has ended
  local name file bytes outside media
  BK_WORK=$(mktemp -d)
  # shellcheck disable=SC2154
  trap 'code=$?; [[ $code == 0 ]] || bk_fail backup "$BK_STEP"; bk_clean' EXIT
  [[ -n ${BACKUP_PASSPHRASE:-} ]] || { BK_STEP='looking for BACKUP_PASSPHRASE in secrets.env'; exit 1; }
  mkdir -p "$BACKUP_LOCAL" "$BK_WORK/gpg" "$BK_WORK/c369"
  name="$(date -u +%Y%m%d-%H%M%S)-c369.tar.gpg"
  file="$BACKUP_LOCAL/$name"

  BK_STEP='dumping the database'
  bk_sql -c "$BK_COUNTS" > "$BK_WORK/c369/COUNTS"
  pg_dump --format=custom --file="$BK_WORK/c369/database.dump" "$DATABASE_URL"
  (cd "$BK_WORK/c369" && sha256sum database.dump > SHA256)
  cp "$BACKUP_ETC/c369.env" "$BACKUP_ETC/secrets.env" "$BK_WORK/c369/"

  BK_STEP='encrypting'
  media=${MEDIA_DIR:-/var/lib/c369/media}
  local parts=(-C "$BK_WORK" c369)
  [[ -d $media ]] && parts+=(-C "$(dirname "$media")" "$(basename "$media")")
  tar -cf - "${parts[@]}" | bk_gpg --symmetric --cipher-algo AES256 --output "$file.part"
  mv "$file.part" "$file"
  bytes=$(stat -c %s "$file")

  outside=$(bk_outside)
  if [[ -n ${BACKUP_DEST:-} ]]; then
    BK_STEP='copying it outside the server'
    bk_send "$file"
  fi
  BK_STEP='recording'
  bk_record backup true "$outside" "$name" "$bytes" "${BACKUP_DEST:+copied and compared}"
  find "$BACKUP_LOCAL" -name '*-c369.tar.gpg' -type f | sort -r | tail -n +$((KEEP_NIGHTLY + 1)) | xargs -r rm -f --
  echo "Backup $name ($((bytes / 1024)) KB)$([[ $outside == true ]] && echo ', copied outside the server' || echo ', on this server only')"
}

# Restores the newest copy from outside into the empty database RESTORE_URL and checks it.
backup_rehearse() {
  set -euo pipefail
  umask 077
  BK_STEP='preparing' # not local: the exit trap reads it after the function has ended
  local name from started bad want got
  BK_WORK=$(mktemp -d)
  started=$(date +%s)
  trap 'code=$?; [[ $code == 0 ]] || bk_fail restore_test "$BK_STEP"; bk_clean' EXIT
  [[ -n ${RESTORE_URL:-} && $RESTORE_URL != "$DATABASE_URL" ]] || { BK_STEP='choosing an empty database'; exit 1; }
  mkdir -p "$BK_WORK/gpg" "$BK_WORK/out"
  BK_STEP='fetching the newest copy'
  if [[ -n ${BACKUP_DEST:-} ]]; then
    name=$(bk_latest)
    bk_fetch "$name" "$BK_WORK/file"
    from='outside the server'
  else
    name=$(find "$BACKUP_LOCAL" -name '*-c369.tar.gpg' -type f -printf '%f\n' | sort | tail -n 1)
    cp "$BACKUP_LOCAL/$name" "$BK_WORK/file"
    from='this server'
  fi
  BK_STEP='decrypting'
  bk_gpg --decrypt --output "$BK_WORK/file.tar" "$BK_WORK/file"
  tar -xf "$BK_WORK/file.tar" -C "$BK_WORK/out"
  (cd "$BK_WORK/out/c369" && sha256sum --check --quiet SHA256)
  grep -q '^DATA_KEY=' "$BK_WORK/out/c369/secrets.env" || { BK_STEP='finding DATA_KEY in the copy'; exit 1; }
  BK_STEP='restoring into the empty database'
  # Tools newer than the database server write a setting (transaction_timeout) at the top that an older server refuses.
  pg_restore --no-owner --file=- "$BK_WORK/out/c369/database.dump" | sed '1,40{/^SET transaction_timeout = 0;$/d}' > "$BK_WORK/out/restore.sql"
  DATABASE_URL=$RESTORE_URL bk_sql --single-transaction --file="$BK_WORK/out/restore.sql" >/dev/null
  BK_STEP='checking the restored data'
  read -r -a want < "$BK_WORK/out/c369/COUNTS"
  read -r -a got <<< "$(DATABASE_URL=$RESTORE_URL bk_sql -c "$BK_COUNTS")"
  for i in "${!want[@]}"; do [[ ${got[$i]} -ge ${want[$i]} ]] || { BK_STEP="comparing row counts (had ${want[*]}, restored ${got[*]})"; exit 1; }; done
  bad=$(DATABASE_URL=$RESTORE_URL bk_sql -c 'SELECT count(*) FROM (SELECT 1 FROM journal j LEFT JOIN journal_line l ON l.journal_id = j.id GROUP BY j.id HAVING coalesce(sum(l.debit), 0) <> coalesce(sum(l.credit), 0) OR count(l.id) = 0) x')
  [[ $bad == 0 ]] || { BK_STEP="checking the ledger ($bad entries do not balance)"; exit 1; }
  BK_STEP='recording'
  bk_record restore_test true "$([[ -n ${BACKUP_DEST:-} ]] && bk_outside || echo false)" "$name" "$(stat -c %s "$BK_WORK/file")" \
    "From $from in $(($(date +%s) - started)) s: ${got[1]} bookings, ${got[2]} payments, ${got[3]} ledger entries, $(find "$BK_WORK/out" -path '*/media/*' -type f | wc -l) photo files"
  echo "Restored $name from $from: ${got[1]} bookings, ${got[2]} payments, ${got[3]} ledger entries; the ledger balances."
}
