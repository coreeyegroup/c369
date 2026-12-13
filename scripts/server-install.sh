#!/usr/bin/env bash
# One-time server setup for c369 on Ubuntu (22.04 / 24.04). Safe to run again: every step checks before it acts.
#
#   cd ~/c369 && bash scripts/server-install.sh
#
# What it does: base packages, pinned Node.js (in /opt/c369/toolchain, separate from any system Node), PostgreSQL
# (re-uses the one already running), Caddy (re-uses it too), the c369 system user, folders, the c369 database and its
# password (/etc/c369/secrets.env), settings (/etc/c369/c369.env), systemd units and the Caddy site block.
# What it never does: upgrade or reconfigure packages that are already installed, touch other Caddy sites, change
# another app's database, or turn the firewall on unless you ask (C369_ENABLE_FIREWALL=1).
#
# Optional settings (first run only; later they are read from /etc/c369/c369.env):
#   C369_DOMAIN=c369.coreeye.in  C369_API_PORT=4100  C369_WEB_PORT=3100  C369_DB_NAME=c369  C369_ENABLE_FIREWALL=0
set -euo pipefail
# shellcheck source=scripts/lib/server.sh
. "$(dirname "$0")/lib/server.sh"

require_normal_user
. /etc/os-release
[[ ${ID:-} == ubuntu ]] || warn "Tested on Ubuntu; this is ${PRETTY_NAME:-unknown}."
DEPLOY_USER=$(id -un)

# 1. Base packages: only the missing ones are installed; installed ones are left at their version.
missing=()
for p in ca-certificates curl git gnupg rsync xz-utils openssl build-essential debian-keyring debian-archive-keyring apt-transport-https ufw; do
  dpkg -s "$p" >/dev/null 2>&1 || missing+=("$p")
