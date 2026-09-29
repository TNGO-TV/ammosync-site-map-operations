#!/usr/bin/env python3
"""Make ChatGPT Codex OAuth visible to host Hermes without flipping the active seat.

Source of truth is Tank secrets (`/srv/tervory/secrets/hermes-auth.json`).
Host Hermes CLI reads `/home/ammosync/.hermes/auth.json`, which can lag.

This merge:
- copies `providers.openai-codex` and `credential_pool.openai-codex`
- optionally sets `active_provider` to `openai-codex` when the owner names Codex as default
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
CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex"
CATALOG_URL = "https://chatgpt.com/backend-api/codex/models?client_version=99.0.0"
DEFAULT_SOURCE = Path("/srv/tervory/secrets/hermes-auth.json")
DEFAULT_DEST = Path.home() / ".hermes" / "auth.json"
DEFAULT_CONFIG = Path.home() / ".hermes" / "config.yaml"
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


def merge_codex(
    source: dict[str, Any],
    dest: dict[str, Any],
    *,
    active_provider: str | None = None,
) -> dict[str, Any]:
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
    if active_provider:
        out["active_provider"] = active_provider
    elif "active_provider" in dest:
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


def set_hermes_config_defaults(
    text: str,
    model: str = LIVE_MODEL,
    provider: str = PROVIDER,
    base_url: str = CODEX_BASE_URL,
) -> tuple[str, bool]:
    """Rewrite the first uncommented model.default / provider / base_url only."""
    lines = text.splitlines(keepends=True)
    in_model = False
    seen = {"default": False, "provider": False, "base_url": False}
    changed = False
    out: list[str] = []
    replacements = {
        "default": f'default: "{model}"',
        "provider": f'provider: "{provider}"',
        "base_url": f"base_url: {base_url}",
    }
    for line in lines:
        raw = line[:-1] if line.endswith("\n") else line
        nl = "\n" if line.endswith("\n") else ""
        stripped = raw.strip()
        if raw and not raw[0].isspace() and stripped.endswith(":") and not stripped.startswith("#"):
            in_model = stripped == "model:"
        key = stripped.split(":", 1)[0] if stripped and not stripped.startswith("#") else ""
        if in_model and key in seen and not seen[key]:
            indent = raw[: len(raw) - len(raw.lstrip())]
            line = f"{indent}{replacements[key]}{nl}"
            seen[key] = True
            changed = True
        out.append(line)
    return "".join(out), changed


def prefer_codex_faces(plan: dict[str, Any], seat_id: str = "codex-oauth") -> dict[str, Any]:
    out = deepcopy(plan)
    out["defaultSeat"] = seat_id
    for face, ids in list((out.get("faces") or {}).items()):
        if face == "market-lab" or not isinstance(ids, list) or seat_id not in ids:
            continue
        out["faces"][face] = [seat_id] + [i for i in ids if i != seat_id]
    return out


def _reorder_failover(mapping: dict[str, Any], seat_id: str) -> bool:
    changed = False
    for face, ids in list(mapping.items()):
        if face == "market-lab" or not isinstance(ids, list) or seat_id not in ids:
            continue
        new_ids = [seat_id] + [i for i in ids if i != seat_id]
        if new_ids != ids:
            mapping[face] = new_ids
            changed = True
    return changed


def patch_catalog_model(path: Path, model: str = LIVE_MODEL, default_seat: str = "codex-oauth") -> bool:
    if not path.exists():
        return False
    data = json.loads(path.read_text())
    changed = False
    if path.name == "tank-seats.json":
        preferred = prefer_codex_faces(data, default_seat)
        if preferred != data:
            data = preferred
            changed = True
        for seat in data.get("seats") or []:
            if seat.get("id") == "codex-oauth" and seat.get("model") != model:
                seat["model"] = model
                changed = True
    elif path.name == "tervory-cli.json":
        tank = data.setdefault("tank", {})
        if tank.get("defaultSeat") != default_seat:
            tank["defaultSeat"] = default_seat
            changed = True
        failover = tank.get("failover")
        if isinstance(failover, dict) and _reorder_failover(failover, default_seat):
            changed = True
        for seat in tank.get("seats") or []:
            if seat.get("id") == "codex-oauth" and seat.get("model") != model:
                seat["model"] = model
                changed = True
    else:
        if data.get("defaultSeat") != default_seat:
            data["defaultSeat"] = default_seat
            changed = True
        failover = data.get("failover")
        if isinstance(failover, dict) and _reorder_failover(failover, default_seat):
            changed = True
        for item in data.get("models") or []:
            if item.get("id") == "codex-oauth" and item.get("model") != model:
                item["model"] = model
                changed = True
    if changed:
        write_json(path, data)
    return changed


def apply_host(
    source_path: Path,
    dest_path: Path,
    do_backup: bool = True,
    active_provider: str | None = None,
) -> dict[str, Any]:
    source = load_json(source_path)
    dest = load_json(dest_path) if dest_path.exists() else {}
    bak = backup(dest_path) if do_backup and dest_path.exists() else None
    merged = merge_codex(source, dest, active_provider=active_provider)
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


def apply_config(config_path: Path, model: str = LIVE_MODEL) -> dict[str, Any]:
    if not config_path.exists():
        return {"path": str(config_path), "changed": False, "missing": True}
    bak = backup(config_path)
    text = config_path.read_text()
    rewritten, changed = set_hermes_config_defaults(text, model=model)
    if changed:
        tmp = config_path.with_suffix(config_path.suffix + ".tmp")
        tmp.write_text(rewritten)
        os.chmod(tmp, config_path.stat().st_mode & 0o777)
        tmp.replace(config_path)
    return {"path": str(config_path), "changed": changed, "backup": str(bak), "missing": False}


def set_active_only(path: Path, provider: str = PROVIDER) -> dict[str, Any]:
    if not path.exists():
        return {"path": str(path), "changed": False, "missing": True}
    data = load_json(path)
    before = data.get("active_provider")
    if before == provider:
        return {"path": str(path), "changed": False, "missing": False, "active_provider": provider}
    bak = backup(path)
    data["active_provider"] = provider
    data["updated_at"] = _now()
    write_json(path, data)
    return {
        "path": str(path),
        "changed": True,
        "missing": False,
        "backup": str(bak),
        "before": before,
        "active_provider": provider,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Merge Codex OAuth into host Hermes auth.json")
    p.add_argument("--source", type=Path, default=Path(os.environ.get("CODEX_AUTH_SOURCE", str(DEFAULT_SOURCE))))
    p.add_argument("--dest", type=Path, default=Path(os.environ.get("CODEX_AUTH_DEST", str(DEFAULT_DEST))))
    p.add_argument("--no-backup", action="store_true")
    p.add_argument("--catalog", action="store_true", help="GET Codex models catalog (no completion)")
    p.add_argument("--patch-live-catalogs", action="store_true")
    p.add_argument("--set-default", action="store_true", help="Make openai-codex the active/default provider")
    p.add_argument("--config", type=Path, default=Path(os.environ.get("CODEX_AUTH_CONFIG", str(DEFAULT_CONFIG))))
    p.add_argument("--model", default=LIVE_MODEL)
    args = p.parse_args(argv)

    if not args.source.exists():
        print(json.dumps({"error": "source_missing", "path": str(args.source)}))
        return 1
    report = apply_host(
        args.source,
        args.dest,
        do_backup=not args.no_backup,
        active_provider=PROVIDER if args.set_default else None,
    )
    if args.set_default:
        report["secrets_active"] = set_active_only(args.source, PROVIDER)
        if args.config.exists():
            report["config"] = apply_config(args.config, model=args.model)
        else:
            report["config"] = {"path": str(args.config), "changed": False, "missing": True}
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
        report["default_seat"] = "codex-oauth"
    print(json.dumps(report, indent=2))
    after = report["after"]["openai-codex"]
    jwt = after.get("jwt") or {}
    if not after.get("present") or not after.get("has_access") or jwt.get("expired"):
        return 2
    if args.set_default and report["after"].get("active_provider") != PROVIDER:
        return 4
    if args.catalog and report.get("catalog", {}).get("http") != 200:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
