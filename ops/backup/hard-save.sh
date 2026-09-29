#!/usr/bin/env bash
# Hard-save Tervory trees on this box. Does not start harvest. Does not signal Tiger.
# Does not print secret values. Secrets dir mode 0700.
set -euo pipefail
export LC_ALL=C
STAMP="${HARD_SAVE_STAMP:-2026-09-29-23}"
BOX="${HARD_SAVE_BOX:-$(hostname -s)}"
ROOT="/srv/tervory/backups/hard-save-${STAMP}-${BOX}"
install -d -m 700 "$ROOT"
install -d -m 755 "$ROOT/source" "$ROOT/manifest"
install -d -m 700 "$ROOT/secrets"

rsync_ex=(
  --exclude node_modules
  --exclude .cache
  --exclude models_dev_cache.json
  --exclude '*.pma'
  --exclude '**/lazy-packages/**'
  --exclude '**/hermes/data/**'
  --exclude 'hermes/data'
  --exclude '**/hermes/data'
)

copy_tree() {
  local src="$1" dest="$2"
  [[ -e "$src" ]] || return 0
  install -d -m 755 "$(dirname "$dest")"
  rsync -a --ignore-missing-args "${rsync_ex[@]}" "$src" "$dest" || true
}

if [[ -d /srv/tervory/workspaces ]]; then
  copy_tree /srv/tervory/workspaces/ "$ROOT/source/workspaces/"
fi
if [[ -d /srv/ammosync/workspaces/tervory-engine ]]; then
  copy_tree /srv/ammosync/workspaces/tervory-engine/ "$ROOT/source/tervory-engine/"
fi
for piece in notes scorecards web-cli instruct operator-desk tank-adapter; do
  if [[ -e /srv/tervory/runtime/$piece ]]; then
    copy_tree "/srv/tervory/runtime/$piece" "$ROOT/source/runtime/$piece"
  fi
done
if [[ -d /srv/tervory/skala ]]; then
  copy_tree /srv/tervory/skala/ "$ROOT/source/skala/"
fi
if [[ -d /srv/tervory/runtime/market-lab-ingest ]]; then
  copy_tree /srv/tervory/runtime/market-lab-ingest/ "$ROOT/source/runtime/market-lab-ingest/"
fi

# Hermes homes as tars (mode 600). Never echo contents.
install -d -m 700 "$ROOT/source/learning-hermes"
while IFS= read -r home; do
  [[ -d "$home" ]] || continue
  name=$(echo "$home" | sed 's#/#_#g')
  if tar -C "$(dirname "$home")" --exclude=models_dev_cache.json --exclude=cache --exclude=lazy-packages \
    -czf "$ROOT/source/learning-hermes/${name}.tgz" "$(basename "$home")" 2>/dev/null; then
    chmod 600 "$ROOT/source/learning-hermes/${name}.tgz"
    echo "hermes_tar_ok $home" >> "$ROOT/manifest/hermes-tars.txt"
  else
    echo "hermes_tar_skip $home" >> "$ROOT/manifest/hermes-tars.txt"
    rm -f "$ROOT/source/learning-hermes/${name}.tgz"
  fi
done <<'HOMES'
/srv/tervory/workspaces/tisan/hermes/data
/srv/tervory/workspaces/radix/hermes/data
/srv/tervory/workspaces/tervory-tiger/hermes/data
/srv/tervory/hermes/market-lab/data
/srv/ammosync/workspaces/tervory-engine/hermes/data
HOMES

if docker inspect -f '{{.State.Running}}' hermes-tisan 2>/dev/null | grep -q true; then
  set +e
  docker exec hermes-tisan tar -C /opt/data --exclude=models_dev_cache.json --exclude=cache --exclude=lazy-packages --exclude='*.sock' -czf - . \
    > "$ROOT/source/learning-hermes/hermes-tisan-optdata.tgz"
  tar_rc=$?
  set -e
  if [[ -s "$ROOT/source/learning-hermes/hermes-tisan-optdata.tgz" ]]; then
    chmod 600 "$ROOT/source/learning-hermes/hermes-tisan-optdata.tgz"
    echo "hermes_tar_ok docker:hermes-tisan:/opt/data rc=$tar_rc" >> "$ROOT/manifest/hermes-tars.txt"
  else
    echo "hermes_tar_skip docker:hermes-tisan rc=$tar_rc" >> "$ROOT/manifest/hermes-tars.txt"
  fi
fi

if [[ -d /srv/tervory/secrets ]]; then
  rsync -a /srv/tervory/secrets/ "$ROOT/secrets/"
  chmod -R go-rwx "$ROOT/secrets"
  find "$ROOT/secrets" -type f -printf '%m %s %P\n' | sort > "$ROOT/manifest/secrets-names-sizes.txt"
fi

{
  echo "box=$BOX"
  echo "stamp=$STAMP"
  echo "host=$(hostname)"
  echo "when=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "harvest_boston=$(systemctl --user is-active tervory-base-search.service 2>/dev/null || echo unknown)"
  du -sh "$ROOT/source" "$ROOT/secrets" 2>/dev/null | awk '{print $2,$1}'
} > "$ROOT/manifest/summary.txt"
find "$ROOT/source" -printf '%s %p\n' | sort -n | tail -n 40 > "$ROOT/manifest/largest.txt"
echo "HARD_SAVE $ROOT"
cat "$ROOT/manifest/summary.txt"
