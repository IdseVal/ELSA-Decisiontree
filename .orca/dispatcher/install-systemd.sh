#!/usr/bin/env bash
#
# Install the ORCA ADE dispatcher as a persistent Linux user systemd service (v0.4.1).
# Ideal for a dedicated always-on dev box (e.g. Hetzner Ubuntu VPS running `orca serve`).
#
# Usage:
#   bash .orca/dispatcher/install-systemd.sh [--machine-id drecserver]
#   bash .orca/dispatcher/install-systemd.sh --status
#   bash .orca/dispatcher/install-systemd.sh --uninstall
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT_NAME="$(basename "$REPO_ROOT" | tr -cs 'A-Za-z0-9._-' '-' | sed 's/-$//')"
UNIT_NAME="orca-dispatcher-${PROJECT_NAME}.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_PATH="$UNIT_DIR/$UNIT_NAME"
PYTHON_BIN="${PYTHON_BIN:-$(command -v python3)}"
MACHINE_ID="${ORCA_MACHINE_ID:-$(hostname | tr '[:upper:]' '[:lower:]')}"
ACTION="install"

while [ $# -gt 0 ]; do
  case "$1" in
    --status) ACTION="status"; shift ;;
    --uninstall) ACTION="uninstall"; shift ;;
    --machine-id) MACHINE_ID="$2"; shift 2 ;;
    install) ACTION="install"; shift ;;
    *) echo "Usage: $0 [install [--machine-id <id>] | --status | --uninstall]" >&2; exit 2 ;;
  esac
done

case "$ACTION" in
  status)
    systemctl --user status "$UNIT_NAME" --no-pager || true
    echo "--- recent log ---"
    tail -n 25 "$SCRIPT_DIR/dispatcher.log" 2>/dev/null || true
    exit 0
    ;;
  uninstall)
    systemctl --user disable --now "$UNIT_NAME" 2>/dev/null || true
    rm -f "$UNIT_PATH"
    systemctl --user daemon-reload
    echo "Removed $UNIT_NAME"
    exit 0
    ;;
esac

if [ -z "${PYTHON_BIN:-}" ]; then
  echo "python3 not found on PATH" >&2
  exit 1
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_PATH" <<EOF
[Unit]
Description=ORCA ADE Dispatcher (${PROJECT_NAME}, machine=${MACHINE_ID})
After=network-online.target

[Service]
Type=simple
KillMode=process
WorkingDirectory=${REPO_ROOT}
Environment=ORCA_MACHINE_ID=${MACHINE_ID}
Environment=PATH=${HOME}/.local/bin:${HOME}/.antigravity/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=${PYTHON_BIN} ${SCRIPT_DIR}/dispatch.py run
Restart=always
RestartSec=15

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now "$UNIT_NAME"
echo "Installed and started $UNIT_NAME (ORCA_MACHINE_ID=${MACHINE_ID})"
echo "To keep running after SSH logout/reboot, ensure lingering is enabled once:"
echo "  sudo loginctl enable-linger $USER"
echo "Check status with: bash .orca/dispatcher/install-systemd.sh --status"
