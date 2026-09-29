#!/usr/bin/env bash
# Boston owner desk PTY on localhost 8780. Does not start harvest ladder. Does not signal Tiger.
set -euo pipefail
SRC="${1:-/tmp/site-five-ops}"
[[ -f "$SRC/ops/boston/web-cli/pty-server.py" ]] || SRC="$SRC"
[[ -f "$SRC/ops/boston/web-cli/pty-server.py" ]] || { echo "need pty-server.py" >&2; exit 1; }
install -d -m 755 /srv/tervory/runtime/web-cli
install -m 755 "$SRC/ops/boston/web-cli/pty-server.py" /srv/tervory/runtime/web-cli/pty-server.py
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
install -d -m 755 "$UNIT_DIR"
install -m 644 "$SRC/ops/boston/web-cli/tervory-web-cli-pty.service" "$UNIT_DIR/tervory-web-cli-pty.service"
if [[ ! -s /srv/tervory/secrets/job_snapshot_token ]]; then
  echo "need /srv/tervory/secrets/job_snapshot_token" >&2
  exit 1
fi
systemctl --user daemon-reload
systemctl --user enable --now tervory-web-cli-pty.service
systemctl --user is-active tervory-web-cli-pty.service
echo "boston web-cli-pty on 127.0.0.1:8780 (Worker still needs an HTTPS edge)"
