#!/usr/bin/env python3
"""One narrowly scoped administrator step after the NEW backend DNS is ready.

Does not edit DNS, firewall, website services, cloud writer state or sudo policy.
--check-files verifies the prepared artifacts without root or side effects.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import pwd
import shutil
import socket
import subprocess

ROOT = Path('/srv/ammosync/runtime/migration-20260908/backend-https')
DESTINATION = Path('/usr/local/libexec/ammosync-caddy')
HOST = 'tervory-api.ammosync.co.za'
EXPECTED_IP = '41.222.36.225'
FILES = {
    ROOT / 'bin/caddy': 'b7105518e3ed1c0761f232e44fc09345535533c9cb0abf0e12809416c7ac64d9',
    ROOT / 'config/Caddyfile.auto-https': '4cf694265eebb4d7db33579800c2cfdfcc091ebcd96b572c84447b46769c25de',
    ROOT / 'config/ammosync-tervory-https.service': '931964c549064accfe16828bc71bef51b4508a49fd01d344510e76d002d57f4d',
}

def sha(path):
    with path.open('rb') as source: return hashlib.file_digest(source, 'sha256').hexdigest()

def real(path):
    if path.resolve(strict=True) != path or path.is_symlink():
        raise RuntimeError('Canonical path required: ' + str(path))

def checked_files():
    for path, expected in FILES.items():
        real(path)
        if not path.is_file() or sha(path) != expected:
            raise RuntimeError('Prepared file differs from reviewed hash: ' + str(path))

def owner_command(*command):
    uid = pwd.getpwnam('ammosync').pw_uid
    return subprocess.run(['runuser', '-u', 'ammosync', '--', 'env',
        'XDG_RUNTIME_DIR=/run/user/' + str(uid),
        'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/' + str(uid) + '/bus',
        *command], check=True, text=True, capture_output=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-files', action='store_true')
    args = parser.parse_args()
    checked_files()
    if args.check_files:
        print(json.dumps({'preparedArtifacts':'VERIFIED','dnsChanged':False,'publicListenerStarted':False}))
        return
    if os.geteuid() != 0:
        raise SystemExit('Run this reviewed installer in the EXISTING VPS administrator console as root. ammosync has no sudo permission.')
    if socket.gethostname() != 'dev.ammosync.co.za':
        raise RuntimeError('This installer is only for the verified AmmoSync VPS')
    # Native DNS resolver bypasses the local /etc/hosts alias. A CNAME or AAAA
    # still pointing at a website is not an acceptable backend assignment.
    code = '''const dns=require('node:dns').promises;
const host='tervory-api.ammosync.co.za';
const optional=async type=>{try{return await dns.resolve(host,type)}catch(e){if(['ENODATA','ENOTFOUND'].includes(e.code))return [];throw e}};
(async()=>{const [a,aaaa,cname]=await Promise.all([optional('A'),optional('AAAA'),optional('CNAME')]);
process.stdout.write(JSON.stringify({a,aaaa,cname}));})().catch(()=>process.exit(1));'''
    dns = json.loads(subprocess.check_output(['/usr/local/bin/node','-e',code], text=True, timeout=30))
    if set(dns['a']) != {EXPECTED_IP} or dns['aaaa'] or dns['cname']:
        raise RuntimeError('Dedicated backend DNS is not ready; no host changes were made')
    occupied = subprocess.check_output(['ss','-ltnH','( sport = :80 or sport = :443 )'], text=True).strip()
    if occupied:
        raise RuntimeError('Port 80 or 443 already has a listener; refusing to disturb it')
    if not shutil.which('setcap'):
        raise RuntimeError('setcap must be available; no package installation is performed')
    owner = pwd.getpwnam('ammosync')
    unit_dir = Path(owner.pw_dir) / '.config/systemd/user'
    real(unit_dir)
    target_unit = unit_dir / 'ammosync-tervory-https.service'
    source_unit = ROOT / 'config/ammosync-tervory-https.service'
    if target_unit.exists():
        real(target_unit)
        if sha(target_unit) != FILES[source_unit]:
            raise RuntimeError('An unrelated HTTPS unit exists; refusing to overwrite it')
    if DESTINATION.exists():
        real(DESTINATION)
        if sha(DESTINATION) != FILES[ROOT/'bin/caddy']:
            raise RuntimeError('An unrelated binary exists; refusing to overwrite it')
    if DESTINATION.parent.exists():
        real(DESTINATION.parent)
    else:
        real(DESTINATION.parent.parent)
        DESTINATION.parent.mkdir(mode=0o755)
    if not DESTINATION.exists():
        with (ROOT/'bin/caddy').open('rb') as source, DESTINATION.open('xb') as target:
            shutil.copyfileobj(source,target)
    os.chown(DESTINATION,0,0);os.chmod(DESTINATION,0o755)
    if sha(DESTINATION) != FILES[ROOT/'bin/caddy']:
        raise RuntimeError('Installed binary verification failed')
    # Only binding low TCP ports is granted. No sudo rule or general root access.
    subprocess.run(['setcap','cap_net_bind_service=ep',str(DESTINATION)],check=True)
    if not target_unit.exists():
        with source_unit.open('rb') as source, target_unit.open('xb') as target:
            shutil.copyfileobj(source,target)
        os.chown(target_unit,owner.pw_uid,owner.pw_gid);os.chmod(target_unit,0o600)
    gate=ROOT/'BACKEND_DNS_VERIFIED'
    if not gate.exists():
        with gate.open('x') as target:
            json.dump({'verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'hostname':HOST,'dns':dns,'websiteDnsEditedByInstaller':False},target)
        os.chown(gate,owner.pw_uid,owner.pw_gid);os.chmod(gate,0o600)
    owner_command('systemctl','--user','daemon-reload')
    owner_command('systemctl','--user','enable','--now','ammosync-tervory-https.service')
    receipt={'installedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'hostname':HOST,'origin':'https://'+HOST,'binarySha256':sha(DESTINATION),
        'capability':'cap_net_bind_service=ep','dns':dns,'writerActivated':False,
        'publicCertificateAndWebsiteConnectivity':'PENDING_AGENT_VERIFICATION'}
    path=ROOT/'receipts/administrator-install.json'
    with path.open('x') as out:json.dump(receipt,out,indent=2);out.write('\n')
    os.chown(path,owner.pw_uid,owner.pw_gid);os.chmod(path,0o600)
    print(json.dumps(receipt))

if __name__ == '__main__':
    main()
