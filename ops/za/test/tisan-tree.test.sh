#!/usr/bin/env bash
# ZA Tisan tree swap notes. No docker. No keys. No live SSH.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/tervory"
NOTE="$ROOT/tisan/STALE-TREE-REMOVED.md"
SCORE="$ROOT/tisan/APP-SCOREBOARD.md"
IGNORE="$ROOT/tisan.clineignore"

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

[[ -f "$NOTE" ]] || fail "missing STALE-TREE-REMOVED.md"
grep -q "cursor/slim-app-0407" "$NOTE" || fail "note names slim-app branch"
grep -q "hermes/" "$NOTE" || fail "note preserves hermes"
grep -q "No wrangler deploy" "$NOTE" || fail "note keeps wrangler lock"
grep -q "tisan-mc-notes-2026-09-21-20260929T1726Z" "$NOTE" || fail "note names archive"
pass "stale-tree note records the swap"

grep -q "cursor/slim-app-0407" "$SCORE" || fail "scoreboard doc names slim-app"
grep -Fq "Do **not** wrangler-deploy from the archived tree" "$SCORE" || fail "scoreboard doc keeps archived-tree wrangler lock"
grep -q "a86f2cd4-cd63-487c-a1b1-dd73886e3224" "$SCORE" || fail "scoreboard doc names live Worker version"
if grep -q "still \`mc-notes-2026-09-21\`" "$SCORE"; then
  fail "scoreboard doc still claims mc-notes is the live checkout"
fi
pass "scoreboard doc matches the GitHub checkout"

grep -q "hermes/" "$IGNORE" || fail "clineignore must hide hermes"
grep -q "hermes/data/" "$IGNORE" || fail "clineignore must hide hermes/data"
pass "clineignore still hides the closed box"

STUB="$(mktemp -d)"
trap 'rm -rf "$STUB"' EXIT
cat >"$STUB/docker" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
chmod +x "$STUB/docker"
if PATH="$STUB:$PATH" TERVORY_LOCAL=1 "$BIN" deploy tisan >/tmp/tisan-tree-deploy.err 2>&1; then
  fail "deploy tisan must still die"
fi
grep -qi "refuse deploy" /tmp/tisan-tree-deploy.err || fail "deploy refuse text"
grep -qi "wrangler" /tmp/tisan-tree-deploy.err || fail "deploy names wrangler"
pass "deploy tisan still refused after the tree swap"

echo "all tests passed"
