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
grep -q "desk site" "$BIN" || fail "help should mention desk site"
pass "help lists desk"

out="$(run desk 2>&1)" || fail "desk map should run"
echo "$out" | grep -q "SSH: za" || fail "desk names SSH: za"
echo "$out" | grep -q "ammosync-za" || fail "desk names ammosync-za"
echo "$out" | grep -q "za-site.code-workspace" || fail "desk names site workspace"
echo "$out" | grep -q "/srv/tervory/workspaces/tisan" || fail "desk names Tisan folder"
echo "$out" | grep -q "cline-tisan" || fail "desk names Cline wrapper"
echo "$out" | grep -q "Do not take Idaho harvest" || fail "desk names harvest lock"
if echo "$out" | grep -qi "BEGIN OPENSSH"; then
  fail "desk must not print keys"
fi
pass "desk map is the VSCodium house"

site="$(run desk site 2>&1)" || fail "desk site should run"
echo "$site" | grep -q "za-site.code-workspace" || fail "desk site names workspace"
echo "$site" | grep -q "ammosync-za" || fail "desk site names ammosync-za"
echo "$site" | grep -q "wrangler" || fail "desk site keeps wrangler lock"
if echo "$site" | grep -qi "BEGIN OPENSSH"; then
  fail "desk site must not print keys"
fi
pass "desk site is the VSCodium tervory.com path"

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
grep -qE "^Host boston( |$)" "$cfg" || fail "ssh config Host boston"
grep -qE "^Host za( |$)" "$cfg" || fail "ssh config Host za"
grep -q "ammosync-za" "$cfg" || fail "ssh config aliases ammosync-za"
grep -q "ammosync-boston" "$cfg" || fail "ssh config aliases ammosync-boston"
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
assert tisan["settings"]["files.exclude"]["**/hermes"] is True
assert tisan["settings"]["files.exclude"]["**/hermes/data"] is True
assert "saoudrizwan.claude-dev" in tisan["extensions"]["recommendations"]
assert len(tisan["folders"]) == 1
site = json.loads((root / "za-site.code-workspace").read_text())
assert site["folders"][0]["name"] == "tervory.com"
assert site["folders"][0]["path"] == "/srv/tervory/workspaces/tisan"
assert site["settings"]["files.exclude"]["**/hermes"] is True
assert site["settings"]["terminal.integrated.cwd"] == "/srv/tervory/workspaces/tisan"
assert len(site["folders"]) == 1
skala = json.loads((root / "za-skala.code-workspace").read_text())
assert skala["folders"][0]["path"] == "/srv/tervory/skala"
assert "recommendations" not in skala.get("extensions", {})
ml = json.loads((root / "za-market-lab.code-workspace").read_text())
assert ml["folders"][0]["path"] == "/srv/tervory/workspaces/market-lab"
print("workspace json ok")
PY
pass "one-folder workspaces; site+Tisan hide hermes; Cline only on Tisan"


echo "all tests passed"
