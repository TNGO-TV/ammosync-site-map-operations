#!/usr/bin/env python3
"""Owned-first harvest helpers. No Brave. No Places. No national DB write.

Slice ATF → leftover check → park/CLEAN numbers → remainder-board columns.
Utah stays on the board. Allocate patches one row; it does not rebuild the
board from ZA checkpoints (that would drop Boston-only UT). Arizona stays
sealed until the owner names it. Owner named Utah then Arizona 2026-09-30.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SEALED = frozenset()
SKIP_NEXT = frozenset({"DE", "RI"})
ATF_MASTER = Path(
    "/srv/ammosync/migration/20260908/atf-originals-from-laptop/0826-ffl-list.csv"
)
ATF_DIR = ATF_MASTER.parent
BOARD_PATH = Path("/srv/tervory/runtime/scorecards/remainder-board.json")
HANDOFFS = Path(
    os.environ.get("BASE_HANDOFFS", "/srv/tervory/runtime/handoffs")
)
CHECKPOINTS = Path("/srv/tervory/checkpoints")
ACCOUNT_ID = os.environ.get("CF_ACCOUNT_ID", "d7000a5708fdeb67be6e21ee40e9105e")
BUCKET = os.environ.get("R2_BUCKET", "tervory-uploads")
TOKEN_FILE = Path(
    os.environ.get("CLOUDFLARE_API_TOKEN_FILE", "/srv/tervory/secrets/cloudflare_api_token")
)


def die(msg: str, code: int = 1) -> None:
    print(f"base-owned-first: {msg}", file=sys.stderr)
    raise SystemExit(code)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%MZ")


def parse_csv_line(line: str) -> list[str]:
    cols: list[str] = []
    cur = ""
    q = False
    for ch in line:
        if ch == '"':
            q = not q
            continue
        if ch == "," and not q:
            cols.append(cur)
            cur = ""
        else:
            cur += ch
    cols.append(cur)
    return cols


def row_key(row: dict) -> str:
    return "|".join(
        [
            row.get("businessName") or "",
            row.get("premiseStreet") or "",
            row.get("premiseCity") or "",
            row.get("premiseState") or "",
        ]
    ).upper()


def headers_of(header_line: str) -> list[str]:
    return [
        h.strip().strip('"').upper().replace("\ufeff", "")
        for h in header_line.split(",")
    ]


def state_index(header_line: str) -> int:
    h = headers_of(header_line)
    for name in ("PREMISE_STATE", "LICENSE_STATE", "STATE"):
        if name in h:
            return h.index(name)
    die("ATF CSV has no PREMISE_STATE")


def slice_state(master: Path, out_csv: Path, state: str) -> int:
    state = state.upper()
    if state in SEALED:
        die(f"{state} is sealed", 4)
    text = master.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    if not lines:
        die("empty ATF CSV")
    header = lines[0]
    idx = state_index(header)
    keep = [header]
    for line in lines[1:]:
        if not line.strip():
            continue
        cols = parse_csv_line(line)
        got = (cols[idx] if idx < len(cols) else "").strip().strip('"').upper()
        if got == state:
            keep.append(line)
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    out_csv.write_text("\n".join(keep) + "\n", encoding="utf-8")
    n = len(keep) - 1
    print(f"{state}_rows {n}")
    return n


def leftover(out_dir: Path, in_csv: Path, default_state: str) -> dict:
    acc = json.loads((out_dir / "accepted.json").read_text()) if (out_dir / "accepted.json").exists() else []
    rej = json.loads((out_dir / "rejected.json").read_text()) if (out_dir / "rejected.json").exists() else []
    done = {row_key(r) for r in acc + rej}
    text = in_csv.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    if not lines:
        die("empty state CSV")
    ix = {n: i for i, n in enumerate(headers_of(lines[0]))}

    def get(c: list[str], name: str) -> str:
        i = ix.get(name)
        return (c[i] if i is not None and i < len(c) else "").strip()

    left = 0
    for line in lines[1:]:
        if not line.strip():
            continue
        c = parse_csv_line(line)
        row = {
            "businessName": get(c, "BUSINESS_NAME") or get(c, "LICENSE_NAME"),
            "premiseStreet": get(c, "PREMISE_STREET"),
            "premiseCity": get(c, "PREMISE_CITY"),
            "premiseState": get(c, "PREMISE_STATE") or default_state,
        }
        if row_key(row) not in done:
            left += 1
    report = {
        "accepted": len(acc),
        "rejected": len(rej),
        "done": len(done),
        "left": left,
    }
    print(
        f"accepted {report['accepted']} rejected {report['rejected']} "
        f"done {report['done']} left {report['left']}"
    )
    return report


def filled(x) -> bool:
    if x is None:
        return False
    if isinstance(x, list):
        return any(isinstance(i, str) and i.strip() for i in x)
    if isinstance(x, str):
        return bool(x.strip())
    if isinstance(x, dict):
        return any(filled(v) for v in x.values())
    return False


def contact_aggregates(accepted: list) -> dict:
    out = {
        "hasWebsite": 0,
        "hasPhone": 0,
        "hasEmail": 0,
        "onlyOne": 0,
        "totalAccepted": len(accepted),
    }
    for row in accepted:
        if not isinstance(row, dict):
            continue
        of = row.get("ownedFirst") or {}
        c = (of.get("contacts") or {}) if isinstance(of, dict) else {}
        web = filled(c.get("websites")) or filled(c.get("website")) or filled(of.get("url")) or filled(row.get("website"))
        phone = filled(c.get("phones")) or filled(c.get("phone")) or filled(row.get("voicePhone")) or filled(row.get("phone"))
        email = filled(c.get("emails")) or filled(c.get("email"))
        if web:
            out["hasWebsite"] += 1
        if phone:
            out["hasPhone"] += 1
        if email:
            out["hasEmail"] += 1
        if [web, phone, email].count(True) == 1:
            out["onlyOne"] += 1
    return out


def load_board(path: Path) -> dict:
    board = json.loads(path.read_text())
    if board.get("nationalDbWrite") is True:
        die("refuse: nationalDbWrite is true")
    return board


def write_own_site_csv(park: Path, feed_csv: Path, state: str) -> int:
    accepted = json.loads((park / "accepted.json").read_text())
    feed_csv.parent.mkdir(parents=True, exist_ok=True)
    with feed_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["name", "street", "city", "state", "zip", "phone", "website"])
        for row in accepted:
            of = row.get("ownedFirst") or {}
            w.writerow(
                [
                    row.get("businessName") or row.get("licenseName") or "",
                    row.get("premiseStreet") or "",
                    row.get("premiseCity") or "",
                    row.get("premiseState") or state,
                    row.get("premiseZip") or "",
                    row.get("voicePhone") or "",
                    of.get("url") or "",
                ]
            )
    print(f"csv_rows {len(accepted)}")
    return len(accepted)


def allocate(board_path: Path, state: str, park: Path, job_id: str) -> dict:
    state = state.upper()
    board = load_board(board_path)
    cr = json.loads((park / "clean-report.json").read_text())
    accepted = json.loads((park / "accepted.json").read_text()) if (park / "accepted.json").exists() else []
    agg = contact_aggregates(accepted)
    finished_own = cr.get("afterAccepted")
    if finished_own is None:
        die("clean-report missing afterAccepted")
    row = {
        "state": state,
        "jobId": job_id,
        "finishedOwnSite": finished_own,
        "remainderNoWebsite": cr.get("rejectedUnchanged", 0),
        "remainderUnsureLeads": cr.get("leads", 0),
        "hasWebsite": agg["hasWebsite"],
        "hasPhone": agg["hasPhone"],
        "hasEmail": agg["hasEmail"],
        "onlyOne": agg["onlyOne"],
        "checkpointPath": str(park),
        "cleanedAt": cr.get("cleanedAt"),
        "finishedAt": now_iso(),
    }
    rows = [r for r in board.get("rows") or [] if r.get("state") != state]
    rows.append(row)
    rows.sort(key=lambda r: r.get("state") or "")
    if not any(r.get("state") == "UT" for r in rows):
        die("refuse: allocate would drop Utah")
    board["rows"] = rows
    board["nationalDbWrite"] = False
    board["builtAt"] = now_iso()
    board["source"] = "owned-first-allocate"
    board["kind"] = board.get("kind") or "remainder-board"
    board["ok"] = True
    board["totals"] = {
        "finishedOwnSite": sum(r.get("finishedOwnSite") or 0 for r in rows),
        "remainderNoWebsite": sum(r.get("remainderNoWebsite") or 0 for r in rows),
        "remainderUnsureLeads": sum(r.get("remainderUnsureLeads") or 0 for r in rows),
        "states": len(rows),
    }
    board_path.parent.mkdir(parents=True, exist_ok=True)
    board_path.write_text(json.dumps(board, indent=2) + "\n", encoding="utf-8")
    print(
        f"allocated {state} own={row['finishedOwnSite']} "
        f"leads={row['remainderUnsureLeads']} none={row['remainderNoWebsite']} "
        f"states={board['totals']['states']}"
    )
    return board


def write_handoff(job_id: str, state: str, row_count: int, filename: str) -> Path:
    HANDOFFS.mkdir(parents=True, exist_ok=True)
    path = HANDOFFS / f"{job_id}.json"
    doc = {
        "jobId": job_id,
        "label": f"Allocate {filename}",
        "kind": "allocate",
        "source": "owned-first-allocate",
        "builtAt": now_iso(),
        "note": "Local column allocate. No data-centre upload. nationalDbWrite false.",
        "status": "done",
        "uploadStatus": "done",
        "filename": filename,
        "rowCount": row_count,
        "finishedAt": now_iso(),
    }
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return path


def r2_put_board(board: dict) -> None:
    if os.environ.get("BASE_OWNED_FIRST_SKIP_R2") == "1":
        print("r2 skipped")
        return
    if not TOKEN_FILE.exists():
        print("r2 skipped (no token file)")
        return
    token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not token:
        print("r2 skipped (empty token)")
        return
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}"
        f"/r2/buckets/{BUCKET}/objects/board/remainder-board.json"
    )
    body = (json.dumps(board, indent=2) + "\n").encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="PUT",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=utf-8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            ok = 200 <= resp.status < 300
    except urllib.error.HTTPError as e:
        die(f"r2 put failed HTTP {e.code}")
    except urllib.error.URLError as e:
        die(f"r2 put failed {e.reason}")
    if not ok:
        die("r2 put failed")
    print("r2 published board/remainder-board.json")


def board_states(board_path: Path) -> set[str]:
    if not board_path.exists():
        return set()
    board = json.loads(board_path.read_text())
    return {r.get("state") for r in board.get("rows") or [] if r.get("state")}


def next_state(master: Path, board_path: Path) -> str | None:
    text = master.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    idx = state_index(lines[0])
    have: dict[str, int] = {}
    for line in lines[1:]:
        if not line.strip():
            continue
        cols = parse_csv_line(line)
        st = (cols[idx] if idx < len(cols) else "").strip().strip('"').upper()
        if len(st) == 2 and st.isalpha():
            have[st] = have.get(st, 0) + 1
    done = board_states(board_path)
    candidates = sorted(
        s for s in have if s not in done and s not in SEALED and s not in SKIP_NEXT
    )
    return candidates[0] if candidates else None


def checkpoint_dir(state: str, day: str | None = None) -> Path:
    day = day or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return CHECKPOINTS / f"{day}-base-m23-{state.lower()}-owned-first"


def cmd_slice(args: argparse.Namespace) -> None:
    st = args.state.upper()
    out = Path(args.out) if args.out else ATF_DIR / f"0826-ffl-list-{st.lower()}.csv"
    n = slice_state(Path(args.master), out, st)
    if n <= 0:
        die(f"no ATF rows for {st}")


def cmd_leftover(args: argparse.Namespace) -> None:
    report = leftover(Path(args.dir), Path(args.csv), args.state.upper())
    Path(args.write_left).write_text(str(report["left"]) + "\n", encoding="utf-8")
    if report["left"] != 0:
        raise SystemExit(2)


def cmd_allocate(args: argparse.Namespace) -> None:
    st = args.state.upper()
    park = Path(args.park)
    job_id = args.job_id or f"allocate-{stamp()}-{st.lower()}"
    feed = Path(args.feed) if args.feed else park.parent / f"{st.lower()}-own-site.csv"
    write_own_site_csv(park, feed, st)
    board = allocate(Path(args.board), st, park, job_id)
    cr = json.loads((park / "clean-report.json").read_text())
    write_handoff(job_id, st, cr.get("afterAccepted") or 0, f"{st.lower()}-own-site.csv")
    r2_put_board(board)


def as_str_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(i).strip() for i in value if str(i).strip()]
    text = str(value).strip()
    return [text] if text else []


def capture_row(row: dict) -> dict:
    """Keep every harvested field the product stores. Tank secrets stay out."""
    of = row.get("ownedFirst") if isinstance(row.get("ownedFirst"), dict) else {}
    contacts = of.get("contacts") if isinstance(of.get("contacts"), dict) else {}
    url = of.get("url") or row.get("website") or None
    websites = as_str_list(contacts.get("websites")) + as_str_list(contacts.get("website"))
    if url and url not in websites:
        websites = [url, *websites]
    attempts = []
    for att in of.get("attempts") or []:
        if not isinstance(att, dict):
            continue
        attempts.append(
            {
                "url": att.get("url"),
                "rejectCode": att.get("rejectCode"),
                "status": att.get("status"),
                "error": att.get("error"),
            }
        )
    return {
        "licenseName": row.get("licenseName") or "",
        "businessName": row.get("businessName") or "",
        "premiseStreet": row.get("premiseStreet") or "",
        "premiseCity": row.get("premiseCity") or "",
        "premiseState": row.get("premiseState") or "",
        "premiseZip": row.get("premiseZip") or "",
        "voicePhone": row.get("voicePhone") or "",
        "query": of.get("query"),
        "outcome": of.get("outcome"),
        "url": url,
        "sha256": of.get("sha256"),
        "rejectCode": of.get("rejectCode"),
        "searchOk": of.get("searchOk"),
        "searchError": of.get("searchError"),
        "phones": as_str_list(contacts.get("phones")) + as_str_list(contacts.get("phone")),
        "emails": as_str_list(contacts.get("emails")) + as_str_list(contacts.get("email")),
        "websites": websites,
        "attempts": attempts,
        "brave": of.get("brave"),
        "places": of.get("places"),
    }


def harvest_capture(out_dir: Path) -> dict:
    accepted_raw = json.loads((out_dir / "accepted.json").read_text()) if (out_dir / "accepted.json").exists() else []
    rejected_raw = json.loads((out_dir / "rejected.json").read_text()) if (out_dir / "rejected.json").exists() else []
    accepted = [capture_row(r) for r in accepted_raw if isinstance(r, dict)]
    rejected = [capture_row(r) for r in rejected_raw if isinstance(r, dict)]
    codes: dict[str, int] = {}
    search_errors: dict[str, int] = {}
    attempt_errors: dict[str, int] = {}
    attempt_codes: dict[str, int] = {}
    urls: set[str] = set()
    phones: set[str] = set()
    emails: set[str] = set()
    for row in accepted + rejected:
        for u in [row.get("url"), *row.get("websites", [])]:
            if u:
                urls.add(str(u))
        for phone in row.get("phones") or []:
            phones.add(phone)
        if row.get("voicePhone"):
            phones.add(str(row["voicePhone"]))
        for email in row.get("emails") or []:
            emails.add(email)
        for att in row.get("attempts") or []:
            if att.get("url"):
                urls.add(str(att["url"]))
            ac = str(att.get("rejectCode") or "none")
            attempt_codes[ac] = attempt_codes.get(ac, 0) + 1
            if att.get("error"):
                ek = str(att["error"])[:80]
                attempt_errors[ek] = attempt_errors.get(ek, 0) + 1
        if row.get("rejectCode"):
            code = str(row["rejectCode"])
            codes[code] = codes.get(code, 0) + 1
        if row.get("searchError"):
            key = str(row["searchError"])[:80]
            search_errors[key] = search_errors.get(key, 0) + 1
    return {
        "capturedAt": now_iso(),
        "acceptedCount": len(accepted),
        "rejectedCount": len(rejected),
        "urlCount": len(urls),
        "phoneCount": len(phones),
        "emailCount": len(emails),
        "rejectCode": dict(sorted(codes.items(), key=lambda kv: (-kv[1], kv[0]))),
        "searchError": dict(sorted(search_errors.items(), key=lambda kv: (-kv[1], kv[0]))),
        "attemptRejectCode": dict(sorted(attempt_codes.items(), key=lambda kv: (-kv[1], kv[0]))),
        "attemptError": dict(sorted(attempt_errors.items(), key=lambda kv: (-kv[1], kv[0]))),
        "urls": sorted(urls),
        "phones": sorted(phones),
        "emails": sorted(emails),
        "accepted": accepted,
        "rejected": rejected,
    }


def learn_markdown(state: str, report: dict) -> str:
    lines = [
        f"# Base owned-first capture — {state.upper()}",
        "",
        "Keep every URL, phone, email, query, and attempt the harvest stored.",
        "Tank secrets stay out. Brave off. Places off. nationalDbWrite false.",
        "",
        f"- capturedAt {report['capturedAt']}",
        f"- accepted {report['acceptedCount']} rejected {report['rejectedCount']}",
        f"- urls {report['urlCount']} phones {report['phoneCount']} emails {report['emailCount']}",
        f"- rejectCode {json.dumps(report['rejectCode'])}",
        f"- searchError {json.dumps(report['searchError'])}",
        f"- attemptRejectCode {json.dumps(report['attemptRejectCode'])}",
        f"- attemptError {json.dumps(report['attemptError'])}",
        "- Boston Base only. Do not copy onto other faces. Do not signal Tiger.",
        "",
        "## Accepted",
        "",
    ]
    for row in report["accepted"]:
        name = row.get("businessName") or row.get("licenseName") or ""
        loc = " ".join(
            x for x in (row.get("premiseCity"), row.get("premiseState"), row.get("premiseZip")) if x
        )
        lines.append(
            f"- {name} | {row.get('premiseStreet') or ''} | {loc} | "
            f"url={row.get('url') or ''} | voice={row.get('voicePhone') or ''} | "
            f"phones={','.join(row.get('phones') or [])} | emails={','.join(row.get('emails') or [])} | "
            f"query={row.get('query') or ''}"
        )
    lines.extend(["", "## Rejected attempts", ""])
    for row in report["rejected"]:
        name = row.get("businessName") or row.get("licenseName") or ""
        if row.get("attempts"):
            for att in row["attempts"]:
                lines.append(
                    f"- {name} | {row.get('premiseCity') or ''} {row.get('premiseState') or ''} | "
                    f"url={att.get('url') or ''} | code={att.get('rejectCode') or ''} | "
                    f"error={att.get('error') or ''}"
                )
        else:
            lines.append(
                f"- {name} | {row.get('premiseCity') or ''} {row.get('premiseState') or ''} | "
                f"url={row.get('url') or ''} | code={row.get('rejectCode') or ''}"
            )
    lines.extend(["", "## All URLs", ""])
    lines.extend(f"- {u}" for u in report["urls"])
    lines.extend(["", "## All phones", ""])
    lines.extend(f"- {p}" for p in report["phones"])
    lines.extend(["", "## All emails", ""])
    lines.extend(f"- {e}" for e in report["emails"])
    lines.append("")
    return "\n".join(lines)


def write_learn(out_dir: Path, state: str, rolling: Path | None = None) -> Path:
    report = harvest_capture(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    capture_path = out_dir / "LEARN-CAPTURE.json"
    capture_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    learn = out_dir / "LEARN.md"
    learn.write_text(learn_markdown(state, report), encoding="utf-8")
    if rolling is not None:
        rolling.parent.mkdir(parents=True, exist_ok=True)
        state_json = rolling.parent / f"{state.lower()}-LEARN-CAPTURE.json"
        state_json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        if not rolling.exists():
            rolling.write_text(
                "# Base owned-first rolling capture (Boston only)\n\n"
                "Full URL/phone/email lists live in each state's LEARN.md and LEARN-CAPTURE.json.\n\n",
                encoding="utf-8",
            )
        with rolling.open("a", encoding="utf-8") as f:
            f.write(
                f"## {state.upper()} {report['capturedAt']}\n"
                f"- accepted {report['acceptedCount']} rejected {report['rejectedCount']} "
                f"urls {report['urlCount']} phones {report['phoneCount']} emails {report['emailCount']}\n"
                f"- capture {state_json} and {out_dir / 'LEARN.md'}\n"
                f"- rejectCode {json.dumps(report['rejectCode'])}\n\n"
            )
    print(
        f"learn {state.upper()} rejected={report['rejectedCount']} "
        f"urls={report['urlCount']} codes={report['rejectCode']}"
    )
    return learn


def cmd_learn(args: argparse.Namespace) -> None:
    rolling = Path(args.rolling) if args.rolling else Path(
        os.environ.get("BASE_LEARN_ROLLING", "/srv/tervory/runtime/base-owned-first/LEARN.md")
    )
    write_learn(Path(args.dir), args.state.upper(), rolling)


def cmd_next(args: argparse.Namespace) -> None:
    nxt = next_state(Path(args.master), Path(args.board))
    if not nxt:
        print("NEXT none")
        return
    print(f"NEXT {nxt}")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="base-owned-first.py")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("slice")
    s.add_argument("--state", required=True)
    s.add_argument("--master", default=str(ATF_MASTER))
    s.add_argument("--out", default="")
    s.set_defaults(func=cmd_slice)

    s = sub.add_parser("leftover")
    s.add_argument("--dir", required=True)
    s.add_argument("--csv", required=True)
    s.add_argument("--state", required=True)
    s.add_argument("--write-left", default="/tmp/owned-first-left")
    s.set_defaults(func=cmd_leftover)

    s = sub.add_parser("allocate")
    s.add_argument("--state", required=True)
    s.add_argument("--park", required=True)
    s.add_argument("--board", default=str(BOARD_PATH))
    s.add_argument("--job-id", default="")
    s.add_argument("--feed", default="")
    s.set_defaults(func=cmd_allocate)

    s = sub.add_parser("learn")
    s.add_argument("--dir", required=True)
    s.add_argument("--state", required=True)
    s.add_argument("--rolling", default="")
    s.set_defaults(func=cmd_learn)

    s = sub.add_parser("next")
    s.add_argument("--master", default=str(ATF_MASTER))
    s.add_argument("--board", default=str(BOARD_PATH))
    s.set_defaults(func=cmd_next)

    args = p.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
