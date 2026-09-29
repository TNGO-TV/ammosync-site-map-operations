#!/usr/bin/env python3
"""Pull owner instruct turns and run Hermes on the named ZA face.

Tisan only unless that container is already running. Never starts exited
Hermes. Never signals Tiger. No secrets in logs. Codex OAuth is the default.
"""
from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

APEX = os.environ.get("TERVORY_APEX", "https://tervory.com").rstrip("/")
TOKEN_FILE = Path(os.environ.get("HERMES_BRIDGE_TOKEN_FILE", "/srv/tervory/secrets/hermes_bridge_token"))
FACES = {
    "tisan": "hermes-tisan",
    "radix": "hermes-radix",
    "market-lab": "hermes-market-lab",
    "base": "hermes-base",
}
DEFAULT_MODEL = os.environ.get("INSTRUCT_MODEL", "gpt-6-sol")
DEFAULT_PROVIDER = os.environ.get("INSTRUCT_PROVIDER", "openai-codex")
POLL = int(os.environ.get("INSTRUCT_POLL_SECONDS", "8"))
TIMEOUT = int(os.environ.get("INSTRUCT_TIMEOUT_SECONDS", "180"))


def token() -> str:
    return TOKEN_FILE.read_text(encoding="utf-8").strip()


def call(method: str, path: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(
        APEX + path,
        data=None if body is None else json.dumps(body).encode("utf-8"),
        method=method,
        headers={
            "authorization": "Bearer " + token(),
            "accept": "application/json",
            "user-agent": "tervory-instruct-puller",
        },
    )
    if body is not None:
        req.add_header("content-type", "application/json")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def running(name: str) -> bool:
    try:
        out = subprocess.check_output(["docker", "inspect", "-f", "{{.State.Running}}", name], text=True, timeout=10)
        return out.strip() == "true"
    except Exception:
        return False


def hermes_home(container: str) -> str:
    """Use the container HERMES_HOME. /root/.hermes is not this image's auth home."""
    try:
        out = subprocess.check_output(
            ["docker", "inspect", "-f", "{{range .Config.Env}}{{println .}}{{end}}", container],
            text=True,
            timeout=10,
        )
    except Exception:
        return "/opt/data"
    for line in out.splitlines():
        if line.startswith("HERMES_HOME="):
            value = line.split("=", 1)[1].strip()
            return value or "/opt/data"
    return "/opt/data"


def answer(prompt: str, container: str) -> str:
    home = hermes_home(container)
    cmd = [
        "docker",
        "exec",
        "-i",
        "-e",
        f"HERMES_HOME={home}",
        "-w",
        home,
        container,
        "hermes",
        "-z",
        prompt,
        "-m",
        DEFAULT_MODEL,
        "--provider",
        DEFAULT_PROVIDER,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=TIMEOUT)
    text = (proc.stdout or "").strip() or (proc.stderr or "").strip()
    if not text:
        raise RuntimeError("empty_hermes_reply")
    return text[:8000]


def once() -> None:
    for worker, container in FACES.items():
        if worker == "tiger":
            continue
        if not running(container):
            continue
        inbox = call("GET", f"/api/hermes/mission-inbox?worker={worker}")
        turns = inbox.get("turns") or []
        for turn in turns:
            turn_id = turn.get("turnId")
            prompt = turn.get("prompt") or turn.get("text") or ""
            if not turn_id or not prompt:
                continue
            if turn.get("worker") != worker:
                continue
            try:
                text = answer(str(prompt), container)
            except Exception as exc:  # noqa: BLE001
                print("instruct_fail", worker, type(exc).__name__, flush=True)
                continue
            call("POST", "/api/hermes/mission-reply", {"turnId": turn_id, "worker": worker, "text": text})
            print("instruct_replied", worker, flush=True)


def main() -> None:
    if not TOKEN_FILE.is_file():
        raise SystemExit("instruct-puller: missing token file")
    while True:
        try:
            once()
        except urllib.error.HTTPError as exc:
            print("instruct_http", exc.code, flush=True)
        except Exception as exc:  # noqa: BLE001
            print("instruct_loop", type(exc).__name__, flush=True)
        time.sleep(POLL)


if __name__ == "__main__":
    main()
