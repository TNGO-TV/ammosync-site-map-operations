#!/usr/bin/env python3
"""Bounded page-digest delta capture into a NEW private directory.

No processing occurs here. A coordinator must establish the actual drained
application pause. The transport token is read only from the environment.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import threading
import urllib.parse
import urllib.request

BASE = 'https://ammosync.co.za/api/owner/migration-export'
DIGEST_FORMAT = 'sha256-utf8-json-array-table-columns-rows-nextOffset-v1'
PAGE_SIZE = 1000


def canonical(value):
    # Preserve original capture.py's JSONL and table_sha256 format.
    return json.dumps(value, sort_keys=True, separators=(',', ':'))


def page_digest(page):
    data = [page['table'], page['columns'], page['rows'], page['nextOffset']]
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf8')).hexdigest()


def file_hash(path):
    with open(path, 'rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def private_open(path, mode='wb'):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    return os.fdopen(descriptor, mode)


def write_json(path, value):
    with private_open(path) as out:
        out.write((canonical(value) + '\n').encode())
        out.flush()
        os.fsync(out.fileno())


def validate_page(page, table, offset):
    if set(page) != {'table', 'columns', 'rows', 'nextOffset'} or page['table'] != table:
        raise ValueError('Invalid table page identity/shape')
    columns, rows = page['columns'], page['rows']
    if not isinstance(columns, list) or not columns or any(not isinstance(value, str) for value in columns) or len(set(columns)) != len(columns):
        raise ValueError('Invalid page columns')
    if not isinstance(rows, list) or len(rows) > PAGE_SIZE or any(not isinstance(row, list) or len(row) != len(columns) or any(not isinstance(value, str) for value in row) for row in rows):
        raise ValueError('Invalid SQL-literal page rows')
    expected = offset + PAGE_SIZE if len(rows) == PAGE_SIZE else None
    if page['nextOffset'] != expected or isinstance(page['nextOffset'], bool):
        raise ValueError('Invalid page pagination')


def validate_digest(value, table, offset):
    if not isinstance(value, dict) or value.get('table') != table or type(value.get('offset')) is not int or value['offset'] != offset:
        raise ValueError('Invalid digest identity')
    count, next_offset = value.get('rowCount'), value.get('nextOffset')
    if type(count) is not int or not 0 <= count <= PAGE_SIZE:
        raise ValueError('Invalid digest rowCount')
    if next_offset != (offset + PAGE_SIZE if count == PAGE_SIZE else None) or isinstance(next_offset, bool):
        raise ValueError('Invalid digest pagination')
    if not isinstance(value.get('sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', value['sha256']):
        raise ValueError('Invalid page digest')
    return {key: value[key] for key in ['table', 'offset', 'nextOffset', 'rowCount', 'sha256']}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError('Migration transport refuses redirects')


class HttpTransport:
    def __init__(self, base=BASE, token=None):
        url = urllib.parse.urlparse(base)
        if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment:
            raise ValueError('Exporter must be one fixed HTTPS endpoint')
        self.base = base
        self.token = token if token is not None else os.environ['AMMOSYNC_MIGRATION_TOKEN']
        if not re.fullmatch(r'[0-9a-f]{64}', self.token):
            raise ValueError('Missing/invalid private migration token')
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, params):
        req = urllib.request.Request(self.base + '?' + urllib.parse.urlencode(params), headers={
            'Authorization': 'Bearer ' + self.token, 'User-Agent': 'AmmoSync-Delta-Migration/1.0'})
        return self.opener.open(req, timeout=90)

    def get(self, **params):
        with self.request(params) as response:
            content = response.read(32 * 1024 * 1024 + 1)
        if len(content) > 32 * 1024 * 1024:
            raise ValueError('Exporter JSON response exceeded 32 MiB limit')
        return json.loads(content)

    def object_chunks(self, key):
        with self.request({'action': 'object', 'key': key}) as response:
            while chunk := response.read(1024 * 1024):
                yield chunk


class PauseGuard:
    def __init__(self, transport, now=None, max_requests=20000):
        self.transport = transport
        self.now = now or (lambda: datetime.now(timezone.utc))
        self.status = None
        self.until = None
        self.max_requests = max_requests
        self.requests = 0
        self.lock = threading.Lock()

    def count(self):
        with self.lock:
            self.requests += 1
            if self.requests > self.max_requests:
                raise RuntimeError('Capture exceeded configured request budget')

    def local(self):
        if self.until is not None and (self.until - self.now()).total_seconds() < 120:
            raise RuntimeError('Drained pause expired or has less than 120 seconds remaining')

    def get(self, **params):
        self.local()
        self.count()
        return self.transport.get(**params)

    def remote(self):
        status = self.get(action='status')
        if status.get('paused') is not True:
            raise RuntimeError('A drained application pause is required')
        try:
            start = datetime.fromisoformat(status['pauseFrom'].replace('Z', '+00:00'))
            end = datetime.fromisoformat(status['pauseUntil'].replace('Z', '+00:00'))
            now = self.now()
            valid = start.tzinfo and end.tzinfo and 0 < (end - start).total_seconds() <= 1800 and (now - start).total_seconds() >= 180 and (end - now).total_seconds() >= 120
        except (ValueError, KeyError, TypeError):
            valid = False
        if not valid:
            raise RuntimeError('Need a drained bounded pause with at least 120 seconds remaining')
        if self.status is not None and (status['pauseFrom'], status['pauseUntil']) != (self.status['pauseFrom'], self.status['pauseUntil']):
            raise RuntimeError('Pause generation changed')
        self.status, self.until = status, end
        return status


def validate_schema(schema):
    if not isinstance(schema, dict) or not isinstance(schema.get('schema'), list) or not isinstance(schema.get('sequences'), list) or not isinstance(schema.get('bookmark'), str) or not schema['bookmark']:
        raise ValueError('Schema, sequences and nonempty primary bookmark required')
    names = [item['name'] for item in schema['schema'] if item['type'] == 'table']
    if len(names) != len(set(names)) or len(names) > 2048:
        raise ValueError('Invalid or unbounded table inventory')
    return sorted(names)


def old_page_index(path, table, expected_hash, max_pages):
    if file_hash(path) != expected_hash:
        raise ValueError('Preserved table hash mismatch: ' + table)
    index = {}
    offset = 0
    with path.open('rb') as source:
        while True:
            position = source.tell()
            line = source.readline()
            if not line:
                raise ValueError('Truncated preserved table: ' + table)
            page = json.loads(line)
            validate_page(page, table, offset)
            index[offset] = {'position': position, 'sha256': page_digest(page), 'nextOffset': page['nextOffset'], 'rowCount': len(page['rows'])}
            if len(index) > max_pages:
                raise ValueError('Preserved table exceeds configured page budget')
            if page['nextOffset'] is None:
                if source.read(1):
                    raise ValueError('Trailing pages after preserved terminal page')
                return index
            offset = page['nextOffset']


def references(manifest):
    result = {}
    if not isinstance(manifest, dict) or not isinstance(manifest.get('references'), list):
        raise ValueError('Invalid object reference manifest')
    for item in manifest['references']:
        key, sha, size = item.get('key'), item.get('sha256'), item.get('size')
        if not isinstance(key, str) or not key or not isinstance(sha, str) or not re.fullmatch(r'[0-9a-f]{64}', sha) or type(size) is not int or not 0 <= size <= 32 * 1024 * 1024:
            raise ValueError('Invalid or unbounded object reference')
        current = {'key': key, 'sha256': sha, 'size': size}
        if key in result and result[key] != current:
            raise ValueError('Conflicting object references')
        result[key] = current
    if len(result) > 100000:
        raise ValueError('Object inventory exceeds configured bound')
    return result


def capture_delta(previous, destination, transport=None, *, now=None, workers=4, max_requests=20000, max_pages_per_table=10000, full_bucket=False):
    previous, destination = Path(previous), Path(destination)
    if not previous.is_absolute() or previous.resolve(strict=True) != previous or not previous.is_dir():
        raise ValueError('Previous capture must be a canonical absolute directory')
    if not destination.is_absolute() or destination.parent.resolve(strict=True) != destination.parent or destination.exists() or destination.is_symlink():
        raise ValueError('Destination must be a NEW canonical absolute directory')
    if type(workers) is not int or not 1 <= workers <= 8 or type(max_requests) is not int or not 1 <= max_requests <= 100000 or type(max_pages_per_table) is not int or not 1 <= max_pages_per_table <= 100000:
        raise ValueError('Invalid capture bounds')
    old_receipt = json.loads((previous / 'capture-receipt.json').read_text())
    if old_receipt.get('status') != 'CAPTURE_VERIFIED':
        raise ValueError('Previous capture is not verified')
    old_schema = json.loads((previous / 'schema.json').read_text())
    old_tables = validate_schema(old_schema)
    if set(old_receipt.get('table_sha256', {})) != set(old_tables):
        raise ValueError('Previous receipt table inventory mismatch')
    old_references = references(json.loads((previous / 'objects.json').read_text()))
    transport = transport or HttpTransport()
    guard = PauseGuard(transport, now, max_requests)
    start = guard.remote()
    schema = guard.get(action='schema')
    current_tables = validate_schema(schema)
    destination.mkdir(mode=0o700)
    (destination / 'tables').mkdir(mode=0o700)
    (destination / 'objects').mkdir(mode=0o700)
    write_json(destination / 'schema.json', schema)
    scans = {}
    table_hashes = {}
    counts = {'pages_reused': 0, 'pages_fetched': 0, 'objects_reused': 0, 'objects_fetched': 0}
    lock = threading.Lock()

    def same_schema():
        current = guard.get(action='schema')
        if current != schema:
            raise RuntimeError('Schema, sequences or primary bookmark changed; capture is NOT consistent')

    def scan_table(table, scan):
        guard.remote()
        filename = hashlib.sha256(table.encode()).hexdigest() + '.jsonl'
        old_path = previous / 'tables' / filename
        index = old_page_index(old_path, table, old_receipt['table_sha256'][table], max_pages_per_table) if scan == 0 and table in old_tables else {}
        offset = 0
        digests = []
        output = private_open(destination / 'tables' / filename) if scan == 0 else None
        old_file = old_path.open('rb') if index else None
        full_hash = hashlib.sha256()
        page_columns = None
        try:
            while True:
                if len(digests) >= max_pages_per_table:
                    raise RuntimeError('Current table exceeds configured page budget')
                current = validate_digest(guard.get(action='table-digest', table=table, offset=offset), table, offset)
                digests.append(current)
                if scan == 0:
                    cached = index.get(offset)
                    reuse = cached and all(cached[key] == current[key] for key in ['sha256', 'nextOffset', 'rowCount'])
                    if reuse:
                        old_file.seek(cached['position'])
                        page = json.loads(old_file.readline())
                    else:
                        page = guard.get(action='table', table=table, offset=offset)
                    validate_page(page, table, offset)
                    if page_digest(page) != current['sha256'] or page['nextOffset'] != current['nextOffset'] or len(page['rows']) != current['rowCount']:
                        raise RuntimeError('Fetched/reused page changed from its digest; capture is NOT consistent')
                    if page_columns is not None and page['columns'] != page_columns:
                        raise RuntimeError('Column order changed during table capture')
                    page_columns = page['columns']
                    line = (canonical(page) + '\n').encode()
                    output.write(line)
                    full_hash.update(line)
                    with lock:
                        counts['pages_reused' if reuse else 'pages_fetched'] += 1
                if current['nextOffset'] is None:
                    break
                offset = current['nextOffset']
            if scan == 0:
                output.flush()
                os.fsync(output.fileno())
                scans[table] = digests
                table_hashes[table] = full_hash.hexdigest()
            elif scans[table] != digests:
                raise RuntimeError('Live page digest scans differ; capture is NOT consistent')
        finally:
            if output is not None:
                output.close()
            if old_file is not None:
                old_file.close()

    for scan in range(2):
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for index, _ in enumerate(pool.map(lambda table: scan_table(table, scan), current_tables), 1):
                if index % 16 == 0 or index == len(current_tables):
                    print('Database scan', scan+1, index, '/', len(current_tables), flush=True)
        guard.remote()
        same_schema()
    objects_manifest = guard.get(action='objects')
    current_references = references(objects_manifest)
    write_json(destination / 'objects.json', objects_manifest)
    if full_bucket:
        from full_bucket import capture_bucket
        counts.update(capture_bucket(guard, destination, objects_manifest))
    else:
        for key, reference in current_references.items():
            guard.remote()
            name = hashlib.sha256(key.encode()).hexdigest()
            before = guard.get(action='object', key=key, metadata='1')
            if before.get('key') != key or before.get('size') != reference['size']:
                raise ValueError('Current object metadata does not match ledger')
            old_bin, old_meta = previous / 'objects' / (name + '.bin'), previous / 'objects' / (name + '.json')
            reuse = False
            if old_references.get(key) == reference and old_bin.is_file() and old_meta.is_file():
                reuse = json.loads(old_meta.read_text()) == before and old_bin.stat().st_size == reference['size'] and file_hash(old_bin) == reference['sha256']
            output_path = destination / 'objects' / (name + '.bin')
            digest, size = hashlib.sha256(), 0
            if not reuse:
                guard.local()
                guard.count()
            original = old_bin.open('rb') if reuse else None
            chunks = iter(lambda: original.read(1024 * 1024), b'') if original else transport.object_chunks(key)
            try:
                with private_open(output_path) as out:
                    for block in chunks:
                        guard.local()
                        size += len(block)
                        if size > reference['size']:
                            raise ValueError('Object exceeds ledger byte size')
                        out.write(block)
                        digest.update(block)
                    out.flush()
                    os.fsync(out.fileno())
            finally:
                if reuse:
                    original.close()
                elif hasattr(chunks, 'close'):
                    chunks.close()
            if size != reference['size'] or digest.hexdigest() != reference['sha256']:
                raise ValueError('Object integrity mismatch')
            if before != guard.get(action='object', key=key, metadata='1'):
                raise RuntimeError('Object metadata changed during capture')
            write_json(destination / 'objects' / (name + '.json'), before)
            counts['objects_reused' if reuse else 'objects_fetched'] += 1
    guard.remote()
    same_schema()
    if guard.get(action='objects') != objects_manifest:
        raise RuntimeError('Object references changed during capture')
    same_schema()
    guard.remote()
    guard.local()
    receipt = {'status': 'CAPTURE_VERIFIED', 'source': getattr(transport, 'base', 'mock-exporter'),
        'bindings': ['DB', 'RESEARCH_EVIDENCE'], 'consistency': 'drained bounded application pause, two identical full page-digest scans, stable schema/sequences/primary bookmark and verified originals; not a native D1 transaction snapshot',
        'pause': start, 'table_sha256': table_hashes, 'schema_start_bookmark': schema['bookmark'],
        'schema_end_bookmark': schema['bookmark'], 'completed_at': (now() if now else datetime.now(timezone.utc)).isoformat(),
        'delta': {'previous_capture': str(previous), 'previous_receipt_sha256': file_hash(previous / 'capture-receipt.json'),
            'digest_format': DIGEST_FORMAT, 'page_digests': scans, 'table_count': len(current_tables),
            'added_tables': sorted(set(current_tables) - set(old_tables)), 'removed_tables': sorted(set(old_tables) - set(current_tables)),
            'requests': guard.requests, **counts}, 'authoritative_runtime_connected': False}
    write_json(destination / 'capture-receipt.json', receipt)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--base', default=BASE)
    parser.add_argument('--full-bucket', action='store_true')
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--max-requests', type=int, default=20000)
    args = parser.parse_args()
    result = capture_delta(args.previous, args.destination, HttpTransport(args.base), workers=args.workers, max_requests=args.max_requests, full_bucket=args.full_bucket)
    print(json.dumps({'status': result['status'], 'destination': str(args.destination), **{key: result['delta'][key] for key in ['table_count', 'pages_reused', 'pages_fetched', 'objects_reused', 'objects_fetched', 'requests']}}))


if __name__ == '__main__':
    main()
