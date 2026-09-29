#!/usr/bin/env bash
# Merge ChatGPT Codex OAuth onto host Hermes. Run on ZA. No paid probe. No Tiger signal.
set -euo pipefail

SRC="${1:-/tmp/codex-oauth-ops}"
[[ -f "$SRC/ops/za/tank/codex_oauth.py" ]] || { echo "need unpacked ops at $SRC/ops/za/tank/codex_oauth.py" >&2; exit 1; }

install -d -m 755 /srv/tervory/workspaces/radix/config
if [[ -f "$SRC/ops/za/config/tank-seats.json" ]]; then
  install -m 644 "$SRC/ops/za/config/tank-seats.json" /srv/tervory/workspaces/radix/config/tank-seats.json
fi

python3 "$SRC/ops/za/tank/codex_oauth.py" --catalog --patch-live-catalogs --set-default --config /home/ammosync/.hermes/config.yaml

# Running Hermes boxes only. Do not start exited containers.
for box in hermes-tisan hermes-tiger; do
  if docker inspect -f '{{.State.Running}}' "$box" 2>/dev/null | grep -qx true; then
    docker exec "$box" python3 -c 'import json; p="/root/.hermes/auth.json"; d=json.load(open(p)); d["active_provider"]="openai-codex"; open(p,"w").write(json.dumps(d, indent=2)+"\n")'
    echo "defaulted $box active_provider openai-codex"
  fi
done

echo "codex-oauth is the default (no completion, AUTO still off, Market Lab still Perplexity)"
