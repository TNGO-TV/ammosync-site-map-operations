#!/usr/bin/env bash
# Face-required CLI tests. No live docker, no keys, no other faces.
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
cat >"$STUB/git" <<'EOF'
#!/usr/bin/env bash
echo "git $*"
exit 0
EOF
chmod +x "$STUB/docker" "$STUB/git"

run() {
  PATH="$STUB:$PATH" TERVORY_LOCAL=1 "$BIN" "$@"
}

out="$(run help 2>&1 || true)"
echo "$out" | grep -q "refuses all-five" || fail "help should say pull refuses all-five"
pass "help mentions refuse all-five"

if run pull >/tmp/tervory-test-pull.err 2>&1; then
  fail "pull without worker should die"
fi
grep -q "name a face" /tmp/tervory-test-pull.err || fail "pull without worker should name a face"
pass "pull without worker refused"

if run pull >/dev/null 2>&1; then
  fail "unexpected"
fi

if run jobs >/tmp/tervory-test-jobs.err 2>&1; then
  fail "jobs without worker should die"
fi
grep -q "name a face" /tmp/tervory-test-jobs.err || fail "jobs without worker should name a face"
pass "jobs without worker refused"

if run log >/tmp/tervory-test-log.err 2>&1; then
  fail "log without worker should die"
fi
grep -q "name a face" /tmp/tervory-test-log.err || fail "log without worker should name a face"
pass "log without worker refused"

if run pull not-a-face >/tmp/tervory-test-unknown.err 2>&1; then
  fail "unknown worker should die"
fi
grep -q "unknown worker" /tmp/tervory-test-unknown.err || fail "unknown worker message"
pass "unknown worker refused"

if run deploy tisan >/tmp/tervory-test-deploy.err 2>&1; then
  fail "deploy should refuse wrangler from stale ZA Tisan"
fi
grep -qi "refuse deploy" /tmp/tervory-test-deploy.err || fail "deploy refuse text"
pass "deploy tisan refused (live Worker lock)"

mkdir -p "$STUB/fake-tisan/.git"
# pull_one uses TISAN_ROOT which is a live path; we only assert the command does not loop workers.
# A missing git dir prints "no git at" and returns 0 — that is still one named face.
run pull tisan >/tmp/tervory-test-pull-tisan.out 2>&1 || fail "pull tisan should run"
grep -q "pull  tisan" /tmp/tervory-test-pull-tisan.out || grep -q "no git at" /tmp/tervory-test-pull-tisan.out \
  || fail "pull tisan should mention tisan only"
if grep -Eq "pull  (base|tiger|radix|market-lab)" /tmp/tervory-test-pull-tisan.out; then
  fail "pull tisan must not touch other faces"
fi
pass "pull tisan is one face"

if grep -n "hermes-base hermes-tiger hermes-radix hermes-market-lab" "$BIN" | grep -q tank; then
  fail "tank save must not broadcast login to other faces"
fi
if grep -A20 "^cmd_tank_save" "$BIN" | grep -q "put_auth_on"; then
  fail "tank save must not put_auth_on other faces"
fi
pass "tank save does not copy login across faces"

out="$(run help 2>&1 || true)"
echo "$out" | grep -q "computers" || fail "help should list computers"
pass "help lists computers"

if run computers spawn >/tmp/tervory-test-computers-spawn.err 2>&1; then
  fail "computers spawn should die"
fi
grep -q "refuse spawn" /tmp/tervory-test-computers-spawn.err || fail "computers spawn refuse text"
pass "computers spawn refused"

if grep -A20 "^cmd_pull" "$BIN" | grep -q 'for w in "${workers[@]}"'; then
  fail "cmd_pull still loops all workers"
fi
pass "cmd_pull no longer pulls all five"

echo "all tests passed"
