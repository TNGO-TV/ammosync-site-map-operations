import copy
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import tempfile
import subprocess
import unittest

import delta_capture as delta


NOW = datetime(2026, 9, 8, 16, 0, tzinfo=timezone.utc)


def schema(tables):
    return {'schema': [{'type': 'table', 'name': name, 'tbl_name': name, 'sql': 'CREATE TABLE "' + name + '"(id INTEGER PRIMARY KEY)'} for name in sorted(tables)], 'sequences': [], 'bookmark': 'current-bookmark'}


def page(table, rows, offset):
    values = rows[offset:offset + delta.PAGE_SIZE]
    return {'table': table, 'columns': ['rowid', 'id'], 'rows': [[str(value), str(value)] for value in values], 'nextOffset': offset + delta.PAGE_SIZE if len(values) == delta.PAGE_SIZE else None}


class FakeExporter:
    base = 'https://fixture.invalid/export'

    def __init__(self, tables):
        self.tables = copy.deepcopy(tables)
        self.schema = schema(tables)
        self.metadata = {}
        self.contents = {}
        self.calls = []
        self.digest_calls = 0
        self.before_get = None
        self.pause = {'paused': True, 'pauseFrom': (NOW - timedelta(minutes=4)).isoformat(), 'pauseUntil': (NOW + timedelta(minutes=20)).isoformat()}

    def get(self, **params):
        self.calls.append(params.copy())
        if self.before_get:
            self.before_get(self, params)
        action = params['action']
        if action == 'status':
            return copy.deepcopy(self.pause)
        if action == 'schema':
            return copy.deepcopy(self.schema)
        if action in ('table', 'table-digest'):
            table, offset = params['table'], int(params['offset'])
            data = page(table, self.tables[table], offset)
            if action == 'table':
                return data
            self.digest_calls += 1
            return {'table': table, 'offset': offset, 'nextOffset': data['nextOffset'], 'rowCount': len(data['rows']), 'sha256': delta.page_digest(data)}
        if action == 'objects':
            return {'references': [{'key': key, 'sha256': hashlib.sha256(value).hexdigest(), 'size': len(value)} for key, value in sorted(self.contents.items())]}
        if action == 'object' and params.get('metadata') == '1':
            return copy.deepcopy(self.metadata[params['key']])
        raise AssertionError(params)

    def object_chunks(self, key):
        self.calls.append({'action': 'object-bytes', 'key': key})
        yield self.contents[key]


class DeltaTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='delta-regression-', dir=Path(__file__).resolve().parent)
        self.root = Path(self.temp.name)
        self.old = self.root / 'previous'
        self.old.mkdir()
        (self.old / 'tables').mkdir()
        (self.old / 'objects').mkdir()
        self.target = self.root / 'next'

    def tearDown(self):
        self.temp.cleanup()

    def previous(self, tables, objects=None):
        hashes = {}
        for table, values in tables.items():
            data = bytearray()
            offset = 0
            while True:
                item = page(table, values, offset)
                data.extend((delta.canonical(item) + '\n').encode())
                if item['nextOffset'] is None:
                    break
                offset = item['nextOffset']
            path = self.old / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
            path.write_bytes(data)
            hashes[table] = hashlib.sha256(data).hexdigest()
        (self.old / 'schema.json').write_text(delta.canonical(schema(tables)))
        (self.old / 'capture-receipt.json').write_text(delta.canonical({'status': 'CAPTURE_VERIFIED', 'table_sha256': hashes}))
        refs = []
        for key, (content, metadata) in (objects or {}).items():
            refs.append({'key': key, 'sha256': hashlib.sha256(content).hexdigest(), 'size': len(content)})
            name = hashlib.sha256(key.encode()).hexdigest()
            (self.old / 'objects' / (name + '.bin')).write_bytes(content)
            (self.old / 'objects' / (name + '.json')).write_text(delta.canonical(metadata))
        (self.old / 'objects.json').write_text(delta.canonical({'references': refs}))

    def run_capture(self, server, **kwargs):
        return delta.capture_delta(self.old, self.target, server, now=lambda: NOW, workers=1, **kwargs)

    def captured_rows(self, table):
        path = self.target / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
        return [int(row[1]) for line in path.read_text().splitlines() for row in json.loads(line)['rows']]

    def assert_unverified(self):
        self.assertFalse((self.target / 'capture-receipt.json').exists())

    def test_identical_pages_reuse_without_full_page_requests_and_hash_format_matches(self):
        tables = {'ledger': list(range(1001)), 'empty': []}
        self.previous(tables)
        server = FakeExporter(tables)
        result = self.run_capture(server)
        self.assertEqual(result['status'], 'CAPTURE_VERIFIED')
        self.assertEqual(result['delta']['pages_reused'], 3)
        self.assertEqual(result['delta']['pages_fetched'], 0)
        self.assertEqual(server.digest_calls, 6)
        self.assertFalse(any(call['action'] == 'table' for call in server.calls))
        for table, expected in result['table_sha256'].items():
            name = hashlib.sha256(table.encode()).hexdigest() + '.jsonl'
            self.assertEqual(delta.file_hash(self.target / 'tables' / name), expected)
            self.assertEqual((self.target / 'tables' / name).read_bytes(), (self.old / 'tables' / name).read_bytes())

    def test_appended_rows_fetch_only_changed_terminal_page(self):
        self.previous({'ledger': list(range(1001))})
        server = FakeExporter({'ledger': list(range(1002))})
        result = self.run_capture(server)
        self.assertEqual((result['delta']['pages_reused'], result['delta']['pages_fetched']), (1, 1))
        self.assertEqual([item['offset'] for item in server.calls if item['action'] == 'table'], [1000])
        self.assertEqual(self.captured_rows('ledger'), list(range(1002)))

    def test_changed_earlier_page_fetches_only_that_page(self):
        old = list(range(1001))
        changed = old.copy()
        changed[4] = 9001
        self.previous({'ledger': old})
        server = FakeExporter({'ledger': changed})
        result = self.run_capture(server)
        self.assertEqual((result['delta']['pages_reused'], result['delta']['pages_fetched']), (1, 1))
        self.assertEqual([item['offset'] for item in server.calls if item['action'] == 'table'], [0])
        self.assertEqual(self.captured_rows('ledger'), changed)

    def test_deleted_terminal_pages_are_not_carried_forward(self):
        self.previous({'ledger': list(range(2001))})
        server = FakeExporter({'ledger': list(range(1001))})
        result = self.run_capture(server)
        self.assertEqual((result['delta']['pages_reused'], result['delta']['pages_fetched']), (1, 1))
        self.assertEqual(len(result['delta']['page_digests']['ledger']), 2)
        self.assertEqual(self.captured_rows('ledger'), list(range(1001)))

    def test_added_and_removed_tables_follow_current_schema(self):
        self.previous({'removed': [1], 'retained': [2]})
        result = self.run_capture(FakeExporter({'added': [3], 'retained': [2]}))
        self.assertEqual(result['delta']['added_tables'], ['added'])
        self.assertEqual(result['delta']['removed_tables'], ['removed'])
        self.assertEqual(set(result['table_sha256']), {'added', 'retained'})

    def test_changed_second_digest_scan_never_marks_verified(self):
        self.previous({'ledger': list(range(1001))})
        server = FakeExporter({'ledger': list(range(1001))})
        def change(fake, params):
            if params['action'] == 'table-digest' and fake.digest_calls == 2:
                fake.tables['ledger'][0] = 9999
        server.before_get = change
        with self.assertRaisesRegex(RuntimeError, 'digest scans differ'):
            self.run_capture(server)
        self.assert_unverified()

    def test_digest_to_download_race_is_detected(self):
        self.previous({'ledger': [1]})
        server = FakeExporter({'ledger': [2]})
        def change(fake, params):
            if params['action'] == 'table':
                fake.tables['ledger'] = [3]
        server.before_get = change
        with self.assertRaisesRegex(RuntimeError, 'page changed from its digest'):
            self.run_capture(server)
        self.assert_unverified()

    def test_expired_undrained_and_unbounded_pauses_are_rejected(self):
        self.previous({'ledger': [1]})
        for start, end in [(NOW - timedelta(minutes=20), NOW - timedelta(seconds=1)),
                           (NOW - timedelta(minutes=1), NOW + timedelta(minutes=10)),
                           (NOW - timedelta(minutes=4), NOW + timedelta(hours=1))]:
            with self.subTest(start=start, end=end):
                server = FakeExporter({'ledger': [1]})
                server.pause.update(pauseFrom=start.isoformat(), pauseUntil=end.isoformat())
                with self.assertRaisesRegex(RuntimeError, 'drained bounded pause'):
                    self.run_capture(server)
                self.assertFalse(self.target.exists())

    def test_pause_revocation_mid_capture_fails(self):
        self.previous({'ledger': [1]})
        server = FakeExporter({'ledger': [1]})
        def revoke(fake, params):
            if fake.digest_calls:
                fake.pause['paused'] = False
        server.before_get = revoke
        with self.assertRaisesRegex(RuntimeError, 'application pause is required'):
            self.run_capture(server)
        self.assert_unverified()

    def test_bookmark_change_fails_even_with_identical_pages(self):
        self.previous({'ledger': [1]})
        server = FakeExporter({'ledger': [1]})
        def change(fake, params):
            if fake.digest_calls:
                fake.schema['bookmark'] = 'new-bookmark'
        server.before_get = change
        with self.assertRaisesRegex(RuntimeError, 'primary bookmark changed'):
            self.run_capture(server)
        self.assert_unverified()

    def setup_object(self):
        key, content = 'tervory/fixture/original.csv', b'exact original\n'
        metadata = {'key': key, 'size': len(content), 'etag': 'etag-1', 'version': 'v1', 'customMetadata': {'kind': 'fixture'}}
        self.previous({'ledger': [1]}, {key: (content, metadata)})
        server = FakeExporter({'ledger': [1]})
        server.metadata[key] = metadata.copy()
        server.contents[key] = content
        return server, key, content

    def test_original_reused_only_with_matching_metadata_and_verified_local_hash(self):
        server, key, content = self.setup_object()
        result = self.run_capture(server)
        self.assertEqual(result['delta']['objects_reused'], 1)
        self.assertFalse(any(call['action'] == 'object-bytes' for call in server.calls))
        name = hashlib.sha256(key.encode()).hexdigest() + '.bin'
        self.assertEqual((self.target / 'objects' / name).read_bytes(), content)
        self.assertNotEqual((self.target / 'objects' / name).stat().st_ino, (self.old / 'objects' / name).stat().st_ino)

    def test_changed_metadata_requires_object_download(self):
        server, key, content = self.setup_object()
        server.metadata[key]['version'] = 'v2'
        result = self.run_capture(server)
        self.assertEqual(result['delta']['objects_fetched'], 1)
        self.assertEqual(result['delta']['objects_reused'], 0)

    def test_corrupt_old_object_requires_verified_download(self):
        server, key, content = self.setup_object()
        (self.old / 'objects' / (hashlib.sha256(key.encode()).hexdigest() + '.bin')).write_bytes(b'bad original copy')
        result = self.run_capture(server)
        self.assertEqual(result['delta']['objects_fetched'], 1)

    def test_corrupt_preserved_table_is_not_reused(self):
        self.previous({'ledger': [1]})
        path = self.old / 'tables' / (hashlib.sha256(b'ledger').hexdigest() + '.jsonl')
        path.write_text('corrupt')
        with self.assertRaisesRegex(ValueError, 'Preserved table hash mismatch'):
            self.run_capture(FakeExporter({'ledger': [1]}))
        self.assert_unverified()

    def test_existing_destination_and_request_budget_are_respected(self):
        self.previous({'ledger': [1]})
        self.target.mkdir()
        with self.assertRaisesRegex(ValueError, 'NEW canonical'):
            self.run_capture(FakeExporter({'ledger': [1]}))
        self.target.rmdir()
        with self.assertRaisesRegex(RuntimeError, 'request budget'):
            self.run_capture(FakeExporter({'ledger': [1]}), max_requests=3)
        self.assert_unverified()

    def test_digest_encoding_matches_node_json_stringify_exactly(self):
        item = {'table': 'ledger-ñ-😀-\u2028', 'columns': ['rowid', 'quoted"name'],
                'rows': [['9223372036854775807', "CAST(X'00FF' AS TEXT)"], ['2', 'line\nbreak\t\\"']], 'nextOffset': None}
        code = "let text=''; for await (const c of process.stdin) text+=c; const p=JSON.parse(text); const {createHash}=await import('node:crypto'); process.stdout.write(createHash('sha256').update(JSON.stringify([p.table,p.columns,p.rows,p.nextOffset])).digest('hex'));"
        output = subprocess.run(['node', '--input-type=module', '-e', code], input=json.dumps(item), text=True, capture_output=True, check=True).stdout
        self.assertEqual(output, delta.page_digest(item))

    def test_pause_generation_change_is_rejected(self):
        self.previous({'ledger': [1]})
        server = FakeExporter({'ledger': [1]})
        def change(fake, params):
            if fake.digest_calls:
                fake.pause['pauseUntil'] = (NOW + timedelta(minutes=19)).isoformat()
        server.before_get = change
        with self.assertRaisesRegex(RuntimeError, 'Pause generation changed'):
            self.run_capture(server)
        self.assert_unverified()

    def test_object_metadata_change_during_copy_is_rejected(self):
        server, key, content = self.setup_object()
        metadata_calls = 0
        def change(fake, params):
            nonlocal metadata_calls
            if params['action'] == 'object':
                metadata_calls += 1
                if metadata_calls == 2:
                    fake.metadata[key]['version'] = 'changed-during-copy'
        server.before_get = change
        with self.assertRaisesRegex(RuntimeError, 'Object metadata changed'):
            self.run_capture(server)
        self.assert_unverified()

    def test_corrupt_download_is_rejected(self):
        server, key, content = self.setup_object()
        server.metadata[key]['version'] = 'force-download'
        server.object_chunks = lambda requested: iter([b'bad'])
        with self.assertRaisesRegex(ValueError, 'Object integrity mismatch'):
            self.run_capture(server)
        self.assert_unverified()


if __name__ == '__main__':
    unittest.main(verbosity=2)
