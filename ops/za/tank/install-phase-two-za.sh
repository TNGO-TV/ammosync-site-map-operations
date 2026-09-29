#!/usr/bin/env bash
# Install phase-two wiring on ZA. Run on the box. No paid probe. No Tiger signal.
set -euo pipefail

RADIX=/srv/tervory/workspaces/radix
SRC="${1:-/tmp/phase-two-ops}"
[[ -d "$SRC/ops/za" ]] || { echo "need unpacked ops at $SRC/ops/za" >&2; exit 1; }

install -d -m 755 "$RADIX/bin" "$RADIX/config" "$RADIX/lib/cli" "$RADIX/runtime"
install -m 755 "$SRC/ops/za/bin/tervory" "$RADIX/bin/tervory"
install -m 755 "$SRC/ops/za/bin/deerflow-market-lab" "$RADIX/bin/deerflow-market-lab"
install -m 644 "$SRC/ops/za/lib/cli/core.js" "$RADIX/lib/cli/core.js"
install -m 644 "$SRC/ops/za/config/tank-seats.json" "$RADIX/config/tank-seats.json"
install -m 644 "$SRC/ops/za/radix/computers.json" "$RADIX/runtime/computers.json"
install -d -m 755 /srv/tervory/workspaces/market-lab
install -d -m 700 /srv/tervory/runtime/deerflow-market-lab
install -m 644 "$SRC/ops/za/deerflow/config.yaml" /srv/tervory/runtime/deerflow-market-lab/config.yaml.template

python3 "$SRC/ops/za/tank/apply-phase-two-catalogs.py"

python3 - <<'PY'
import json
from pathlib import Path
plan=json.loads(Path('/srv/tervory/workspaces/radix/config/tank-seats.json').read_text())
cli=Path('/srv/tervory/workspaces/radix/config/tervory-cli.json')
c=json.loads(cli.read_text())
seats=[]
for s in plan['seats']:
    seats.append({
        'id': s['id'],
        'provider': s['provider'],
        'model': s['model'],
        'enabled': True,
        'workers': [face for face, ids in plan['faces'].items() if s['id'] in ids],
    })
c['tank']={
    'auto': {'enabled': False, 'note': plan['auto']['note']},
    'defaultSeat': plan.get('defaultSeat') or 'codex-oauth',
    'seats': seats,
    'routes': {},
    'failover': plan['faces'],
}
cli.write_text(json.dumps(c, indent=2)+'\n')
print('rewrote', cli)
PY

# Point live Tisan runner at the writable catalog + failover overlay.
python3 - <<'PY'
from pathlib import Path
env=Path('/srv/tervory/runtime/tank/runner.tisan.7a09b87.env')
text=env.read_text()
text=text.replace(
    'TERVORY_TANK_CATALOG=/srv/tervory/releases/tank-runner/a8596f8-ordinary-files-candidate/config/tank.json',
    'TERVORY_TANK_CATALOG=/srv/tervory/runtime/tank/catalog.tisan.phase-two.json',
)
env.write_text(text)
print('tisan catalog env pointed at writable phase-two catalog')
adapter=Path('/srv/tervory/runtime/tank/adapter.tisan.a8596f8.json')
import json
a=json.loads(adapter.read_text())
a['catalog']='/srv/tervory/runtime/tank/catalog.tisan.phase-two.json'
adapter.write_text(json.dumps(a, indent=2)+'\n')
print('tisan adapter catalog updated')
PY

overlay=/srv/tervory/runtime/tank/phase-two-overlay/lib/tank/runner.py
for unit in tisan market-lab radix base; do
  d="$HOME/.config/systemd/user/tervory-mission-tank-${unit}.service.d"
  mkdir -p "$d"
  cat >"$d/40-phase-two-failover.conf" <<'EOF'
[Service]
Environment=TANK_RUNNER_PY=/srv/tervory/runtime/tank/phase-two-overlay/lib/tank/runner.py
EOF
done
systemctl --user daemon-reload

install -d -m 775 /srv/tervory/runtime/notes
for f in PHASE-TWO-2026-09-29.md BASE-5PLUS5-SCHOOL-2026-09-29.md LAPTOP-INTERFACE-2026-09-29.md TANK-MODELS-RECOMMEND-2026-09-29.md OPERATOR-SPINE-2026-09-29.md SKALA.md; do
  if [[ -f "$SRC/docs/$f" ]]; then
    install -m 644 "$SRC/docs/$f" "/srv/tervory/runtime/notes/$f"
  fi
done

echo "phase-two files installed (tanks not restarted yet)"
