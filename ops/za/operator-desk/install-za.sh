#!/usr/bin/env bash
# Copy operator-desk files onto ZA. Run on the box. No spawn. No wrangler.
set -euo pipefail
SRC="${1:-}"
[[ -n "$SRC" && -d "$SRC" ]] || { echo "usage: install-za.sh <ops/za/operator-desk dir>" >&2; exit 1; }
DEST=/srv/tervory/runtime/operator-desk
install -d -m 755 "$DEST"
install -m 644 "$SRC/za-tisan.code-workspace" "$DEST/za-tisan.code-workspace"
install -m 644 "$SRC/za-site.code-workspace" "$DEST/za-site.code-workspace"
install -m 644 "$SRC/za-skala.code-workspace" "$DEST/za-skala.code-workspace"
install -m 644 "$SRC/za-market-lab.code-workspace" "$DEST/za-market-lab.code-workspace"
install -m 644 "$SRC/SITE.md" "$DEST/SITE.md"
install -m 644 "$SRC/README.md" "$DEST/README.md"
if [[ -f "$SRC/../../laptop/ssh-config.example" ]]; then
  install -m 644 "$SRC/../../laptop/ssh-config.example" "$DEST/ssh-config.example"
fi
echo "installed $DEST"
