#!/usr/bin/env bash
# DeerFlow wrapper isolation. No live clone required.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/deerflow-market-lab"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

chmod +x "$BIN"

if TERVORY_DEERFLOW_ROOT=/srv/tervory/workspaces/tisan "$BIN" status >/tmp/df-tisan.err 2>&1; then
  fail "must refuse Tisan tree"
fi
grep -q "refuse other-face" /tmp/df-tisan.err || fail "refuse text for Tisan"
pass "refuses Tisan tree"

if TERVORY_DEERFLOW_ROOT=/tmp/not-deerflow "$BIN" status >/tmp/df-missing.err 2>&1; then
  fail "must die when not cloned"
fi
grep -q "not cloned" /tmp/df-missing.err || fail "missing clone message"
pass "dies when not cloned"

echo "all tests passed"
