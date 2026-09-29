#!/usr/bin/env bash
# Codex OAuth merge: no secrets printed, active provider stays put, seat model is live.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

PLAN="$ROOT/config/tank-seats.json"
[[ -f "$PLAN" ]] || fail "missing tank-seats.json"
grep -q '"id": "codex-oauth"' "$PLAN" || fail "codex-oauth seat missing"
grep -q '"provider": "openai-codex"' "$PLAN" || fail "openai-codex provider missing"
grep -q '"model": "gpt-6-sol"' "$PLAN" || fail "codex-oauth must name live catalog slug gpt-6-sol"
if grep -q '"model": "gpt-5.4"' "$PLAN"; then
  fail "codex-oauth still names stale gpt-5.4"
fi
pass "tank-seats names live Codex slug"

python3 - "$ROOT/tank/codex_oauth.py" <<'PY' || fail "merge fixture"
import importlib.util
import json
import os
import sys
import tempfile
from pathlib import Path

src = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location("codex_oauth", src)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

source = {
    "version": 1,
    "active_provider": "xai-oauth",
    "providers": {
        "openai-codex": {
            "auth_mode": "chatgpt",
            "last_refresh": "2026-09-22T12:01:41Z",
            "tokens": {
                "access_token": "TEST_ACCESS_TOKEN_DO_NOT_LEAK",
                "refresh_token": "TEST_REFRESH_TOKEN_DO_NOT_LEAK",
            },
        },
        "xai-oauth": {"tokens": {"access_token": "SRC_XAI_SHOULD_NOT_OVERWRITE"}},
    },
    "credential_pool": {
        "openai-codex": [
            {
                "id": "pool-codex",
                "auth_type": "oauth",
                "access_token": "TEST_POOL_ACCESS_DO_NOT_LEAK",
                "refresh_token": "TEST_POOL_REFRESH_DO_NOT_LEAK",
                "base_url": "https://chatgpt.com/backend-api/codex",
            }
        ],
        "xai-oauth": [{"id": "src-xai"}],
    },
}
dest = {
    "version": 1,
    "active_provider": "xai-oauth",
    "providers": {},
    "credential_pool": {
        "copilot": [{"id": "keep-copilot"}],
        "deepseek": [{"id": "keep-deepseek"}],
        "xai-oauth": [{"id": "keep-xai", "access_token": "HOST_XAI_KEEP"}],
    },
}
merged = mod.merge_codex(source, dest)
assert merged["active_provider"] == "xai-oauth", merged["active_provider"]
defaulted = mod.merge_codex(source, dest, active_provider="openai-codex")
assert defaulted["active_provider"] == "openai-codex", defaulted["active_provider"]
assert defaulted["credential_pool"]["xai-oauth"][0]["id"] == "keep-xai"
assert "openai-codex" in merged["providers"]
assert merged["providers"]["openai-codex"]["tokens"]["access_token"] == "TEST_ACCESS_TOKEN_DO_NOT_LEAK"
assert merged["credential_pool"]["copilot"][0]["id"] == "keep-copilot"
assert merged["credential_pool"]["deepseek"][0]["id"] == "keep-deepseek"
assert merged["credential_pool"]["xai-oauth"][0]["id"] == "keep-xai"
assert merged["credential_pool"]["openai-codex"][0]["id"] == "pool-codex"
# source xai must not clobber host xai
assert merged["credential_pool"]["xai-oauth"][0].get("access_token") == "HOST_XAI_KEEP"

summary = json.dumps(mod.summarize(merged))
for leak in (
    "TEST_ACCESS_TOKEN_DO_NOT_LEAK",
    "TEST_REFRESH_TOKEN_DO_NOT_LEAK",
    "TEST_POOL_ACCESS_DO_NOT_LEAK",
    "HOST_XAI_KEEP",
    "SRC_XAI_SHOULD_NOT_OVERWRITE",
):
    assert leak not in summary, leak

td = Path(tempfile.mkdtemp())
src_path = td / "secrets.json"
dst_path = td / "auth.json"
src_path.write_text(json.dumps(source))
dst_path.write_text(json.dumps(dest))
report = mod.apply_host(src_path, dst_path, do_backup=True)
assert report["active_provider_unchanged"] is True
assert report["after"]["openai-codex"]["present"] is True
assert report["after"]["openai-codex"]["has_access"] is True
assert report["backup"]
dumped = json.dumps(report)
for leak in (
    "TEST_ACCESS_TOKEN_DO_NOT_LEAK",
    "TEST_REFRESH_TOKEN_DO_NOT_LEAK",
    "TEST_POOL_ACCESS_DO_NOT_LEAK",
    "HOST_XAI_KEEP",
):
    assert leak not in dumped, leak

# live catalog patch
cat = {
    "models": [
        {"id": "codex-oauth", "provider": "openai-codex", "model": "gpt-5.4"},
        {"id": "deepseek-flash", "model": "deepseek-flash"},
    ]
}
cat_path = td / "catalog.tisan.phase-two.json"
cat_path.write_text(json.dumps(cat))
assert mod.patch_catalog_model(cat_path, "gpt-6-sol") is True
patched = json.loads(cat_path.read_text())
assert patched["models"][0]["model"] == "gpt-6-sol"
assert patched["models"][1]["model"] == "deepseek-flash"
sample = '''model:
  # default: "leave-comment"
  default: "deepseek-v4-pro"
  provider: "deepseek"
  base_url: https://api.deepseek.com
other:
  provider: "keep-me"
'''
rewritten, changed = mod.set_hermes_config_defaults(sample)
assert changed is True
assert 'default: "gpt-6-sol"' in rewritten
assert 'provider: "openai-codex"' in rewritten
assert 'base_url: https://chatgpt.com/backend-api/codex' in rewritten
assert '# default: "leave-comment"' in rewritten
assert 'provider: "keep-me"' in rewritten
print("ok")
PY
pass "merge keeps xAI unless default is named; never prints tokens"

grep -A20 "^pick_seat" "$ROOT/bin/tervory" | grep -q 'provider="openai-codex"' || fail "pick_seat must default to Codex"
pass "tervory CLI defaults to Codex OAuth"
grep -q '"defaultSeat": "codex-oauth"' "$PLAN" || fail "tank-seats missing defaultSeat"
python3 - "$PLAN" <<'PY' || fail "codex first on tank faces"
import json, sys
plan=json.loads(open(sys.argv[1]).read())
for face in ("tisan","base","radix","tiger"):
    assert plan["faces"][face][0]=="codex-oauth", face
assert plan["faces"]["market-lab"][0].startswith("perplexity")
print("ok")
PY
pass "Codex is preferred Tank seat; Market Lab stays Perplexity"

echo "all tests passed"
