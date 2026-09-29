#!/usr/bin/env bash
# Install owner-desk PTY sidecar + Caddy route. Run on ZA as ammosync.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST=/srv/tervory/runtime/web-cli
CADDY=/srv/ammosync/runtime/migration-20260908/backend-https/config/Caddyfile.auto-https
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

install -d -m 755 "$DEST/bin"
install -m 755 "$SRC/pty-server.py" "$DEST/pty-server.py"
install -m 755 "$SRC/bin/desk-plugin" "$DEST/bin/desk-plugin"
install -m 644 "$SRC/tervory-web-cli-pty.service" "$UNIT_DIR/tervory-web-cli-pty.service"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
bak="$CADDY.bak-pre-web-cli-pty-$stamp"
cp -a "$CADDY" "$bak"
install -m 600 "$SRC/Caddyfile.auto-https" "$CADDY"
if ! /usr/local/libexec/ammosync-caddy validate --config "$CADDY" --adapter caddyfile; then
  cp -a "$bak" "$CADDY"
  echo "caddy validate failed; restored $bak" >&2
  exit 1
fi

systemctl --user daemon-reload
systemctl --user enable --now tervory-web-cli-pty.service
systemctl --user reload ammosync-tervory-https.service

curl -fsS --max-time 3 http://127.0.0.1:8780/health
echo
systemctl --user is-active tervory-web-cli-pty.service
systemctl --user is-active ammosync-tervory-https.service
echo "web-cli-pty installed"
