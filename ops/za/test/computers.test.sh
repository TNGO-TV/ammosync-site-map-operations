#!/usr/bin/env bash
# Read-only Radix computers ledger. No spawn. No docker.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/tervory"
STUB="$(mktemp -d)"
trap 'rm -rf "$STUB"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

cat >"$STUB/docker" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
chmod +x "$STUB/docker"

run() {
  PATH="$STUB:$PATH" TERVORY_LOCAL=1 "$BIN" "$@"
}

out="$(run help 2>&1 || true)"
echo "$out" | grep -q "computers" || fail "help should list computers"
echo "$out" | grep -q "spawn is refused" || fail "help should say spawn is refused"
pass "help lists computers as read-only"

if run computers spawn >/tmp/tervory-computers-spawn.err 2>&1; then
  fail "computers spawn must die"
fi
grep -q "refuse spawn" /tmp/tervory-computers-spawn.err || fail "spawn refuse text"
pass "computers spawn refused"

if run computers start >/tmp/tervory-computers-start.err 2>&1; then
  fail "computers start must die"
fi
grep -q "refuse spawn" /tmp/tervory-computers-start.err || fail "start refuse text"
pass "computers start refused"

out="$(run computers 2>&1)" || fail "computers list should run"
echo "$out" | grep -q "boston-base" || fail "list boston-base"
echo "$out" | grep -q "live-harvest" || fail "list harvest status"
echo "$out" | grep -q "za-african-base" || fail "list african base ledger row"
echo "$out" | grep -q "not-spawned" || fail "african/euro stay not-spawned"
echo "$out" | grep -q "euro-tiger" || fail "list euro tiger ledger row"
echo "$out" | grep -q "Idaho owns" || fail "boston-base hold names Idaho"
echo "$out" | grep -qi "spawn is not this pass" || fail "banner says spawn is not this pass"
if echo "$out" | grep -qi "starting hermes"; then
  fail "list must not start boxes"
fi
pass "computers list is ledger-only"

echo "all tests passed"
