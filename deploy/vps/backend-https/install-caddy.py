#!/usr/bin/env python3
"""Install pinned Caddy privately; do not issue certificates or start listeners."""
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import tarfile
from datetime import datetime, timezone

ROOT = Path('/srv/ammosync/runtime/migration-20260908/backend-https')
VERSION = '2.11.4'
ARCHIVE = 'caddy_2.11.4_linux_amd64.tar.gz'
CHECKSUMS = 'caddy_2.11.4_checksums.txt'
ARCHIVE_SHA256 = '527fbf917c39189a1e3b31d34fa955601680b2d5c8055d2a87b8b9588dec7bb9'
CHECKSUMS_SHA256 = '7bfa272f3ece3ac987c1e06cd3c0acf126749d88110c20d7b83dcea3caaf0080'
BASE = 'https://github.com/caddyserver/caddy/releases/download/v2.11.4/'

def sha(path, algorithm='sha256'):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()

def main():
    os.umask(0o077)
    if platform.system() != 'Linux' or platform.machine() != 'x86_64':
        raise RuntimeError('Linux x86_64 required')
    ROOT.mkdir(mode=0o700)
    for name in ['downloads', 'bin', 'certs', 'config', 'state', 'receipts']:
        (ROOT / name).mkdir(mode=0o700)
    for filename, expected in [(CHECKSUMS, CHECKSUMS_SHA256), (ARCHIVE, ARCHIVE_SHA256)]:
        target = ROOT / 'downloads' / filename
        subprocess.run(['curl', '--fail', '--location', '--proto', '=https', '--tlsv1.2',
            '--silent', '--show-error', '--max-time', '180', BASE + filename, '-o', str(target)], check=True)
        if sha(target) != expected:
            raise RuntimeError('Official release digest mismatch: ' + filename)
    finish_install()

def finish_install():
    if sha(ROOT / 'downloads' / ARCHIVE) != ARCHIVE_SHA256 or sha(ROOT / 'downloads' / CHECKSUMS) != CHECKSUMS_SHA256:
        raise RuntimeError('Pinned release digest mismatch')
    archive_sha512 = sha(ROOT / 'downloads' / ARCHIVE, 'sha512')
    lines = (ROOT / 'downloads' / CHECKSUMS).read_text().splitlines()
    if not any(line.split() == [archive_sha512, ARCHIVE] for line in lines):
        raise RuntimeError('Archive missing from verified release checksums')
    binary = ROOT / 'bin/caddy'
    with tarfile.open(ROOT / 'downloads' / ARCHIVE, 'r:gz') as archive:
        member = archive.getmember('caddy')
        if not member.isfile():
            raise RuntimeError('Expected regular Caddy executable')
        with archive.extractfile(member) as source, binary.open('xb') as output:
            while chunk := source.read(1024 * 1024):
                output.write(chunk)
    binary.chmod(0o700)
    version = subprocess.check_output([str(binary), 'version'], text=True).strip()
    if not version.startswith('v' + VERSION + ' '):
        raise RuntimeError('Caddy version mismatch')
    receipt = {'schema': 'tervory-private-caddy-install-v1', 'completedAt': datetime.now(timezone.utc).isoformat(),
        'hostname': platform.node(), 'binary': str(binary), 'binarySha256': sha(binary), 'version': version,
        'archive': {'url': BASE + ARCHIVE, 'sha256': ARCHIVE_SHA256, 'sha512': archive_sha512},
        'checksums': {'url': BASE + CHECKSUMS, 'sha256': CHECKSUMS_SHA256},
        'certificateIssued': False, 'dnsChanged': False, 'listenerStarted': False,
        'certbotInstalled': False, 'reasonNoCertbot': 'Authoritative DNS is domains.co.za; no verified DNS automation credentials or supported provider method are available.'}
    (ROOT / 'receipts/installation.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps(receipt))

if __name__ == '__main__':
    main()
