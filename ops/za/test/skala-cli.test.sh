#!/usr/bin/env bash
# Skala naming tests for operator CLI. No docker, no keys.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

grep -q "Skala → Teach" "$ROOT/bin/tervory" || fail "tervory CLI must name Skala"
grep -qv "Library → Teach" "$ROOT/bin/tervory" || fail "tervory CLI still says Library → Teach"
pass "tervory CLI isolation line is Skala"

grep -q "base + \\['skala'" "$ROOT/lib/cli/skills.js" || fail "teach revision path must be skala"
grep -q "revisionPath: \`\${worker.home}/skala/" "$ROOT/lib/cli/skills.js" || fail "receipt revisionPath must be skala"
if grep -q "skills-library" "$ROOT/lib/cli/skills.js"; then
  fail "skills.js still mentions skills-library"
fi
pass "teach installer writes hermes/data/skala"

grep -q "connection:'skala'" "$ROOT/lib/cli/connection-status.js" || fail "connection id must be skala"
if grep -q "skills-library" "$ROOT/lib/cli/connection-status.js"; then
  fail "connection-status still uses skills-library"
fi
pass "CLI connection id is skala"

echo "all tests passed"
