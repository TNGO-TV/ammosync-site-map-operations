#!/usr/bin/env python3
"""Rewrite live Tank catalogs on ZA. No secrets. No paid probe. No Tiger signal."""
from __future__ import annotations

import json
import os
import shutil
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path

PLAN_PATH = Path(os.environ.get('TERVORY_TANK_SEATS', str(Path(__file__).resolve().parents[1] / 'config' / 'tank-seats.json')))
if not PLAN_PATH.exists():
    PLAN_PATH = Path('/srv/tervory/workspaces/radix/config/tank-seats.json')
PLAN = json.loads(PLAN_PATH.read_text())
RUNTIME = Path('/srv/tervory/runtime/tank')
BACKUP = RUNTIME / f'backup-phase-two-{datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")}'
NOTE = 'AUTO is off. If the selected model has no funds or does not connect, switch to the next model on the list.'
TANK_FACES = ['tisan', 'base', 'radix', 'tiger']
ML_FACES = ['market-lab']
CATALOG_PATHS = {
    'market-lab': RUNTIME / 'catalog.market-lab.5a4f90f.json',
    'base': RUNTIME / 'catalog.base.5a4f90f.json',
    'radix': RUNTIME / 'catalog.radix.5a4f90f.json',
    'tisan': RUNTIME / 'catalog.tisan.phase-two.json',
}

SONAR_TEMPLATE_ID = 'perplexity-sonar'


def load(path: Path) -> dict:
    return json.loads(path.read_text())


def clone_model(src: dict, seat: dict) -> dict:
    out = deepcopy(src)
    out['id'] = seat['id']
    out['label'] = seat['label']
    out['provider'] = seat.get('provider', src.get('provider'))
    out['model'] = seat['model']
    out['assignedWorkers'] = [face for face, ids in PLAN['faces'].items() if seat['id'] in ids]
    routing = dict(out.get('routing') or {})
    if seat['id'].startswith('perplexity-'):
        routing.update({
            'enabled': True,
            'provider': 'perplexity',
            'scope': 'hermes',
            'ranks': {'research': 10, 'general': 20, 'code': 90, 'easy': 20},
        })
        routing.pop('reason', None)
    else:
        # Selected use is allowed. AUTO is a catalog-level flag, not this bit.
        if routing.get('scope') == 'catalog-only':
            routing['enabled'] = True
            routing['scope'] = 'hermes'
            routing.setdefault('provider', seat['provider'] if seat['provider'] != 'xai' else 'xai-api')
            routing.setdefault('ranks', {'general': 40, 'code': 40, 'research': 50, 'easy': 30})
            routing.pop('reason', None)
    out['routing'] = routing
    out['failoverNote'] = NOTE
    return out


def rewrite(src: dict, faces: list[str]) -> dict:
    by_id = {m['id']: m for m in src.get('models') or []}
    if SONAR_TEMPLATE_ID not in by_id:
        raise SystemExit('catalog missing perplexity-sonar template')
    models = []
    wanted = []
    for face in faces:
        for sid in PLAN['faces'][face]:
            if sid not in wanted:
                wanted.append(sid)
    for sid in wanted:
        seat = next(s for s in PLAN['seats'] if s['id'] == sid)
        template = by_id.get(sid) or by_id.get(SONAR_TEMPLATE_ID if sid.startswith('perplexity-') else sid)
        if template is None:
            # copy a same-provider sibling
            sibling = next((m for m in src['models'] if m.get('provider') == seat['provider'] or (seat['id'].startswith('openai') and m['id'].startswith('openai')) or (seat['id'].startswith('gemini') and m['id'].startswith('gemini')) or (seat['id'].startswith('deepseek') and m['id'].startswith('deepseek')) or (seat['id'].startswith('grok') and m['id'].startswith('grok'))), None)
            if sibling is None:
                raise SystemExit('no template for ' + sid)
            template = sibling
        models.append(clone_model(template, seat))
    workers = {}
    for face in faces:
        existing = (src.get('workers') or {}).get(face) or {}
        workers[face] = {
            'enabled': True if face != 'tiger' else False,
            'container': existing.get('container', 'hermes-' + face),
            'homeAuthority': existing.get('homeAuthority', 'ZA existing home' if face != 'tiger' else 'Boston only; requires remote host adapter and canonical-home verification'),
        }
    return {
        'version': src.get('version', 1),
        'auto': {'enabled': False, 'note': NOTE},
        'failoverOn': PLAN['failoverOn'],
        'failover': {face: PLAN['faces'][face] for face in faces},
        'models': models,
        'workers': workers,
    }


