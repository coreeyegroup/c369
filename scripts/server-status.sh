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
say "Recent errors (journal)"
sudo journalctl -u c369-api -u c369-web -p warning -n 10 --no-pager 2>/dev/null | sed 's/^/    /'