done
# PostgreSQL: re-use any cluster already on this server (pg_lsclusters lists them); install Ubuntu's only if none.
pg_lsclusters -h 2>/dev/null | grep -q . || missing+=(postgresql postgresql-contrib)
if ((${#missing[@]})); then
  say "Installing packages: ${missing[*]}"
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}"
fi
ok "Base packages present"

# 2. Caddy from the official Caddy apt repository (https://caddyserver.com/docs/install#debian-ubuntu-raspbian).
if ! command -v caddy >/dev/null; then
  say "Installing Caddy"
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | sudo gpg --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy
fi
sudo systemctl enable --now caddy >/dev/null 2>&1 || true
ok "Caddy $(caddy version | cut -d' ' -f1)"

# 3. System user and folders.
id "$APP_USER" >/dev/null 2>&1 || sudo useradd --system --home-dir "$C369_HOME" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
sudo install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$C369_HOME" "$C369_HOME/releases" "$C369_HOME/toolchain"
sudo install -d -m 755 -o root -g "$APP_USER" "$C369_ETC"
sudo install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$C369_BACKUPS"
ok "User $APP_USER, folders $C369_HOME $C369_ETC $C369_BACKUPS"

# 4. Node.js (pinned in .node-version).
ensure_node

# 5. Settings file (non-secret). Existing values are kept; missing keys are added.
port_free() { ! ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .; }
if [[ ! -f $C369_ETC/c369.env ]]; then
  for p in "${C369_API_PORT:-4100}" "${C369_WEB_PORT:-3100}"; do
    port_free "$p" || die "Port $p is already used by another program. Choose others, e.g.: C369_API_PORT=4110 C369_WEB_PORT=3110 bash scripts/server-install.sh"
  done
fi
add_setting() { # <key> <value>: only when the key is missing
  sudo grep -q "^$1=" "$C369_ETC/c369.env" 2>/dev/null || echo "$1=$2" | sudo tee -a "$C369_ETC/c369.env" >/dev/null
}
sudo touch "$C369_ETC/c369.env"
add_setting APP_ENV production
add_setting C369_DOMAIN "${C369_DOMAIN:-c369.coreeye.in}"
add_setting PUBLIC_URL "https://${C369_DOMAIN:-c369.coreeye.in}"
add_setting API_HOST 127.0.0.1
add_setting API_PORT "${C369_API_PORT:-4100}"
add_setting WEB_HOST 127.0.0.1
add_setting WEB_PORT "${C369_WEB_PORT:-3100}"
add_setting API_INTERNAL_URL "http://127.0.0.1:${C369_API_PORT:-4100}"
add_setting NEXT_TELEMETRY_DISABLED 1
add_setting C369_DEPLOY_USER "$DEPLOY_USER"
sudo chown root:"$APP_USER" "$C369_ETC/c369.env" && sudo chmod 644 "$C369_ETC/c369.env"
load_settings
ok "Settings $C369_ETC/c369.env (domain $C369_DOMAIN, API port $API_PORT, web port $WEB_PORT)"

# 6. PostgreSQL: role and database for c369 only. The password is generated once and kept in secrets.env.
pg_admin() { (cd / && sudo -u postgres "$@"); }
sudo systemctl enable --now postgresql >/dev/null 2>&1 || true
DB_NAME=${C369_DB_NAME:-c369}
DB_USER=$APP_USER
PG_PORT=$(pg_admin psql -tAc 'SHOW port' 2>/dev/null | tr -d '[:space:]') || true
[[ -n $PG_PORT ]] || die "PostgreSQL is not answering. Check: sudo systemctl status postgresql"
if sudo test -f "$C369_ETC/secrets.env" && sudo grep -q '^DATABASE_URL=' "$C369_ETC/secrets.env"; then
  DB_PASS=$(sudo sed -n 's#^DATABASE_URL=postgresql://[^:]*:\([^@]*\)@.*#\1#p' "$C369_ETC/secrets.env")
  DB_NAME=$(sudo sed -n 's#^DATABASE_URL=.*/\([^/?]*\).*#\1#p' "$C369_ETC/secrets.env")
else
  DB_PASS=$(openssl rand -hex 24)
  printf 'DATABASE_URL=postgresql://%s:%s@127.0.0.1:%s/%s\n' "$DB_USER" "$DB_PASS" "$PG_PORT" "$DB_NAME" | sudo tee "$C369_ETC/secrets.env" >/dev/null
fi
sudo chown root:"$APP_USER" "$C369_ETC/secrets.env" && sudo chmod 640 "$C369_ETC/secrets.env"
[[ $DB_PASS =~ ^[A-Za-z0-9]+$ ]] || die "Unexpected password format in secrets.env; fix DATABASE_URL by hand."
ensure_data_key
pg_admin psql -v ON_ERROR_STOP=1 -q -d postgres >/dev/null <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$DB_USER') THEN
    CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASS';
  ELSE
    ALTER ROLE $DB_USER WITH LOGIN PASSWORD '$DB_PASS';
  END IF;
END \$\$;
SQL
if [[ -z $(pg_admin psql -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'") ]]; then
  pg_admin createdb -O "$DB_USER" -E UTF8 "$DB_NAME"
fi
pg_admin psql -q -d "$DB_NAME" -c "REVOKE ALL ON DATABASE $DB_NAME FROM PUBLIC" >/dev/null
as_app bash -c 'psql "$DATABASE_URL" -tAc "SELECT 1"' >/dev/null \
  || die "Cannot sign in to PostgreSQL as $DB_USER over 127.0.0.1:$PG_PORT. Check pg_hba.conf allows scram-sha-256 for 127.0.0.1."
ok "PostgreSQL $(pg_admin psql -tAc 'SHOW server_version' | cut -d' ' -f1) on port $PG_PORT, database $DB_NAME"

# 7. Firewall: never switched on silently (other services on this server may need their ports).
if sudo ufw status | grep -q '^Status: active'; then
  sudo ufw allow 80/tcp >/dev/null && sudo ufw allow 443/tcp >/dev/null
  ok "Firewall active; ports 80 and 443 allowed"
elif [[ ${C369_ENABLE_FIREWALL:-0} == 1 ]]; then
  ssh_port=$(sudo sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')
  sudo ufw allow "${ssh_port:-22}/tcp" >/dev/null
  sudo ufw allow 80/tcp >/dev/null && sudo ufw allow 443/tcp >/dev/null
  sudo ufw --force enable >/dev/null
  ok "Firewall enabled: SSH ${ssh_port:-22}, 80, 443"
else
  warn "Firewall (ufw) is off. To enable it with SSH, 80 and 443 open: C369_ENABLE_FIREWALL=1 bash scripts/server-install.sh"
fi

# 8. Services and Caddy site.
apply_units
apply_caddy

say "Install complete. Next: bash scripts/server-deploy.sh"
