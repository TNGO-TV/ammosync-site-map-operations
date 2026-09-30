#!/usr/bin/env bash
# Owned-first harvest helpers. No docker. No keys. No live SSH.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/base-owned-first"
LIB="$ROOT/lib/base-owned-first.py"
STUB="$(mktemp -d)"
trap 'rm -rf "$STUB"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

chmod +x "$BIN" "$LIB"

if "$BIN" start UT >/tmp/base-of-ut.err 2>&1; then
  fail "start UT must not run without engine in this stub"
fi
if grep -q "Utah is sealed" /tmp/base-of-ut.err; then
  fail "Utah is owner-named; start must not stay sealed"
fi
grep -q "missing" /tmp/base-of-ut.err || fail "start UT should die on missing engine, got $(cat /tmp/base-of-ut.err)"
pass "Utah is unsealed; start needs engine"

if "$BIN" start AZ >/tmp/base-of-az.err 2>&1; then
  fail "start AZ must not run without engine in this stub"
fi
if grep -q "Arizona is sealed" /tmp/base-of-az.err; then
  fail "Arizona is owner-named; start must not stay sealed"
fi
grep -q "missing" /tmp/base-of-az.err || fail "start AZ should die on missing engine, got $(cat /tmp/base-of-az.err)"
pass "Arizona is unsealed; start needs engine"

if grep -E 'pkill -f' "$BIN"; then
  fail "wrapper must not pkill -f"
fi
pass "no pkill -f"

# Slice + leftover + allocate against temp files.
MASTER="$STUB/atf.csv"
cat >"$MASTER" <<'CSV'
BUSINESS_NAME,PREMISE_STREET,PREMISE_CITY,PREMISE_STATE,PREMISE_ZIP_CODE,VOICE_PHONE
A Shop,1 Main,Boise,ID,83702,2085550001
A Shop,1 Main,Boise,ID,83702,2085550001
B Shop,2 Oak,Boise,ID,83702,2085550002
C Shop,3 Pine,Salt Lake,UT,84101,8015550003
D Shop,4 Elm,Dover,DE,19901,3025550004
CSV

id_rows=$(python3 "$LIB" slice --state ID --master "$MASTER" --out "$STUB/id.csv" | awk '{print $2}')
[[ "$id_rows" == "3" ]] || fail "slice should keep 3 ID lines including CSV dupe, got $id_rows"
pass "slice keeps ID rows including duplicate CSV line"

ut_rows=$(python3 "$LIB" slice --state UT --master "$MASTER" --out "$STUB/ut.csv" | awk '{print $2}')
[[ "$ut_rows" == "1" ]] || fail "slice should keep 1 UT line, got $ut_rows"
pass "slice Utah after owner named it"

RUN="$STUB/run"
mkdir -p "$RUN"
python3 - <<PY
import json
from pathlib import Path
p=Path("$RUN")
acc=[{"businessName":"A Shop","premiseStreet":"1 Main","premiseCity":"Boise","premiseState":"ID","ownedFirst":{"url":"https://a.example"}}]
rej=[{"businessName":"B Shop","premiseStreet":"2 Oak","premiseCity":"Boise","premiseState":"ID"}]
(p/"accepted.json").write_text(json.dumps(acc))
(p/"rejected.json").write_text(json.dumps(rej))
PY
if python3 "$LIB" leftover --dir "$RUN" --csv "$STUB/id.csv" --state ID --write-left "$STUB/left"; then
  left=$(cat "$STUB/left")
  [[ "$left" == "0" ]] || fail "leftover should be 0, got $left"
else
  fail "leftover 0 should exit 0"
fi
pass "leftover 0 when unique keys are done (CSV dupe ignored)"

python3 - <<PY
import json
from pathlib import Path
p=Path("$RUN")
# drop B so leftover is 1
rej=[]
(p/"rejected.json").write_text(json.dumps(rej))
PY
if python3 "$LIB" leftover --dir "$RUN" --csv "$STUB/id.csv" --state ID --write-left "$STUB/left"; then
  fail "leftover >0 must exit 2"
