"""Install task-specific, private user units; never activates production writers."""
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess

ROOT = Path('/srv/ammosync/runtime/migration-20260908')
RELEASE = Path('/srv/ammosync/workspaces/tervory-vps-runtime')
PACKAGE = ROOT / 'package'
UNITS = Path('/home/ammosync/.config/systemd/user')
UNITS.mkdir(parents=True, exist_ok=True)
if not (ROOT / 'tervory-candidate/storage.json').is_file() or not (ROOT / 'tervory-validation/storage.json').is_file():
    raise SystemExit('Verified candidate and initialized acceptance ledger are required')
db = sqlite3.connect('file:' + str(ROOT / 'tervory-candidate/engine.sqlite') + '?mode=ro', uri=True)
actors = db.execute('SELECT DISTINCT received_by_user_id FROM tervory_source_files').fetchall()
db.close()
if len(actors) != 1 or not actors[0][0]:
    raise SystemExit('Cannot establish the existing engine owner')
actor = actors[0][0]
if any(c not in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-:' for c in actor):
    raise SystemExit('Unexpected owner identity format')

def private(path, text):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as out: out.write(text)

for name, port in [('candidate', 8808), ('validation', 8809)]:
    private(ROOT / (name + '.env'), '\n'.join([
        'TERVORY_RELEASE=' + str(RELEASE),
        'TERVORY_DATA_DIR=' + str(ROOT / ('tervory-' + name)),
        'TERVORY_WORKER_ACTOR_ID=' + actor, 'TERVORY_API_ACTOR_ID=' + actor,
        'TERVORY_API_TOKEN=' + secrets.token_urlsafe(32),
        'TERVORY_API_PORT=' + str(port),
        'TERVORY_ADAPTER_MODULE=' + str(RELEASE / 'adapters/linux/runtime.mjs'), '',
    ]))

def unit(name, description, command, environment='', condition=''):
    path = UNITS / (name + '.service')
    if path.exists(): raise SystemExit('Unit already exists: ' + name)
    path.write_text(f'''[Unit]
Description={description}
{condition}
[Service]
Type=simple
WorkingDirectory={ROOT}
{environment}
ExecStart={command}
Restart=on-failure
RestartSec=3
TimeoutStopSec=150
KillMode=control-group
NoNewPrivileges=yes
UMask=0077
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=default.target
''')

node = '/usr/local/bin/node --experimental-strip-types '
unit('ammosync-tervory-standby-api', 'AmmoSync real Tervory candidate (read-only)', node + str(PACKAGE / 'standby-api.mjs'), 'EnvironmentFile=' + str(ROOT / 'candidate.env'))
unit('ammosync-tervory-validation-api', 'AmmoSync isolated real-source acceptance API', node + str(RELEASE / 'scripts/api.mjs'), 'EnvironmentFile=' + str(ROOT / 'validation.env'))
unit('ammosync-tervory-validation-worker', 'AmmoSync isolated real-source acceptance worker', node + str(RELEASE / 'scripts/worker.mjs'), 'EnvironmentFile=' + str(ROOT / 'validation.env'))
unit('ammosync-tervory-worker', 'AmmoSync Tervory production worker (not commissioned)', node + str(RELEASE / 'scripts/worker.mjs'), 'EnvironmentFile=' + str(ROOT / 'candidate.env'), 'ConditionPathExists=' + str(ROOT / 'FINAL_WRITER_CUTOVER_VERIFIED'))
unit('ammosync-market-lab-observer', 'AmmoSync Market Lab private preserved-state observer', '/usr/local/bin/node ' + str(PACKAGE / 'market-lab/market-lab-observer.mjs'), '\n'.join([
    'Environment=MARKET_LAB_REPO=/srv/ammosync/workspaces/market-lab-vps-runtime',
    'Environment=MARKET_LAB_DATA=' + str(ROOT / 'market-lab'),
    'Environment=MARKET_LAB_HEALTH_PORT=8792',
]))
subprocess.run(['systemctl', '--user', 'daemon-reload'], check=True)
subprocess.run(['systemctl', '--user', 'enable', '--now', 'ammosync-tervory-standby-api.service', 'ammosync-market-lab-observer.service'], check=True)
print('Installed units; enabled standby API and read-only Market Lab observer only')
