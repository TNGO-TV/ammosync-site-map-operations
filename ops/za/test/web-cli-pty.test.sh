#!/usr/bin/env bash
# Owner desk PTY sidecar. No secrets printed. No docker.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/web-cli"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

[[ -f "$SRC/pty-server.py" ]] || fail "missing pty-server.py"
[[ -f "$SRC/tervory-web-cli-pty.service" ]] || fail "missing unit"
[[ -x "$SRC/bin/desk-plugin" || -f "$SRC/bin/desk-plugin" ]] || fail "missing desk-plugin"
grep -q "WEB_CLI_PTY_PORT=8780" "$SRC/tervory-web-cli-pty.service" || fail "unit port 8780"
grep -q "127.0.0.1:8780" "$SRC/Caddyfile.auto-https" || fail "caddy reverse_proxy 8780"
grep -q "header_up -Origin" "$SRC/Caddyfile.auto-https" || fail "caddy strips Origin"
grep -q "@desk path /job-snapshot/api/cli/pty" "$SRC/Caddyfile.auto-https" || fail "caddy desk matcher"
grep -q "handle_path /job-snapshot/\*" "$SRC/Caddyfile.auto-https" || fail "caddy keeps job-snapshot"
grep -q "@browser header Origin \*" "$SRC/Caddyfile.auto-https" || fail "caddy keeps browser Origin block"
if grep -RqiE "BEGIN OPENSSH" "$SRC"; then
  fail "web-cli tree must not contain keys"
fi
pass "sidecar files and Caddy route"

STUB="$(mktemp -d)"
trap 'rm -rf "$STUB"' EXIT
mkdir -p "$STUB/workspaces/tisan" "$STUB/workspaces/market-lab" "$STUB/skala" "$STUB/workspaces/radix" "$STUB/secrets"
printf 'test-token-value\n' >"$STUB/secrets/job_snapshot_token"

python3 - "$SRC/pty-server.py" "$STUB" <<'PY' || fail "pty import"
import importlib.util, os, sys, pathlib
src, stub = sys.argv[1], sys.argv[2]
os.environ["TERVORY_ROOT"] = stub
os.environ["JOB_SNAPSHOT_TOKEN_FILE"] = stub + "/secrets/job_snapshot_token"
os.environ["WEB_CLI_PTY_PORT"] = "0"
spec = importlib.util.spec_from_file_location("pty_server", src)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.TOKEN = b"test-token-value"
cwd = mod.cwd_for("market-lab", "za")
assert str(cwd).endswith("market-lab"), cwd
site = mod.cwd_for("github", "za")
assert str(site).endswith("tisan"), site
assert mod.bearer_ok("Bearer test-token-value")
assert not mod.bearer_ok("Bearer wrong-token-value")
assert not mod.bearer_ok(None)
print("pty helpers ok")
PY
pass "pty cwd map and bearer"

chmod +x "$SRC/bin/desk-plugin"
out="$("$SRC/bin/desk-plugin")"
echo "$out" | grep -q "market-lab" || fail "desk-plugin lists market-lab"
echo "$out" | grep -q "skala" || fail "desk-plugin lists skala"
path="$("$SRC/bin/desk-plugin" site)"
echo "$path" | grep -q "workspaces/tisan" || fail "desk-plugin site cwd: $path"
if "$SRC/bin/desk-plugin" send >/tmp/desk-plugin.err 2>&1; then
  fail "unknown plugin must die"
fi
pass "desk-plugin map"

python3 - "$SRC/pty-server.py" "$STUB" <<'PY' || fail "exec roundtrip"
import importlib.util, json, os, sys, threading, time, urllib.request, urllib.error
src, stub = sys.argv[1], sys.argv[2]
os.environ["TERVORY_ROOT"] = stub
os.environ["JOB_SNAPSHOT_TOKEN_FILE"] = stub + "/secrets/job_snapshot_token"
os.environ["WEB_CLI_PTY_HOST"] = "127.0.0.1"
os.environ["WEB_CLI_PTY_PORT"] = "18780"
spec = importlib.util.spec_from_file_location("pty_server", src)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.TOKEN = b"test-token-value"
httpd = mod.ThreadingHTTPServer(("127.0.0.1", 18780), mod.Handler)
thread = threading.Thread(target=httpd.serve_forever, daemon=True)
thread.start()
time.sleep(0.15)
health = urllib.request.urlopen("http://127.0.0.1:18780/health", timeout=2).read()
assert b"tervory-web-cli-pty" in health, health
req = urllib.request.Request("http://127.0.0.1:18780/api/cli/exec", method="POST", data=b'{"line":"echo desk-ok"}', headers={"content-type":"application/json"})
try:
    urllib.request.urlopen(req, timeout=2)
    raise SystemExit("unauth exec should fail")
except urllib.error.HTTPError as err:
    assert err.code == 401, err.code
req = urllib.request.Request(
    "http://127.0.0.1:18780/api/cli/exec",
    method="POST",
    data=b'{"line":"echo desk-ok","plugin":"site"}',
    headers={"content-type":"application/json", "authorization":"Bearer test-token-value"},
)
body = json.loads(urllib.request.urlopen(req, timeout=5).read())
assert body["ok"] is True, body
assert "desk-ok" in body["stdout"], body
req = urllib.request.Request("http://127.0.0.1:18780/api/cli/pty", headers={"authorization":"Bearer test-token-value"})
try:
    urllib.request.urlopen(req, timeout=2)
    raise SystemExit("pty without upgrade should 426")
except urllib.error.HTTPError as err:
    assert err.code == 426, err.code
httpd.shutdown()
print("exec roundtrip ok")
PY
pass "health, 401, exec, upgrade_required"

echo "all tests passed"