fi
[[ "$(cat "$STUB/left")" == "1" ]] || fail "left should be 1"
pass "leftover 1 does not look finished"

# Allocate must keep UT and not set nationalDbWrite.
BOARD="$STUB/board.json"
python3 - <<PY
import json
from pathlib import Path
Path("$BOARD").write_text(json.dumps({
  "ok": True,
  "kind": "remainder-board",
  "builtAt": "2026-09-29T01:51:51.078Z",
  "nationalDbWrite": False,
  "totals": {"finishedOwnSite": 339, "remainderNoWebsite": 757, "remainderUnsureLeads": 217, "states": 1},
  "rows": [{"state":"UT","jobId":"upload-ut","finishedOwnSite":339,"remainderNoWebsite":757,"remainderUnsureLeads":217,
            "hasWebsite":339,"hasPhone":339,"hasEmail":228,"onlyOne":0,
            "checkpointPath":"/srv/tervory/checkpoints/ut-parked","cleanedAt":"2026-09-29T01:51:02.980Z",
            "finishedAt":"2026-09-29T01:51:45.800Z"}]
}, indent=2))
park=Path("$STUB/park")
park.mkdir()
acc=[{"businessName":"A Shop","premiseStreet":"1 Main","premiseCity":"Boise","premiseState":"ID",
      "voicePhone":"2085550001","ownedFirst":{"url":"https://a.example","contacts":{"emails":["a@x"]}}}]
(park/"accepted.json").write_text(json.dumps(acc))
(park/"clean-report.json").write_text(json.dumps({
  "afterAccepted": 1,
  "rejectedUnchanged": 1,
  "leads": 0,
  "cleanedAt": "2026-09-29T18:00:00.000Z",
}))
PY
BASE_OWNED_FIRST_SKIP_R2=1 BASE_HANDOFFS="$STUB/handoffs" python3 "$LIB" allocate --state ID --park "$STUB/park" --board "$BOARD" --job-id allocate-id-test --feed "$STUB/id-own-site.csv"
python3 - <<PY
import json
from pathlib import Path
b=json.loads(Path("$BOARD").read_text())
assert b["nationalDbWrite"] is False
states=[r["state"] for r in b["rows"]]
assert "UT" in states, states
assert "ID" in states, states
assert b["totals"]["states"]==2
idrow=next(r for r in b["rows"] if r["state"]=="ID")
assert idrow["finishedOwnSite"]==1
assert idrow["remainderNoWebsite"]==1
assert idrow["jobId"]=="allocate-id-test"
print("board ok", states, b["totals"])
PY
pass "allocate adds ID columns and keeps Utah; nationalDbWrite false"

mkdir -p "$STUB/ut-park"
python3 - <<PY
import json
from pathlib import Path
park=Path("$STUB/ut-park")
acc=[{"businessName":"C Shop","premiseStreet":"3 Pine","premiseCity":"Salt Lake","premiseState":"UT",
      "voicePhone":"8015550003","ownedFirst":{"url":"https://c.example","contacts":{"emails":["c@x"]}}}]
(park/"accepted.json").write_text(json.dumps(acc))
(park/"clean-report.json").write_text(json.dumps({
  "afterAccepted": 2,
  "rejectedUnchanged": 3,
  "leads": 1,
  "cleanedAt": "2026-09-30T00:00:00.000Z",
}))
PY
BASE_OWNED_FIRST_SKIP_R2=1 BASE_HANDOFFS="$STUB/handoffs" python3 "$LIB" allocate --state UT --park "$STUB/ut-park" --board "$BOARD" --job-id allocate-ut-test --feed "$STUB/ut-own-site.csv"
python3 - <<PY
import json
from pathlib import Path
b=json.loads(Path("$BOARD").read_text())
assert b["nationalDbWrite"] is False
ut=next(r for r in b["rows"] if r["state"]=="UT")
assert ut["finishedOwnSite"]==2, ut
assert ut["remainderUnsureLeads"]==1
assert ut["jobId"]=="allocate-ut-test"
assert any(r["state"]=="ID" for r in b["rows"])
print("ut patched", ut["finishedOwnSite"], ut["remainderNoWebsite"])
PY
pass "allocate patches Utah row after owner named it"

