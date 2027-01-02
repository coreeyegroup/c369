# Shared helpers for the Ubuntu server scripts (sourced, not run).
# Why: install, deploy, rollback and status must agree on paths, users and how config is applied.
# Must never: print secrets (secrets.env), change another app's files, or reload Caddy with a config that fails validation.
# shellcheck shell=bash

C369_HOME=${C369_HOME:-/opt/c369}           # releases/, current -> releases/<id>, toolchain/
C369_ETC=/etc/c369                          # c369.env (settings, readable) + secrets.env (root:c369 0640)
C369_BACKUPS=${C369_BACKUPS:-/var/backups/c369}
APP_USER=c369                               # services run as this system user, never as root
CADDYFILE=${CADDYFILE:-/etc/caddy/Caddyfile}
KEEP_RELEASES=${KEEP_RELEASES:-3}
KEEP_BACKUPS=${KEEP_BACKUPS:-14}

REPO_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
NODE_VERSION=$(tr -d '[:space:]' < "$REPO_DIR/.node-version")
NODE_BIN="$C369_HOME/toolchain/node/bin"

say()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m OK\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mWARN\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR\033[0m %s\n' "$*" >&2; exit 1; }

require_normal_user() {
  [[ $(id -u) -ne 0 ]] || die "Run as your normal user (e.g. coreeye), not root; the script asks for sudo when it needs it."
  sudo -v || die "This user needs sudo rights."
}

load_settings() {
  [[ -r $C369_ETC/c369.env ]] || die "$C369_ETC/c369.env not found. Run first: bash scripts/server-install.sh"
  set -a
  # shellcheck disable=SC1091
  . "$C369_ETC/c369.env"
  set +a
}

# Run a command as the app user with settings and secrets loaded (the secrets never pass through this shell).
as_app() {
  sudo -u "$APP_USER" -H env -i PATH="$NODE_BIN:/usr/local/bin:/usr/bin:/bin" HOME="$C369_HOME" \
    bash -c 'cd / && set -a && . /etc/c369/c369.env && . /etc/c369/secrets.env && set +a && exec "$@"' as_app "$@"
}

# Pinned Node.js from nodejs.org, checksum-verified, in $C369_HOME/toolchain (does not touch any system Node).
ensure_node() {
  local arch dir url tmp
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) die "Unsupported CPU $(uname -m) for Node.js" ;;
  esac
  dir="$C369_HOME/toolchain/node-v$NODE_VERSION-linux-$arch"
  if [[ ! -x $dir/bin/node ]]; then
    say "Installing Node.js $NODE_VERSION ($arch) into $C369_HOME/toolchain"
    url="https://nodejs.org/dist/v$NODE_VERSION"
    tmp=$(mktemp -d)
    curl -fsSL "$url/node-v$NODE_VERSION-linux-$arch.tar.xz" -o "$tmp/node.tar.xz"
    curl -fsSL "$url/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
    local want got
    want=$(awk -v f="node-v$NODE_VERSION-linux-$arch.tar.xz" '$2 == f {print $1}' "$tmp/SHASUMS256.txt")
    got=$(sha256sum "$tmp/node.tar.xz" | cut -d' ' -f1)
    [[ -n $want && $want == "$got" ]] || { rm -rf "$tmp"; die "Node.js download failed its checksum; nothing installed."; }
    mkdir -p "$C369_HOME/toolchain"
    tar -xJf "$tmp/node.tar.xz" -C "$C369_HOME/toolchain"
    rm -rf "$tmp"
  fi
  ln -sfn "$dir" "$C369_HOME/toolchain/node.new" && mv -Tf "$C369_HOME/toolchain/node.new" "$C369_HOME/toolchain/node"
  ok "Node.js $("$NODE_BIN/node" -v)"
}

# Copy a rendered file into place only when it changed. Returns 0 when it changed, 1 when already current.
# DATA_KEY encrypts stored authenticator secrets (two-step sign-in). Generated once, kept in secrets.env, never printed.
# Losing it only means accounts with two-step sign-in must have it reset (users.js reset-2fa); keep secrets.env backed up.
ensure_data_key() {
  sudo test -f "$C369_ETC/secrets.env" || die "$C369_ETC/secrets.env is missing; run scripts/server-install.sh first."
  if ! sudo grep -q '^DATA_KEY=' "$C369_ETC/secrets.env"; then
    printf 'DATA_KEY=%s\n' "$(head -c 32 /dev/urandom | base64 -w0)" | sudo tee -a "$C369_ETC/secrets.env" >/dev/null
    ok "Generated DATA_KEY in $C369_ETC/secrets.env (back this file up)"
  fi
}

