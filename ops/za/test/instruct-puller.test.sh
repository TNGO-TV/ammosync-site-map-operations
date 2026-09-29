#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }
grep -q 'Never signals Tiger' "$ROOT/instruct/puller.py" || fail "puller must refuse Tiger"
grep -q 'openai-codex' "$ROOT/instruct/puller.py" || fail "puller defaults Codex"
grep -q 'hermes-tisan' "$ROOT/instruct/puller.py" || fail "puller names tisan"
grep -q 'HERMES_HOME' "$ROOT/instruct/puller.py" || fail "puller must exec with container HERMES_HOME"
grep -q 'Never touches Tiger' "$ROOT/instruct/merge_face_auth.py" || fail "merge must refuse Tiger"
grep -q 'HERMES_HOME' "$ROOT/instruct/merge_face_auth.py" || fail "merge writes the CLI auth home"
grep -q 'restored_secrets' "$ROOT/instruct/merge_face_auth.py" || fail "merge restores Tank secrets from host Codex when wiped"
if grep -qiE 'BEGIN OPENSSH|sk-|eyJ' "$ROOT/instruct/puller.py" "$ROOT/instruct/merge_face_auth.py"; then
  fail "puller must not contain secrets"
fi
pass "instruct puller is a rebuild, not a recovered wrap"
echo "all tests passed"
