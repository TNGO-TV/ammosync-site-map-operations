#!/usr/bin/env python3
"""Make ChatGPT Codex OAuth visible to host Hermes without flipping the active seat.

Source of truth is Tank secrets (`/srv/tervory/secrets/hermes-auth.json`).
Host Hermes CLI reads `/home/ammosync/.hermes/auth.json`, which can lag.

This merge:
- copies `providers.openai-codex` and `credential_pool.openai-codex`
- leaves `active_provider` alone (xAI stays selected unless the owner names Codex)
- does not overwrite copilot / deepseek / xai-oauth pool rows
- never prints tokens

No paid chat/completions probe. Catalog GET is allowed.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROVIDER = "openai-codex"
LIVE_MODEL = "gpt-6-sol"
CATALOG_URL = "https://chatgpt.com/backend-api/codex/models?client_version=99.0.0"
DEFAULT_SOURCE = Path("/srv/tervory/secrets/hermes-auth.json")
DEFAULT_DEST = Path.home() / ".hermes" / "auth.json"
LIVE_CATALOGS = [
    Path("/srv/tervory/runtime/tank/catalog.tisan.phase-two.json"),
    Path("/srv/tervory/runtime/tank/catalog.base.5a4f90f.json"),
    Path("/srv/tervory/runtime/tank/catalog.radix.5a4f90f.json"),
    Path("/srv/tervory/workspaces/radix/config/tank-seats.json"),
    Path("/srv/tervory/workspaces/radix/config/tervory-cli.json"),
]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text())


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n")
    os.chmod(tmp, 0o600)
    tmp.replace(path)
    os.chmod(path, 0o600)


def merge_codex(source: dict[str, Any], dest: dict[str, Any]) -> dict[str, Any]:
    src_providers = source.get("providers") or {}
    if not isinstance(src_providers, dict) or PROVIDER not in src_providers:
        raise SystemExit("source missing providers.openai-codex")
    src_pool = source.get("credential_pool") or {}
    if not isinstance(src_pool, dict) or PROVIDER not in src_pool:
        raise SystemExit("source missing credential_pool.openai-codex")

    out = deepcopy(dest) if dest else {}
    providers = dict(out.get("providers") or {})
    if not isinstance(providers, dict):
        providers = {}
    providers[PROVIDER] = deepcopy(src_providers[PROVIDER])
    out["providers"] = providers

    pool = dict(out.get("credential_pool") or {})
    if not isinstance(pool, dict):
        pool = {}
    pool[PROVIDER] = deepcopy(src_pool[PROVIDER])
    out["credential_pool"] = pool

    out.setdefault("version", source.get("version", dest.get("version", 1)))
    out["updated_at"] = _now()
    # Never steal the default seat. AUTO stays off.
    if "active_provider" in dest:
        out["active_provider"] = dest["active_provider"]
    elif "active_provider" not in out:
        out["active_provider"] = dest.get("active_provider")
    return out


def access_token(data: dict[str, Any]) -> str:
    oc = (data.get("providers") or {}).get(PROVIDER) or {}
    tokens = oc.get("tokens") if isinstance(oc.get("tokens"), dict) else oc
    tok = (tokens or {}).get("access_token") or (tokens or {}).get("accessToken")
    if tok:
        return str(tok)
    pool = (data.get("credential_pool") or {}).get(PROVIDER) or []
    if isinstance(pool, list) and pool:
        tok = pool[0].get("access_token") or pool[0].get("accessToken")
        if tok:
            return str(tok)
    raise SystemExit("openai-codex access token missing")


def jwt_status(token: str) -> dict[str, Any]:
    import base64

    if token.count(".") < 2:
        return {"expired": True, "exp_iso": None, "plan": None}
    pad = "=" * (-len(token.split(".")[1]) % 4)
    payload = json.loads(base64.urlsafe_b64decode(token.split(".")[1] + pad))
    exp = payload.get("exp")
    dt = datetime.fromtimestamp(exp, tz=timezone.utc) if exp else None
    plan = payload.get("chatgpt_plan_type")
    if not plan:
        plan = (payload.get("https://api.openai.com/auth") or {}).get("chatgpt_plan_type")
    email = payload.get("email") or (payload.get("https://api.openai.com/profile") or {}).get("email")
    return {
        "expired": bool(dt and dt <= datetime.now(timezone.utc)),
        "exp_iso": dt.isoformat().replace("+00:00", "Z") if dt else None,
        "plan": plan,
        "has_email": bool(email),
    }


def summarize(data: dict[str, Any]) -> dict[str, Any]:
    providers = data.get("providers") or {}
    pool = data.get("credential_pool") or {}
    oc = providers.get(PROVIDER) if isinstance(providers, dict) else None
    tokens = (oc or {}).get("tokens") if isinstance(oc, dict) else None
    has_access = False
    has_refresh = False
    last_refresh = None
    auth_mode = None
    if isinstance(tokens, dict):
        has_access = bool(tokens.get("access_token") or tokens.get("accessToken"))
        has_refresh = bool(tokens.get("refresh_token") or tokens.get("refreshToken"))
    elif isinstance(oc, dict):
        has_access = bool(oc.get("access_token") or oc.get("accessToken"))
        has_refresh = bool(oc.get("refresh_token") or oc.get("refreshToken"))
    if isinstance(oc, dict):
        last_refresh = oc.get("last_refresh") or oc.get("lastRefresh")
        auth_mode = oc.get("auth_mode") or oc.get("auth_type")
    jwt = None
    try:
        jwt = jwt_status(access_token(data))
    except SystemExit:
        jwt = None
    return {
        "active_provider": data.get("active_provider"),
        "provider_ids": sorted(providers.keys()) if isinstance(providers, dict) else [],
        "pool_ids": sorted(pool.keys()) if isinstance(pool, dict) else [],
        "openai-codex": {
            "present": PROVIDER in (providers or {}),
            "has_access": has_access,
            "has_refresh": has_refresh,
            "last_refresh": last_refresh,
            "auth_mode": auth_mode,
            "jwt": jwt,
        },
    }


def backup(path: Path) -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    bak = path.with_name(path.name + f".bak-pre-codex-{stamp}")
    shutil.copy2(path, bak)
    os.chmod(bak, 0o600)
    return bak


def catalog_get(token: str, url: str = CATALOG_URL) -> dict[str, Any]:
    import urllib.request

    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "User-Agent": "hermes-cli/codex-oauth-live",
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = resp.read()
            status = resp.status
    except Exception as exc:  # noqa: BLE001 — report status only
        return {"http": None, "error": type(exc).__name__, "slugs": []}
    slugs: list[str] = []
    try:
        payload = json.loads(body.decode("utf-8"))
        models = payload.get("models") or payload.get("data") or []
        for item in models:
            if isinstance(item, str):
                slugs.append(item)
            elif isinstance(item, dict):
                slug = item.get("slug") or item.get("id") or item.get("name")
                if slug:
                    slugs.append(str(slug))
    except Exception:
        slugs = []
    return {"http": status, "slugs": slugs, "error": None}


def patch_catalog_model(path: Path, model: str = LIVE_MODEL) -> bool:
    if not path.exists():
        return False
    data = json.loads(path.read_text())
    changed = False
    if path.name == "tank-seats.json":
        for seat in data.get("seats") or []:
            if seat.get("id") == "codex-oauth":
                if seat.get("model") != model:
                    seat["model"] = model
                    changed = True
    elif path.name == "tervory-cli.json":
        for seat in (data.get("tank") or {}).get("seats") or []:
            if seat.get("id") == "codex-oauth":
                if seat.get("model") != model:
                    seat["model"] = model
                    changed = True
    else:
        for item in data.get("models") or []:
            if item.get("id") == "codex-oauth":
                if item.get("model") != model:
                    item["model"] = model
                    changed = True
    if changed:
        write_json(path, data)
    return changed


def apply_host(source_path: Path, dest_path: Path, do_backup: bool = True) -> dict[str, Any]:
    source = load_json(source_path)
    dest = load_json(dest_path) if dest_path.exists() else {}
    bak = backup(dest_path) if do_backup and dest_path.exists() else None
    merged = merge_codex(source, dest)
    write_json(dest_path, merged)
    report = {
        "source": str(source_path),
        "dest": str(dest_path),
        "backup": str(bak) if bak else None,
        "before": summarize(dest),
        "after": summarize(merged),
        "active_provider_unchanged": dest.get("active_provider") == merged.get("active_provider"),
    }
    return report


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Merge Codex OAuth into host Hermes auth.json")
    p.add_argument("--source", type=Path, default=Path(os.environ.get("CODEX_AUTH_SOURCE", str(DEFAULT_SOURCE))))
    p.add_argument("--dest", type=Path, default=Path(os.environ.get("CODEX_AUTH_DEST", str(DEFAULT_DEST))))
    p.add_argument("--no-backup", action="store_true")
    p.add_argument("--catalog", action="store_true", help="GET Codex models catalog (no completion)")
    p.add_argument("--patch-live-catalogs", action="store_true")
    p.add_argument("--model", default=LIVE_MODEL)
    args = p.parse_args(argv)

    if not args.source.exists():
        print(json.dumps({"error": "source_missing", "path": str(args.source)}))
        return 1
    report = apply_host(args.source, args.dest, do_backup=not args.no_backup)
    if args.catalog:
        token = access_token(load_json(args.dest))
        cat = catalog_get(token)
        report["catalog"] = {
            "http": cat["http"],
            "slug_count": len(cat["slugs"]),
            "slugs": cat["slugs"],
            "live_model_present": args.model in cat["slugs"],
            "stale_gpt_5_4": "gpt-5.4" in cat["slugs"],
            "error": cat["error"],
        }
    if args.patch_live_catalogs:
        patched = []
        for path in LIVE_CATALOGS:
            if patch_catalog_model(path, args.model):
                patched.append(str(path))
        report["patched_catalogs"] = patched
        report["seat_model"] = args.model
    print(json.dumps(report, indent=2))
    after = report["after"]["openai-codex"]
    jwt = after.get("jwt") or {}
    if not after.get("present") or not after.get("has_access") or jwt.get("expired"):
        return 2
    if args.catalog and report.get("catalog", {}).get("http") != 200:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
