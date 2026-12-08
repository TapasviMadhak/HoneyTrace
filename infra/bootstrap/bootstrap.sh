#!/usr/bin/env bash
# Run as root from an SSM Session Manager shell on the HoneyTrace instance.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this bootstrap script as root (for example: sudo ./bootstrap.sh)." >&2
  exit 1
fi

run_stage() {
  local name="$1"
  local script="$2"
  echo
  echo "========== ${name} =========="
  "${SCRIPT_DIR}/${script}"
}

run_stage "1/4 Installing Cowrie as the dedicated cowrie user" "install_cowrie.sh"
run_stage "2/4 Applying the host and Cowrie stealth persona" "stealth_persona.sh"
run_stage "3/4 Building Cowrie's emulated bait filesystem" "configure_bait_files.sh"
run_stage "4/4 Installing and starting the Cowrie systemd service" "install_systemd.sh"

echo
echo "========== Cowrie bootstrap complete =========="
echo "Next: setup_tailscale.sh + tailscale up, then deploy a release (infra/host/install.sh"
echo "installs the port-22 redirect, firewall, nginx and the HoneyTrace services)."
systemctl status cowrie --no-pager
echo
echo "Cowrie listener on TCP 2222:"
ss -tlnp | grep -E '[:.]2222[[:space:]]' || {
  echo "Cowrie is not listening on TCP 2222." >&2
  exit 1
}
