#!/usr/bin/env bash
# Manage c369 accounts on the server (runs as the c369 user with the server's settings). Every change is audited.
#
#   bash scripts/server-admin.sh create you@example.com "Your Name" admin   # first administrator; prints a password once
#   bash scripts/server-admin.sh list
#   bash scripts/server-admin.sh grant someone@example.com booking_operator
#   bash scripts/server-admin.sh revoke someone@example.com booking_operator
#   bash scripts/server-admin.sh reset-password someone@example.com          # prints a new password once
#   bash scripts/server-admin.sh disable someone@example.com | enable someone@example.com
#
# Roles: customer member freelancer booking_operator supplier_operator support compliance plan_author
#        finance_preparer independent_approver auditor admin developer owner payout_releaser
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"
require_normal_user
CUR=$(current_release)
[[ -n $CUR ]] || die "Nothing is deployed yet. Run: bash scripts/server-deploy.sh"
as_app "$NODE_BIN/node" "$CUR/apps/api/dist/cli/users.js" "$@"
