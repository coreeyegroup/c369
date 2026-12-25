#!/usr/bin/env bash
# Move the live site to another web address, for example when the business gets its own domain (0.25.0, DEC-35).
#
#   bash scripts/server-domain.sh linkup369.com
#
# Before: create the DNS A record for the new address, pointing at this server (and one for www if you want it).
# Steps: check DNS → save the settings file → set C369_DOMAIN, PUBLIC_URL and C369_REDIRECT_DOMAINS → redeploy
# (rebuild, restart, Caddy with a new HTTPS certificate). The previous address, and www when it is in DNS, send
# visitors to the new address with the same path, so links in old emails and Member share links keep working.
# If the deploy fails, the previous settings and address are put back. To move back later, run it with the old address.
# Must never: change DNS, the database, secrets, email settings or another Caddy site.
# Options: --skip-dns-check  when the address points at a proxy (such as Cloudflare) instead of this server.
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"

NEW=${1:-}
SKIP=${2:-}
NEW=${NEW,,}
[[ $NEW =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || die "Usage: bash scripts/server-domain.sh <domain, like linkup369.com> [--skip-dns-check]"
[[ -z $SKIP || $SKIP == --skip-dns-check ]] || die "Unknown option $SKIP"
require_normal_user
load_settings
OLD=$C369_DOMAIN
ENV_FILE="$C369_ETC/c369.env"

# 1. DNS: a new domain often shows the registrar's parking page first, so "it resolves" is not enough.
ip_of() { getent ahostsv4 "$1" | awk 'NR == 1 {print $1}' || true; }
if [[ $SKIP != --skip-dns-check ]]; then
  new_ip=$(ip_of "$NEW")
  old_ip=$(ip_of "$OLD")
  [[ -n $new_ip ]] || die "$NEW is not in DNS yet. Create an A record for it pointing at this server, wait a few minutes and run this again. Nothing changed."
  [[ $new_ip == "$old_ip" ]] || die "$NEW points at $new_ip, but $OLD points at ${old_ip:-nothing}. Point $NEW at this server first (or add --skip-dns-check if it goes through a proxy such as Cloudflare). Nothing changed."
  ok "$NEW points at $new_ip, the same server as $OLD"
fi

# 2. Addresses that redirect: earlier ones, the present one, and www of the new one when it exists in DNS.
redirects=()
IFS=, read -ra candidates <<< "${C369_REDIRECT_DOMAINS:-},$OLD"
[[ -n $(ip_of "www.$NEW") ]] && candidates+=("www.$NEW")
for d in "${candidates[@]}"; do
  [[ -z $d || $d == "$NEW" || " ${redirects[*]-} " == *" $d "* ]] || redirects+=("$d")
done
joined=$(IFS=,; echo "${redirects[*]-}")

# 3. Settings, with the previous file kept.
SAVED="$ENV_FILE.$(date -u +%Y%m%d%H%M%S).bak"
sudo cp -p "$ENV_FILE" "$SAVED"
set_setting() { # <key> <value>: replaces the line, or adds it
  if sudo grep -q "^$1=" "$ENV_FILE"; then
    sudo sed -i "s#^$1=.*#$1=$2#" "$ENV_FILE"
  else
    echo "$1=$2" | sudo tee -a "$ENV_FILE" >/dev/null
  fi
}
set_setting C369_DOMAIN "$NEW"
set_setting PUBLIC_URL "https://$NEW"
set_setting C369_REDIRECT_DOMAINS "$joined"
ok "Settings changed: https://$NEW, redirecting from ${joined:-none} (previous file: $SAVED)"

# 4. Redeploy so the services, the website build and Caddy all use the new address.
if ! bash "$REPO_DIR/scripts/server-deploy.sh" --force; then
  warn "The deploy did not finish. Putting back https://$OLD"
  sudo cp -p "$SAVED" "$ENV_FILE"
  unset C369_REDIRECT_DOMAINS
  load_settings
  sudo systemctl restart c369-api c369-web
  apply_caddy
  die "The site stays on https://$OLD. Fix the message above, then run this again."
fi

say "The site now uses https://$NEW"
echo "    If a WARN above says it did not answer yet, the certificate may need a few minutes: bash scripts/server-status.sh"
echo "    People sign in again once (sign-ins belong to one address)."
if [[ -n ${EMAIL_FROM:-} ]]; then
  echo "    Emails are still sent from: $EMAIL_FROM"
  echo "    To change it, set up $NEW at your email service, then edit EMAIL_FROM in $ENV_FILE (operator guide 8.9)."
fi
