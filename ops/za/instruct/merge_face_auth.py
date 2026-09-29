#!/usr/bin/env python3
"""Merge Codex OAuth into a running face's HERMES_HOME/auth.json.

Hermes inside hermes-tisan reads HERMES_HOME (/opt/data), not /root/.hermes.
Copying credentials into the wrong home is not a login. This writes openai-codex
into the home the CLI actually uses.

Never starts exited Hermes. Never touches Tiger. Never prints tokens.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROVIDER = "openai-codex"
SOURCE = Path(os.environ.get("HERMES_AUTH_SOURCE", "/srv/tervory/secrets/hermes-auth.json"))
HOST_AUTH = Path.home() / ".hermes" / "auth.json"
FACES = {
    "tisan": "hermes-tisan",
    "radix": "hermes-radix",
    "market-lab": "hermes-market-lab",
    "base": "hermes-base",
}


def now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def running(name: str) -> bool:
    try:
        out = subprocess.check_output(["docker", "inspect", "-f", "{{.State.Running}}", name], text=True, timeout=10)
        return out.strip() == "true"
    except Exception:
        return False


def hermes_home(container: str) -> str:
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


def has_codex(data: dict[str, Any]) -> bool:
    providers = data.get("providers") or {}
    pool = data.get("credential_pool") or {}
    return isinstance(providers, dict) and isinstance(pool, dict) and PROVIDER in providers and PROVIDER in pool


def load_json(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise SystemExit("auth json is not an object")
    return data


def load_source() -> dict[str, Any]:
    for path in (SOURCE, HOST_AUTH):
        if not path.is_file():
            continue
        data = load_json(path)
        if has_codex(data):
            print("source", path.name, flush=True)
            return data
    raise SystemExit("source missing openai-codex")


def restore_secrets(source: dict[str, Any]) -> None:
    """Put openai-codex back into Tank secrets without dropping other pool rows."""
    if not SOURCE.is_file():
        return
    dest = load_json(SOURCE)
    if has_codex(dest):
        return
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    bak = SOURCE.with_name(SOURCE.name + f".bak-pre-instruct-{stamp}")
    bak.write_bytes(SOURCE.read_bytes())
    os.chmod(bak, 0o600)
    SOURCE.write_text(json.dumps(merge(source, dest), indent=2) + "\n", encoding="utf-8")
    os.chmod(SOURCE, 0o600)
    print("restored_secrets", SOURCE.name, flush=True)


def merge(source: dict[str, Any], dest: dict[str, Any]) -> dict[str, Any]:
    out = deepcopy(dest) if dest else {}
    providers = dict(out.get("providers") or {})
    providers[PROVIDER] = deepcopy(source["providers"][PROVIDER])
    out["providers"] = providers
    pool = dict(out.get("credential_pool") or {})
    pool[PROVIDER] = deepcopy(source["credential_pool"][PROVIDER])
    out["credential_pool"] = pool
    out["active_provider"] = PROVIDER
    out["updated_at"] = now()
    out.setdefault("version", source.get("version", out.get("version", 1)))
    return out


def read_container_auth(container: str, path: str) -> dict[str, Any]:
    proc = subprocess.run(["docker", "exec", container, "cat", path], capture_output=True, timeout=15)
    if proc.returncode != 0 or not proc.stdout:
        return {}
    try:
        parsed = json.loads(proc.stdout.decode("utf-8"))
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def write_container_auth(container: str, path: str, data: dict[str, Any]) -> None:
    tmp = Path(f"/tmp/{container}-hermes-auth.json")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.chmod(tmp, 0o600)
    try:
        subprocess.check_call(["docker", "cp", str(tmp), f"{container}:{path}"])
        subprocess.check_call(["docker", "exec", container, "sh", "-c", f"chmod 600 {path} && chown hermes:hermes {path} 2>/dev/null || chmod 600 {path}"])
    finally:
        if tmp.exists():
            tmp.unlink()


def status(container: str, home: str) -> str:
    proc = subprocess.run(
        ["docker", "exec", "-e", f"HERMES_HOME={home}", container, "hermes", "auth", "status", PROVIDER],
        capture_output=True,
        text=True,
        timeout=30,
    )
    text = (proc.stdout or proc.stderr or "").strip().splitlines()
    first = text[0] if text else "empty"
    if "logged in" in first.lower():
        return "logged_in"
    if "logged out" in first.lower() or "No Codex credentials" in first:
        return "logged_out"
    return "unknown"


def main() -> None:
    source = load_source()
    restore_secrets(source)
    for worker, container in FACES.items():
        if worker == "tiger":
            print("skip tiger", flush=True)
            continue
        if not running(container):
            print("skip_not_running", worker, flush=True)
            continue
        home = hermes_home(container)
        dest_path = home.rstrip("/") + "/auth.json"
        dest = read_container_auth(container, dest_path)
        merged = merge(source, dest)
        if not has_codex(merged):
            raise SystemExit("merge dropped openai-codex")
        write_container_auth(container, dest_path, merged)
        print("merged", worker, dest_path, status(container, home), flush=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        print("merge_fail", type(exc).__name__, flush=True)
        sys.exit(1)
