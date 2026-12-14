#!/usr/bin/env bash
# Send one test email with the server's email settings (0.9.0). Read-only for the site; changes nothing.
#
#   bash scripts/server-email-test.sh you@example.com
#
# Settings: EMAIL_PROVIDER, EMAIL_FROM, EMAIL_REPLY_TO in /etc/c369/c369.env; SMTP_URL in /etc/c369/secrets.env.
# After changing them, restart the API: sudo systemctl restart c369-api
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"
require_normal_user
[[ $# -eq 1 ]] || die "Usage: bash scripts/server-email-test.sh you@example.com"
CUR=$(current_release)
[[ -n $CUR ]] || die "Nothing is deployed yet. Run: bash scripts/server-deploy.sh"
as_app "$NODE_BIN/node" "$CUR/apps/api/dist/cli/email.js" test "$1"
