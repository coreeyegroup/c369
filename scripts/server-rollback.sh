#!/usr/bin/env bash
# Switch the live site back to an earlier release (code only; the database is not changed).
#
#   bash scripts/server-rollback.sh              # the release before the current one
#   bash scripts/server-rollback.sh --list       # list releases
#   bash scripts/server-rollback.sh <release-id> # a specific release from --list
#
# Migrations are forward-only and additive (AGENTS.md), so older code keeps working on the newer schema. To restore
# data as well, use a backup from /var/backups/c369 (docs/DEPLOY.md, "Restore the database").
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"

require_normal_user
load_settings
CUR=$(current_release)
# Only releases that passed a deploy health check (ACTIVATED) are candidates; the live one is always listed.
RELEASES=()
while IFS= read -r r; do
  [[ -f $r/ACTIVATED || $r == "$CUR" ]] && RELEASES+=("$r")
done < <(ls -1dt "$C369_HOME"/releases/*/ 2>/dev/null | sed 's#/$##')

if [[ ${1:-} == --list ]]; then
  for r in "${RELEASES[@]}"; do
    printf '%s %s  (v%s %s)\n' "$([[ $r == "$CUR" ]] && echo '*' || echo ' ')" "$(basename "$r")" \
      "$(sed -n 's/^version=//p' "$r/RELEASE")" "$(release_commit "$r" | cut -c1-7)"
  done
  exit 0
fi

if [[ -n ${1:-} ]]; then
  TARGET="$C369_HOME/releases/$1"
  [[ -f $TARGET/ACTIVATED ]] || die "No healthy release $1. See: bash scripts/server-rollback.sh --list"
else
  TARGET=""
  for i in "${!RELEASES[@]}"; do
    if [[ ${RELEASES[$i]} == "$CUR" ]]; then TARGET=${RELEASES[$((i + 1))]:-}; break; fi
  done
  [[ -n $TARGET ]] || die "No earlier release to roll back to. See: bash scripts/server-rollback.sh --list"
fi
[[ $TARGET != "$CUR" ]] || die "$(basename "$TARGET") is already live."

say "Rolling back: $(basename "$CUR") → $(basename "$TARGET")"
switch_to "$TARGET"
if smoke_local --commit "$(release_commit "$TARGET")" --wait 60; then
  ok "Live: $(basename "$TARGET"). The next 'server-deploy.sh' deploys the checked-out commit again."
else
  sudo journalctl -u c369-api -u c369-web -n 30 --no-pager >&2 || true
  die "The rolled-back release is not healthy either. Logs above."
fi
