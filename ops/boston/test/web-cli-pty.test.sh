#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }
SRC="$ROOT/web-cli/pty-server.py"
grep -q 'real bash on Boston' "$SRC" || fail "Boston PTY must name Boston"
grep -q 'tervory-engine' "$SRC" || fail "Boston default cwd is Base"
grep -q 'shot-bonus-main-deploy-boston-20260926' "$SRC" || fail "Shot Bonus stays on Boston"
if grep -q 'this shell lives on ZA' "$SRC"; then
  fail "Boston PTY must not fake ZA"
fi
if grep -q 'workspaces / tisan' "$SRC" || grep -q 'workspaces/tisan' "$SRC"; then
  fail "Boston PTY must not fall back to Tisan"
fi
if grep -qiE 'BEGIN OPENSSH|sk-|eyJ' "$SRC"; then
  fail "PTY must not contain secrets"
fi
pass "Boston desk PTY is a Boston rebuild"
echo "all tests passed"
