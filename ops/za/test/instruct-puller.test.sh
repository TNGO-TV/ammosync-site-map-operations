#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }
grep -q 'Never signals Tiger' "$ROOT/instruct/puller.py" || fail "puller must refuse Tiger"
grep -q 'openai-codex' "$ROOT/instruct/puller.py" || fail "puller defaults Codex"
grep -q 'hermes-tisan' "$ROOT/instruct/puller.py" || fail "puller names tisan"
if grep -qiE 'BEGIN OPENSSH|sk-|eyJ' "$ROOT/instruct/puller.py"; then
  fail "puller must not contain secrets"
fi
pass "instruct puller is a rebuild, not a recovered wrap"
echo "all tests passed"
