#!/usr/bin/env bash
#
# Install the ORCA ADE dispatcher as a persistent Linux user systemd service (v0.4.0).
# Ideal for a dedicated always-on dev box (e.g. Hetzner Ubuntu VPS running `orca serve`).
#
# Usage:
#   bash .orca/dispatcher/install-systemd.sh             # install and start
#   bash .orca/dispatcher/install-systemd.sh --status    # show unit status & recent logs
#   bash .orca/dispatcher/install-systemd.sh --uninstall # stop, disable, and remove unit
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT_NAME="$(basename "$REPO_ROOT" | tr -cs 'A-Za-z0-9._-' '-')"
UNIT_NAME="orca-dispatcher-${PROJECT_NAME}.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_PATH="$UNIT_DIR/$UNIT_NAME"
PYTHON_BIN="${PYTHON_BIN:-$(command -v python3)}"

case "${1:-install}" in
  --status)
    systemctl --user status "$UNIT_NAME" --no-pager || true
    echo "--- recent log ---"
    tail -n 25 "$SCRIPT_DIR/dispatcher.log" 2>/dev/null || true
    exit 0
    ;;
  --uninstall)
    systemctl --user disable --now "$UNIT_NAME" 2>/dev/null || true
    rm -f "$UNIT_PATH"
    systemctl --user daemon-reload
    echo "Removed $UNIT_NAME"
    exit 0
    ;;
  install)
    ;;
  *)
    echo "Usage: $0 [install | --status | --uninstall]" >&2
    exit 2
    ;;
esac

if [ -z "${PYTHON_BIN:-}" ]; then
  echo "python3 not found on PATH" >&2
  exit 1
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_PATH" <<EOF
[Unit]
Description=ORCA ADE Dispatcher (${PROJECT_NAME})
After=network-online.target

[Service]
Type=simple
WorkingDirectory=${REPO_ROOT}
Environment=PATH=${HOME}/.local/bin:${HOME}/.antigravity/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=${PYTHON_BIN} ${SCRIPT_DIR}/dispatch.py run
Restart=always
RestartSec=15

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now "$UNIT_NAME"
echo "Installed and started $UNIT_NAME"
echo "To keep running after SSH logout/reboot, ensure lingering is enabled once:"
echo "  sudo loginctl enable-linger $USER"
echo "Check status with: bash .orca/dispatcher/install-systemd.sh --status"
