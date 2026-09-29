#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/cline-tisan"
STUB="$(mktemp -d)"
trap 'rm -rf "$STUB"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

mkdir -p "$STUB/tisan" "$STUB/data" "$STUB/bin"
cat >"$STUB/bin/cline" <<'EOF'
#!/usr/bin/env bash
printf 'CLINE_ARGS:%s\n' "$*"
exit 0
EOF
chmod +x "$STUB/bin/cline" "$BIN"

export TERVORY_CLINE="$STUB/bin/cline"
export TERVORY_TISAN_ROOT="$STUB/tisan"
export TERVORY_CLINE_TISAN_DATA="$STUB/data"

out="$("$BIN" --version)"
echo "$out" | grep -q -- "--cwd $STUB/tisan" || fail "must force Tisan cwd: $out"
echo "$out" | grep -q -- "--config $STUB/data" || fail "must force Tisan config: $out"
echo "$out" | grep -q -- "--data-dir $STUB/data/data" || fail "must force Tisan data-dir: $out"
echo "$out" | grep -q -- "-P deepseek" || fail "must pin DeepSeek: $out"
pass "wrapper pins cwd, config, data-dir, DeepSeek"

if "$BIN" --cwd /srv/tervory/workspaces/tisan/hermes/data >/tmp/cline-tisan-hermes.err 2>&1; then
  fail "must refuse hermes/data cwd override"
fi
grep -q "refuse" /tmp/cline-tisan-hermes.err || fail "refuse text for hermes/data"
pass "refuses hermes/data"

if "$BIN" /srv/tervory/workspaces/radix >/tmp/cline-tisan-radix.err 2>&1; then
  fail "must refuse radix path"
fi
grep -q "refuse" /tmp/cline-tisan-radix.err || fail "refuse text for radix"
pass "refuses other-face path"

echo "all tests passed"