# BACKUP_PASSPHRASE encrypts the nightly backups (0.29.0). Generated once; scripts/server-backup.sh show-key shows it to the
# owner, who keeps a copy away from this server.
ensure_backup_key() {
  if ! sudo grep -q '^BACKUP_PASSPHRASE=' "$C369_ETC/secrets.env"; then
    printf 'BACKUP_PASSPHRASE=%s\n' "$(head -c 24 /dev/urandom | base64 -w0 | tr '+/' '-_')" | sudo tee -a "$C369_ETC/secrets.env" >/dev/null
    ok "Generated the backup key. Show it once and keep it elsewhere: bash scripts/server-backup.sh show-key"
  fi
}

install_if_changed() { # <source> <target> <mode>
  if sudo test -f "$2" && sudo cmp -s "$1" "$2"; then return 1; fi
  sudo install -m "$3" "$1" "$2"
  return 0
}

# systemd units from deploy/systemd/, rendered with this server's paths.
apply_units() {
  local changed=0 unit tmp
  for unit in c369-api.service c369-web.service c369-backup.service c369-backup.timer; do
    tmp=$(mktemp)
    sed -e "s#__HOME__#$C369_HOME#g" -e "s#__APP_USER__#$APP_USER#g" "$REPO_DIR/deploy/systemd/$unit" > "$tmp"
    if install_if_changed "$tmp" "/etc/systemd/system/$unit" 644; then changed=1; fi
    rm -f "$tmp"
  done
  if [[ $changed == 1 ]]; then
    sudo systemctl daemon-reload
    ok "systemd units updated"
  fi
  sudo systemctl enable c369-api c369-web >/dev/null 2>&1 || true
}

# The c369 site block inside the shared Caddyfile; validated before reload, restored if anything fails.
apply_caddy() {
  local site candidate backup others=${C369_REDIRECT_DOMAINS:-}
  command -v caddy >/dev/null || die "Caddy is not installed. Run: bash scripts/server-install.sh"
  site=$(mktemp) && candidate=$(mktemp)
  sed -e "s#__DOMAIN__#$C369_DOMAIN#g" -e "s#__API_PORT__#$API_PORT#g" -e "s#__WEB_PORT__#$WEB_PORT#g" \
    "$REPO_DIR/deploy/Caddyfile" | grep -v '^#' > "$site"
  # Earlier or extra addresses (comma-separated, set by scripts/server-domain.sh) send visitors to the main address,
  # keeping the path, so old booking and Member links keep working. 307: not cached, so a move can be undone.
  if [[ -n $others ]]; then
    printf '\n%s {\n\tredir https://%s{uri} 307\n}\n' "${others//,/, }" "$C369_DOMAIN" >> "$site"
  fi
  sudo test -f "$CADDYFILE" || { sudo mkdir -p "$(dirname "$CADDYFILE")"; echo | sudo tee "$CADDYFILE" >/dev/null; }
  sudo cat "$CADDYFILE" | "$NODE_BIN/node" "$REPO_DIR/scripts/lib/caddy-site.mjs" /dev/stdin "$C369_DOMAIN${others:+,$others}" "$site" > "$candidate" \
    || { rm -f "$site" "$candidate"; die "Caddyfile not changed (see the message above)."; }
  if sudo cmp -s "$candidate" "$CADDYFILE"; then
    rm -f "$site" "$candidate"
    ok "Caddy site for $C369_DOMAIN already current"
    return 0
  fi
  backup="$CADDYFILE.c369.$(date -u +%Y%m%d%H%M%S).bak"
  sudo cp -p "$CADDYFILE" "$backup"
  sudo install -m 644 "$candidate" "$CADDYFILE"
  rm -f "$site" "$candidate"
  if sudo caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1 && sudo systemctl reload-or-restart caddy; then
    ok "Caddy updated for https://$C369_DOMAIN (previous file: $backup)"
  else
    sudo cp -p "$backup" "$CADDYFILE"
    sudo systemctl reload caddy || true
    sudo caddy validate --config "$CADDYFILE" --adapter caddyfile 2>&1 | tail -5 >&2 || true
    die "Caddy rejected the new config; the previous Caddyfile was restored ($backup)."
  fi
}

current_release() { readlink -f "$C369_HOME/current" 2>/dev/null || true; }

release_commit() { sed -n 's/^commit=//p' "$1/RELEASE" 2>/dev/null || true; }

switch_to() { # <release dir>
  ln -sfn "$1" "$C369_HOME/current.new" && mv -Tf "$C369_HOME/current.new" "$C369_HOME/current"
  sudo systemctl restart c369-api c369-web
}

smoke_local() { # [extra smoke.mjs args]
  "$NODE_BIN/node" "$REPO_DIR/scripts/smoke.mjs" --web "http://127.0.0.1:$WEB_PORT" --api "http://127.0.0.1:$API_PORT" "$@"
}
