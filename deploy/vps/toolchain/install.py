#!/usr/bin/env python3
"""Install pinned user-private VPS tools. Never authenticates or starts engines."""
import hashlib
import json
import os
import pathlib
import platform
import subprocess
import tarfile
import urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path('/srv/ammosync/runtime/migration-20260908/toolchain')
CONFIG = ROOT.parent / 'market-lab-gcloud'
NODE_NAME = 'node-v24.19.0-linux-x64.tar.xz'
NODE_SHA = '14b342e71204f811bde6153be8e04b62aef63c236fef92b55f9c83154b409647'
GCLOUD_NAME = 'google-cloud-cli-linux-x86_64.tar.gz'
GCLOUD_SHA = '22b5fdd0ff16adf8bb4e02e025365eb5c373922e181c768a46b973d3a8bb2eea'
ITEMS = [
    (NODE_NAME, 'https://nodejs.org/dist/v24.19.0/' + NODE_NAME, NODE_SHA, 'node-v24.19.0-linux-x64'),
    (GCLOUD_NAME, 'https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/' + GCLOUD_NAME, GCLOUD_SHA, 'google-cloud-sdk'),
]

def download(url, target):
    if not url.startswith('https://'):
        raise ValueError('HTTPS required')
    request = urllib.request.Request(url, headers={'User-Agent': 'AmmoSync-VPS-Dependency-Install/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response, target.open('xb') as output:
        if not response.url.startswith('https://'):
            raise ValueError('HTTPS downgrade refused')
        while chunk := response.read(1024 * 1024):
            output.write(chunk)

def file_sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def main():
    os.umask(0o077)
    if platform.system() != 'Linux' or platform.machine() != 'x86_64':
        raise RuntimeError('Linux x86_64 required')
    if ROOT.exists():
        raise RuntimeError('NEW toolchain directory required; existing installation left untouched')
    ROOT.mkdir(mode=0o700)
    downloads = ROOT / 'downloads'
    downloads.mkdir(mode=0o700)
    archive_receipts = []
    for filename, url, expected, directory in ITEMS:
        archive = downloads / filename
        download(url, archive)
        actual = file_sha(archive)
        if actual != expected:
            raise RuntimeError(f'{filename}: checksum mismatch; nothing extracted')
        with tarfile.open(archive, 'r:*') as bundle:
            for member in bundle.getmembers():
                parts = pathlib.PurePosixPath(member.name).parts
                if not parts or parts[0] != directory:
                    raise RuntimeError('Unexpected archive root')
            bundle.extractall(ROOT, filter='data')
        archive_receipts.append({'url': url, 'sha256': actual, 'bytes': archive.stat().st_size,
                                 'installedDirectory': str(ROOT / directory)})
    if CONFIG.exists():
        if CONFIG.is_symlink() or not CONFIG.is_dir() or CONFIG.stat().st_mode & 0o077:
            raise RuntimeError('Private real SDK directory required')
    else:
        CONFIG.mkdir(mode=0o700)
    finish_receipt(archive_receipts)

def finish_receipt(archive_receipts):
    node = ROOT / ITEMS[0][3] / 'bin/node'
    gcloud = ROOT / ITEMS[1][3] / 'bin/gcloud'
    env = {**os.environ, 'CLOUDSDK_CONFIG': str(CONFIG), 'CLOUDSDK_CORE_DISABLE_USAGE_REPORTING': 'true',
           'CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK': 'true', 'CLOUDSDK_CORE_DISABLE_PROMPTS': '1'}
    node_version = subprocess.check_output([str(node), '--version'], text=True).strip()
    gcloud_version = json.loads(subprocess.check_output([str(gcloud), 'version', '--format=json'], env=env, text=True))
    if node_version != 'v24.19.0' or gcloud_version.get('Google Cloud SDK') != '583.0.0':
        raise RuntimeError('Installed version mismatch')
    receipt = {'schema': 'ammosync-private-runtime-tools-v1', 'completedAt': datetime.now(timezone.utc).isoformat(),
        'hostname': platform.node(), 'nodePath': str(node), 'nodeVersion': node_version,
        'gcloudPath': str(gcloud), 'gcloudVersion': gcloud_version, 'cloudSdkConfigDirectory': str(CONFIG),
        'archives': archive_receipts, 'authenticated': False, 'enginesStarted': False,
        'systemNodeChanged': False, 'shellProfileChanged': False}
    (ROOT / 'INSTALL_RECEIPT.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps(receipt))

if __name__ == '__main__':
    main()
