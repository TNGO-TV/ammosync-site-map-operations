#!/usr/bin/env bash
# Install instruct puller on ZA. Does not start exited Hermes. Does not signal Tiger.
set -euo pipefail
SRC="${1:-/tmp/site-five-ops}"
[[ -f "$SRC/ops/za/instruct/puller.py" ]] || { echo "need $SRC/ops/za/instruct/puller.py" >&2; exit 1; }
install -d -m 755 /srv/tervory/runtime/instruct
install -m 755 "$SRC/ops/za/instruct/puller.py" /srv/tervory/runtime/instruct/puller.py
install -m 755 "$SRC/ops/za/instruct/merge_face_auth.py" /srv/tervory/runtime/instruct/merge_face_auth.py
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
install -d -m 755 "$UNIT_DIR"
install -m 644 "$SRC/ops/za/instruct/tervory-instruct-puller.service" "$UNIT_DIR/tervory-instruct-puller.service"
if [[ ! -s /srv/tervory/secrets/hermes_bridge_token ]]; then
  echo "need /srv/tervory/secrets/hermes_bridge_token (mode 600)" >&2
  exit 1
fi
chmod 600 /srv/tervory/secrets/hermes_bridge_token
python3 /srv/tervory/runtime/instruct/merge_face_auth.py
systemctl --user daemon-reload
systemctl --user enable --now tervory-instruct-puller.service
systemctl --user is-active tervory-instruct-puller.service
echo "instruct puller installed"
