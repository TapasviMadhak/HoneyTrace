#!/usr/bin/env bash
# Converge the HoneyTrace host to the configuration in this repository.
#
# Run as root from an unpacked release (the deploy does this on every release):
#   sudo infra/host/install.sh
#
# Idempotent: safe to run again and again. It does NOT install Cowrie or Tailscale or issue the
# first TLS certificate (see docs/DEPLOYMENT.md for a fresh host); it manages everything around them.
set -euo pipefail

HOST_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
APP_USER=honeytrace
DATA_DIR=/opt/honeytrace/data
ETC_DIR=/etc/honeytrace

log() { printf '[install] %s\n' "$*"; }

[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }

changed_units=() # informational only
put() { # mode src dst  -> installs only when content differs; returns 0 if changed
  local mode="$1" src="$2" dst="$3"
  if [[ -f "$dst" ]] && cmp -s "$src" "$dst"; then return 1; fi
  install -D -m "$mode" "$src" "$dst"
  log "updated $dst"
  return 0
}

# --- packages ---------------------------------------------------------------
pkgs=(nginx certbot sqlite iptables-nft dnf-automatic)
missing=()
for p in "${pkgs[@]}"; do rpm -q "$p" >/dev/null 2>&1 || missing+=("$p"); done
if ((${#missing[@]})); then
  log "installing ${missing[*]}"
  dnf install -y -q "${missing[@]}"
fi

# --- service account and directories ----------------------------------------
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /opt/honeytrace --shell /sbin/nologin "$APP_USER"
  log "created user $APP_USER"
fi
install -d -m 0755 -o root -g root /opt/honeytrace /opt/honeytrace/releases
install -d -m 0750 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR"
install -d -m 0750 -o root -g "$APP_USER" "$ETC_DIR"
# One-time migration from the old ec2-user layout: hand the data to the service account.
if [[ -n "$(find "$DATA_DIR" -maxdepth 2 ! -user "$APP_USER" -print -quit)" ]]; then
  chown -R "$APP_USER:$APP_USER" "$DATA_DIR"
  chmod -R u+rwX,g+rX,o-rwx "$DATA_DIR"
  log "migrated ownership of $DATA_DIR to $APP_USER"
fi

# --- runtime config and secrets -----------------------------------------------
put 0640 "$HOST_DIR/config/honeytrace.env" "$ETC_DIR/honeytrace.env" && changed_units+=(honeytrace-api honeytrace-ingest) || true
chgrp "$APP_USER" "$ETC_DIR/honeytrace.env"

SECRETS="$ETC_DIR/secrets.env"
if [[ ! -f "$SECRETS" ]]; then
  if [[ -f /opt/honeytrace/.env ]]; then
    # Carry over the secrets from the old hand-made .env (only the keys the app reads).
    grep -E '^(GROQ_API_KEY|GROQ_MODEL|ABUSEIPDB_API_KEY|GREYNOISE_API_KEY|HONEYTRACE_API_KEY|HONEYTRACE_DASHBOARD_KEY|HONEYTRACE_ADMIN_IP|HONEYTRACE_IGNORE_IPS)=' /opt/honeytrace/.env > "$SECRETS" || true
    log "migrated secrets from /opt/honeytrace/.env to $SECRETS"
  else
    : > "$SECRETS"
  fi
fi
if ! grep -qE '^HONEYTRACE_API_KEY=.+' "$SECRETS"; then
  sed -i '/^HONEYTRACE_API_KEY=/d' "$SECRETS"
  echo "HONEYTRACE_API_KEY=$(openssl rand -hex 32)" >> "$SECRETS"
  log "generated HONEYTRACE_API_KEY (read it with: sudo grep HONEYTRACE_API_KEY $SECRETS)"
  changed_units+=(honeytrace-api)
fi
# Dev mode must never be on in production.
sed -i '/^HONEYTRACE_DEV_MODE=/d' "$SECRETS"
chown root:"$APP_USER" "$SECRETS"
chmod 0640 "$SECRETS"
# The app also auto-loads /opt/honeytrace/.env as a fallback; retire it so there's one source of truth.
if [[ -f /opt/honeytrace/.env ]]; then
  mv /opt/honeytrace/.env "/root/honeytrace-legacy.env.$(date +%s)"
  chmod 0600 /root/honeytrace-legacy.env.*
  log "moved legacy /opt/honeytrace/.env to /root"
fi

# --- systemd units -------------------------------------------------------------
for u in honeytrace-api.service honeytrace-ingest.service honeytrace-backup.service honeytrace-backup.timer honeytrace-firewall.service; do
  put 0644 "$HOST_DIR/systemd/$u" "/etc/systemd/system/$u" && changed_units+=("${u%.service}") || true
done
put 0644 "$HOST_DIR/systemd/sshd.service.d/honeytrace.conf" /etc/systemd/system/sshd.service.d/honeytrace.conf || true
put 0755 "$HOST_DIR/scripts/honeytrace-firewall" /usr/local/sbin/honeytrace-firewall && changed_units+=(honeytrace-firewall) || true
put 0700 "$HOST_DIR/scripts/honeytrace-backup" /usr/local/sbin/honeytrace-backup || true
systemctl daemon-reload

# --- firewall (replaces honeytrace-port-redirect + hand-saved iptables rules) -----
if systemctl list-unit-files honeytrace-port-redirect.service --no-legend | grep -q .; then
  systemctl disable --now honeytrace-port-redirect.service >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/honeytrace-port-redirect.service /usr/local/sbin/honeytrace-port-redirect
  systemctl daemon-reload
  log "retired honeytrace-port-redirect.service"
fi
systemctl enable honeytrace-firewall.service >/dev/null 2>&1
/usr/local/sbin/honeytrace-firewall apply
systemctl start honeytrace-firewall.service
# Keep the saved ruleset in sync so nothing stale comes back if iptables.service is ever enabled.
[[ -f /etc/sysconfig/iptables ]] && mv /etc/sysconfig/iptables "/etc/sysconfig/iptables.pre-honeytrace" || true

# --- old backup job --------------------------------------------------------------
rm -f /opt/honeytrace/backup.sh
systemctl enable --now honeytrace-backup.timer >/dev/null 2>&1

# --- nginx -----------------------------------------------------------------------
nginx_changed=0
install -d -m 0755 /etc/nginx/honeytrace
put 0644 "$HOST_DIR/nginx/security_headers.conf" /etc/nginx/honeytrace/security_headers.conf && nginx_changed=1 || true
put 0644 "$HOST_DIR/nginx/proxy_api.conf" /etc/nginx/honeytrace/proxy_api.conf && nginx_changed=1 || true
put 0644 "$HOST_DIR/nginx/00-default-deny.conf" /etc/nginx/conf.d/00-default-deny.conf && nginx_changed=1 || true
put 0644 "$HOST_DIR/nginx/honeytrace.conf" /etc/nginx/conf.d/honeytrace.conf && nginx_changed=1 || true
if [[ -f /etc/nginx/security_headers.conf ]]; then rm -f /etc/nginx/security_headers.conf; nginx_changed=1; fi
# Drop the stock catch-all server from nginx.conf; 00-default-deny.conf replaces it.
if grep -q 'root         /usr/share/nginx/html;' /etc/nginx/nginx.conf; then
  cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.pre-honeytrace
  python3 - <<'PY'
import re
p = "/etc/nginx/nginx.conf"
s = open(p).read()
start = s.find("    server {\n        listen       80;")
if start != -1:
    depth, i = 0, s.index("{", start)
    while True:
        if s[i] == "{": depth += 1
        elif s[i] == "}":
            depth -= 1
            if depth == 0: break
        i += 1
    s = s[:start] + s[i + 1:]
    open(p, "w").write(s)
PY
  nginx_changed=1
  log "removed stock default server from nginx.conf"
fi
put 0755 "$HOST_DIR/scripts/certbot-reload-nginx.sh" /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh || true
systemctl enable certbot-renew.timer >/dev/null 2>&1 || true
if ((nginx_changed)); then
  nginx -t
  systemctl reload nginx
  log "nginx reloaded"
fi

# --- SSH: only reachable over Tailscale --------------------------------------------
TS_IP="$(tailscale ip -4 2>/dev/null | head -1 || true)"
if [[ -n "$TS_IP" ]]; then
  tmp="$(mktemp)"
  sed "s/__TAILSCALE_IP__/${TS_IP}/" "$HOST_DIR/config/sshd-tailscale.conf" > "$tmp"
  if put 0600 "$tmp" /etc/ssh/sshd_config.d/10-honeytrace.conf; then
    rm -f /etc/ssh/sshd_config.d/tailscale.conf
    if sshd -t; then systemctl reload sshd; log "sshd reloaded"; else
      echo "sshd config test failed; reverting" >&2
      rm -f /etc/ssh/sshd_config.d/10-honeytrace.conf; exit 1
    fi
  fi
  rm -f "$tmp"
else
  log "WARNING: no Tailscale IP; leaving sshd untouched"
fi

# --- OS hardening ------------------------------------------------------------------
put 0644 "$HOST_DIR/config/sysctl-honeytrace.conf" /etc/sysctl.d/90-honeytrace.conf && sysctl -q --system || true
put 0644 "$HOST_DIR/config/journald-honeytrace.conf" /etc/systemd/journald.conf.d/honeytrace.conf && systemctl restart systemd-journald || true
put 0644 "$HOST_DIR/config/dnf-automatic.conf" /etc/dnf/automatic.conf || true
systemctl enable --now dnf-automatic.timer >/dev/null 2>&1

log "host converged"
