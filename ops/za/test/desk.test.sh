#!/usr/bin/env bash
# VSCodium desk + laptop SSH config. No docker. No keys.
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
echo "$out" | grep -q "desk" || fail "help should list desk"
pass "help lists desk"

out="$(run desk 2>&1)" || fail "desk map should run"
echo "$out" | grep -q "SSH: za" || fail "desk names SSH: za"
echo "$out" | grep -q "/srv/tervory/workspaces/tisan" || fail "desk names Tisan folder"
echo "$out" | grep -q "cline-tisan" || fail "desk names Cline wrapper"
echo "$out" | grep -q "Do not take Idaho harvest" || fail "desk names harvest lock"
if echo "$out" | grep -qi "BEGIN OPENSSH"; then
  fail "desk must not print keys"
fi
pass "desk map is the VSCodium house"

if run desk spawn >/tmp/tervory-desk-spawn.err 2>&1; then
  fail "desk spawn must die"
fi
grep -q "usage: tervory desk" /tmp/tervory-desk-spawn.err || fail "desk spawn usage"
pass "desk spawn refused"

check="$(run desk check 2>&1)" || fail "desk check should run from a normal cwd"
echo "$check" | grep -q "desk check ok" || fail "desk check ok line: $check"
pass "desk check from normal cwd"

cfg="$ROOT/../laptop/ssh-config.example"
[[ -f "$cfg" ]] || cfg="$(cd "$ROOT/../.." && pwd)/ops/laptop/ssh-config.example"
[[ -f "$cfg" ]] || fail "missing ssh-config.example"
grep -q "^Host boston" "$cfg" || fail "ssh config Host boston"
grep -q "^Host za$" "$cfg" || fail "ssh config Host za"
grep -q "ProxyJump boston" "$cfg" || fail "ssh config za-hop ProxyJump"
grep -q "YOUR_LAPTOP_KEY" "$cfg" || fail "ssh config must use a placeholder key path"
if grep -q "BEGIN OPENSSH" "$cfg"; then
  fail "ssh config example must not contain a private key"
fi
if grep -qiE "DEEPSEEK|PERPLEXITY_API|AUTH_SECRET" "$cfg"; then
  fail "ssh config must not mention vendor secrets"
fi
pass "laptop ssh config is interface-only"

desk="$ROOT/operator-desk"
python3 - "$desk" <<'PY' || fail "workspace json"
import json, sys, pathlib
root = pathlib.Path(sys.argv[1])
tisan = json.loads((root / "za-tisan.code-workspace").read_text())
assert tisan["folders"][0]["path"] == "/srv/tervory/workspaces/tisan"
assert tisan["settings"]["files.exclude"]["**/hermes/data"] is True
assert "saoudrizwan.claude-dev" in tisan["extensions"]["recommendations"]
assert len(tisan["folders"]) == 1
skala = json.loads((root / "za-skala.code-workspace").read_text())
assert skala["folders"][0]["path"] == "/srv/tervory/skala"
assert "recommendations" not in skala.get("extensions", {})
ml = json.loads((root / "za-market-lab.code-workspace").read_text())
assert ml["folders"][0]["path"] == "/srv/tervory/workspaces/market-lab"
print("workspace json ok")
PY
pass "one-folder workspaces; Tisan hides hermes/data; Cline only on Tisan"

echo "all tests passed"
