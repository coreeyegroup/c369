#!/usr/bin/env bash
# What is running and is it healthy? Read-only.   bash scripts/server-status.sh
set -uo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"
load_settings
CUR=$(current_release)
say "Live release: ${CUR:-none}"
[[ -n $CUR ]] && sed 's/^/    /' "$CUR/RELEASE"
say "Checkout: $(cd "$REPO_DIR" && git log -1 --format='%h %s (%cr)') · VERSION $(cat "$REPO_DIR/VERSION")"
say "Services"
for s in c369-api c369-web caddy postgresql; do printf '    %-12s %s\n' "$s" "$(systemctl is-active "$s")"; done
say "Health on this server"
smoke_local | sed 's/^/    /'
say "Health through https://$C369_DOMAIN"
"$NODE_BIN/node" "$REPO_DIR/scripts/smoke.mjs" "https://$C369_DOMAIN" | sed 's/^/    /'
say "Latest backups"
sudo ls -1t "$C369_BACKUPS" 2>/dev/null | head -3 | sed 's/^/    /'
printf '    %-12s %s\n' "nightly" "$(systemctl is-active c369-backup.timer), copies to ${BACKUP_DEST:-nowhere yet (bash scripts/server-backup.sh setup)}"
# Only warnings since the live release passed its deploy check: older lines (including the stop of the previous
# release during the switch) belong to earlier releases. Full history: sudo journalctl -u c369-api -u c369-web -p warning
SINCE=()
if [[ -n $CUR && -f $CUR/ACTIVATED ]] && EPOCH=$(date -d "$(cat "$CUR/ACTIVATED")" +%s 2>/dev/null); then
  SINCE=(--since "@$EPOCH")
  say "Recent errors since this release went live ($(cat "$CUR/ACTIVATED"))"
else
  say "Recent errors (journal, last 10)"
fi
ERRS=$(sudo journalctl -u c369-api -u c369-web -p warning -n 10 --no-pager -q "${SINCE[@]}" 2>/dev/null)
if [[ -n $ERRS ]]; then printf '%s\n' "$ERRS" | sed 's/^/    /'; else echo "    none"; fi
