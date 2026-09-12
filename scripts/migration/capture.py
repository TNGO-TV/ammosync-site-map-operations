"""Bounded capture of the actual Sites binding; requires a drained pause.

Credential comes from private runtime environment, never command arguments.
Two complete identical scans are required; pagination alone is NOT a snapshot.
"""
import datetime
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request

BASE = 'https://ammosync.co.za/api/owner/migration-export'


def request(**params):
    req = urllib.request.Request(BASE + '?' + urllib.parse.urlencode(params),
        headers={'Authorization': 'Bearer ' + os.environ['AMMOSYNC_MIGRATION_TOKEN'],
                 'User-Agent': 'AmmoSync-Migration/1.0'})
    return urllib.request.urlopen(req, timeout=90)


def get(**params):
    with request(**params) as response:
        return json.load(response)


def paused():
    status = get(action='status')
    now = datetime.datetime.now(datetime.timezone.utc)
    start = datetime.datetime.fromisoformat(status['pauseFrom'].replace('Z', '+00:00'))
    end = datetime.datetime.fromisoformat(status['pauseUntil'].replace('Z', '+00:00'))
    if not status['paused'] or (now-start).total_seconds() < 180 or (end-now).total_seconds() < 120:
        raise RuntimeError('Need drained pause with at least 120 seconds remaining')
    return status


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'))


def capture(root):
    root = pathlib.Path(root)
    root.mkdir(mode=0o700)  # fails if destination exists
    (root / 'tables').mkdir()
    (root / 'objects').mkdir()
    start = paused()
    schema = get(action='schema')
    (root / 'schema.json').write_text(canonical(schema))
    checks = {}
    for scan in range(2):
        def scan_table(table):
            paused()
            path = root / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
            digest = hashlib.sha256()
            offset = 0
            target = path.open('x') if scan == 0 else None
            try:
                while offset is not None:
                    page = get(action='table', table=table, offset=offset)
                    data = canonical(page) + '\n'
                    digest.update(data.encode())
                    if target:
                        target.write(data)
                    next_offset = page['nextOffset']
                    if next_offset is not None and next_offset <= offset:
                        raise RuntimeError('pagination did not advance')
                    offset = next_offset
            finally:
                if target:
                    target.close()
            if scan == 0:
                checks[table] = digest.hexdigest()
            elif checks[table] != digest.hexdigest():
                raise RuntimeError('Live data changed; capture is NOT consistent')
        tables = sorted(s['name'] for s in schema['schema'] if s['type'] == 'table')
        with ThreadPoolExecutor(max_workers=4) as pool:
            for index, _ in enumerate(pool.map(scan_table, tables), 1):
                if index % 16 == 0:
                    print('Database scan', scan + 1, ':', index, '/', len(tables), 'tables', flush=True)
        print('Completed database scan', scan + 1, flush=True)
    after = get(action='schema')
    if (schema['schema'], schema['sequences']) != (after['schema'], after['sequences']):
        raise RuntimeError('Schema or sequence changed')
    objects = get(action='objects')
    (root / 'objects.json').write_text(canonical(objects))
    seen = {}
    for obj in objects['references']:
        paused()
        key = obj['key']
        if key in seen:
            if seen[key] != obj:
                raise RuntimeError('Conflicting object ledger references')
            continue
        seen[key] = obj
        name = hashlib.sha256(key.encode()).hexdigest()
        metadata = get(action='object', key=key, metadata='1')
        (root / 'objects' / (name + '.json')).write_text(canonical(metadata))
        digest = hashlib.sha256()
        size = 0
        with request(action='object', key=key) as response, (root / 'objects' / (name + '.bin')).open('xb') as out:
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > obj['size']:
                    raise RuntimeError('Object exceeds ledger size')
                digest.update(chunk)
                out.write(chunk)
        if digest.hexdigest() != obj['sha256'] or size != obj['size']:
            raise RuntimeError('Object integrity mismatch')
        if metadata != get(action='object', key=key, metadata='1'):
            raise RuntimeError('Object metadata changed during capture')
    end = paused()
    if (start['pauseFrom'], start['pauseUntil']) != (end['pauseFrom'], end['pauseUntil']):
        raise RuntimeError('Pause generation changed')
    if objects != get(action='objects'):
        raise RuntimeError('Object references changed')
    receipt = {'status': 'CAPTURE_VERIFIED', 'source': BASE, 'bindings': ['DB', 'RESEARCH_EVIDENCE'],
        'consistency': 'drained application pause and two identical complete scans; not a native D1 transaction snapshot',
        'pause': start, 'table_sha256': checks, 'schema_start_bookmark': schema.get('bookmark'),
        'schema_end_bookmark': after.get('bookmark'), 'completed_at': datetime.datetime.now(datetime.timezone.utc).isoformat()}
    (root / 'capture-receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('Capture verified:', len(checks), 'tables;', len(seen), 'objects', flush=True)


if __name__ == '__main__':
    capture(sys.argv[1])