def patch_tank_py(text: str) -> str:
    old_init = "        self.models = catalog_data['models']\n        self.workers = catalog_data.get('workers', {})"
    new_init = "        self.models = catalog_data['models']\n        self.workers = catalog_data.get('workers', {})\n        self.auto_enabled = bool((catalog_data.get('auto') or {}).get('enabled'))"
    if old_init not in text:
        raise SystemExit('tank.py init anchor missing')
    text = text.replace(old_init, new_init, 1)
    old_choices = "        for seat in self.models:\n            fingerprint=self.preflight(worker,seat)"
    new_choices = "        for seat in self.models:\n            assigned=seat.get('assignedWorkers')\n            if assigned and worker not in assigned: continue\n            fingerprint=self.preflight(worker,seat)"
    if old_choices not in text:
        raise SystemExit('tank.py choices anchor missing')
    text = text.replace(old_choices, new_choices, 1)
    old_exec = "        choices=self.choices(worker,prompt,allow_unverified=probe)\n        if seat_id: choices=[s for s in choices if s['id']==seat_id]\n        if not choices: raise RuntimeError('no_ready_seat')"
    new_exec = """        if not seat_id and not getattr(self,'auto_enabled',False):
            raise RuntimeError('concrete_tank_model_required')
        ready=self.choices(worker,prompt,allow_unverified=probe)
        if seat_id:
            order=[seat_id]+[m['id'] for m in self.models if m['id']!=seat_id and (not m.get('assignedWorkers') or worker in m.get('assignedWorkers'))]
            by_id={s['id']:s for s in ready}
            choices=[by_id[i] for i in order if i in by_id]
        else:
            choices=ready
        if not choices: raise RuntimeError('no_ready_seat')"""
    if old_exec not in text:
        raise SystemExit('tank.py execute anchor missing')
    return text.replace(old_exec, new_exec, 1)


def main() -> None:
    if not RUNTIME.is_dir():
        raise SystemExit('not on ZA tank runtime')
    BACKUP.mkdir(parents=True, exist_ok=True)
    for src in CATALOG_PATHS.values():
        if src.exists():
            shutil.copy2(src, BACKUP / src.name)
    ml_src = load(CATALOG_PATHS['market-lab']) if CATALOG_PATHS['market-lab'].exists() else load(RUNTIME / 'catalog.radix.5a4f90f.json')
    tisan_src_path = Path('/srv/tervory/releases/tank-runner/a8596f8-ordinary-files-candidate/config/tank.json')
    tisan_src = load(tisan_src_path) if tisan_src_path.exists() else load(RUNTIME / 'catalog.radix.5a4f90f.json')
    base_src = load(CATALOG_PATHS['base']) if CATALOG_PATHS['base'].exists() else tisan_src
    radix_src = load(CATALOG_PATHS['radix']) if CATALOG_PATHS['radix'].exists() else tisan_src
    catalogs = {
        'market-lab': rewrite(ml_src, ML_FACES),
        'base': rewrite(base_src, ['base']),
        'radix': rewrite(radix_src, ['radix']),
        'tisan': rewrite(tisan_src, ['tisan']),
    }
    # Radix catalog historically listed every face; keep Tisan/Base/Tiger seats out of ML.
    for name, data in catalogs.items():
        path = CATALOG_PATHS[name]
        path.write_text(json.dumps(data, indent=2) + '\n')
        os.chmod(path, 0o600)
        print('wrote', path, 'models', [m['id'] for m in data['models']])

    overlay = Path('/srv/tervory/runtime/tank/phase-two-overlay/lib/tank')
    overlay.parent.mkdir(parents=True, exist_ok=True)
    src_tank = Path('/srv/tervory/releases/tank-runner/tisan-status-supersession-20260928/lib/tank')
    if not src_tank.is_dir():
        src_tank = Path('/srv/tervory/releases/tank-runner/7a09b87-ordinary-guidance-fix/lib/tank')
    if overlay.exists():
        shutil.rmtree(overlay)
    shutil.copytree(src_tank, overlay)
    for p in [overlay, *overlay.rglob('*')]:
        try:
            os.chmod(p, 0o755 if p.is_dir() else 0o644)
        except OSError:
            pass
    tank_py = overlay / 'tank.py'
    tank_py.write_text(patch_tank_py(tank_py.read_text()))
    print('patched', tank_py)


if __name__ == '__main__':
    main()
