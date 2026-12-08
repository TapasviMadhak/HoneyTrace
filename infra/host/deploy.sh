#!/usr/bin/env bash
# Activate an unpacked HoneyTrace release. Called by the honeytrace-deploy SSM document:
#   /opt/honeytrace/releases/<sha>/infra/host/deploy.sh <sha>
#
# 1. converge host config (install.sh)   2. point /opt/honeytrace/current at the release
# 3. restart the services                 4. health-check, and roll back to the previous release on failure
set -euo pipefail

SHA="$1"
RELEASES=/opt/honeytrace/releases
NEW="$RELEASES/$SHA"
CURRENT=/opt/honeytrace/current

[[ -x "$NEW/bin/honeytrace-api" && -x "$NEW/bin/honeytrace-ingest" && -f "$NEW/dashboard/index.html" ]] || {
  echo "release $SHA is incomplete" >&2; exit 1; }

PREV="$(readlink -f "$CURRENT" 2>/dev/null || true)"

"$NEW/infra/host/install.sh"

switch_to() {
  ln -sfn "$1" "$CURRENT.tmp"
  mv -Tf "$CURRENT.tmp" "$CURRENT"
}

healthy() {
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 2 http://127.0.0.1:8080/healthz >/dev/null 2>&1 \
       && systemctl is-active --quiet honeytrace-ingest; then
      return 0
    fi
    sleep 1
  done
  return 1
}

switch_to "$NEW"
systemctl enable honeytrace-api honeytrace-ingest >/dev/null 2>&1
systemctl restart honeytrace-api honeytrace-ingest

if healthy; then
  echo "deployed $SHA"
else
  echo "release $SHA failed its health check" >&2
  journalctl -u honeytrace-api -u honeytrace-ingest -n 40 --no-pager >&2 || true
  if [[ -n "$PREV" && -d "$PREV" && "$PREV" != "$NEW" ]]; then
    echo "rolling back to $(basename "$PREV")" >&2
    switch_to "$PREV"
    systemctl restart honeytrace-api honeytrace-ingest
  fi
  exit 1
fi

# The public site must answer through nginx too.
curl -fsS --max-time 5 --resolve honeytrace.tapasvimadhak.works:443:127.0.0.1 \
  https://honeytrace.tapasvimadhak.works/healthz >/dev/null || echo "WARNING: nginx check failed" >&2

# Keep the five newest releases.
ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +6 | while read -r old; do
  [[ "$(readlink -f "$old")" == "$(readlink -f "$CURRENT")" ]] || rm -rf -- "$old"
done