python3 "$LIB" next --master "$MASTER" --board "$BOARD" | grep -qx "NEXT none" || {
  # DE is in master but SKIP_NEXT; UT sealed; ID now on board → none
  out="$(python3 "$LIB" next --master "$MASTER" --board "$BOARD")"
  echo "next out: $out"
  [[ "$out" == "NEXT none" ]] || fail "next should skip DE and sealed/done, got $out"
}
pass "next skips DE/RI and sealed/done states"

# Drop ID from board: next should be ID
python3 - <<PY
import json
from pathlib import Path
b=json.loads(Path("$BOARD").read_text())
b["rows"]=[r for r in b["rows"] if r["state"]!="ID"]
Path("$BOARD").write_text(json.dumps(b, indent=2))
PY
python3 "$LIB" next --master "$MASTER" --board "$BOARD" | grep -qx "NEXT ID" || fail "next should be ID"
pass "next picks Idaho when it is the remaining unsealed state"

# Learn keeps every harvested URL, phone, email, and attempt
mkdir -p "$STUB/learn"
python3 - <<PY
import json
from pathlib import Path
p=Path("$STUB/learn")
(p/"accepted.json").write_text(json.dumps([
  {"businessName":"A Shop","premiseCity":"Boise","premiseState":"ID","voicePhone":"2085550001",
   "ownedFirst":{"url":"https://a-shop.example","query":"A Shop Boise",
     "contacts":{"phones":["2085550001"],"emails":["desk@a-shop.example"]}}}
])+"\n")
(p/"rejected.json").write_text(json.dumps([
  {"businessName":"B Shop","premiseCity":"Boise","premiseState":"ID",
   "ownedFirst":{"rejectCode":"NO_OWN_SITE_FOUND","searchError":"HTTP_403",
     "attempts":[{"rejectCode":"FETCH_FAILED","error":"FETCH_ERROR","url":"https://do-not-copy.example"}]}},
])+"\n")
PY
BASE_LEARN_ROLLING="$STUB/rolling-learn.md" python3 "$LIB" learn --dir "$STUB/learn" --state WV --rolling "$STUB/rolling-learn.md" | grep -q "rejected=1" || fail "learn print"
grep -q "NO_OWN_SITE_FOUND" "$STUB/learn/LEARN.md" || fail "learn file"
grep -q "HTTP_403" "$STUB/learn/LEARN.md" || fail "learn searchError"
grep -q "https://do-not-copy.example" "$STUB/learn/LEARN.md" || fail "learn must keep attempt URLs"
grep -q "https://a-shop.example" "$STUB/learn/LEARN.md" || fail "learn must keep accepted URLs"
grep -q "desk@a-shop.example" "$STUB/learn/LEARN.md" || fail "learn must keep emails"
test -f "$STUB/learn/LEARN-CAPTURE.json" || fail "LEARN-CAPTURE.json"
python3 - <<PY
import json
from pathlib import Path
doc=json.loads(Path("$STUB/learn/LEARN-CAPTURE.json").read_text())
assert "https://a-shop.example" in doc["urls"]
assert "https://do-not-copy.example" in doc["urls"]
assert "desk@a-shop.example" in doc["emails"]
print("capture urls", doc["urlCount"])
PY
pass "learn keeps harvested URLs, phones, and emails"

grep -Fq "Idaho is the last ZA harvest" "$BIN" || fail "wrapper must stop ZA after Idaho"
grep -Fq 'conclude ID' "$BIN" || fail "Idaho leftover 0 concludes without --start-next"
pass "Idaho does not auto-start the next state on ZA"

echo "all tests passed"
