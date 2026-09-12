import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

import capture


class CaptureConsistencyTest(unittest.TestCase):
    def run_capture(self, change):
        parent = pathlib.Path(tempfile.mkdtemp(prefix='ammosync-capture-test-'))
        root = parent / 'capture'
        calls = 0
        schema = {'schema': [{'name': 'ledger', 'type': 'table', 'tbl_name': 'ledger',
                             'sql': 'CREATE TABLE ledger(id INTEGER PRIMARY KEY)'}],
                  'sequences': [], 'bookmark': 'fixture'}
        def get(**params):
            nonlocal calls
            if params['action'] == 'schema':
                return schema
            if params['action'] == 'objects':
                return {'references': []}
            if params['action'] == 'table':
                calls += 1
                return {'table': 'ledger', 'columns': ['id'],
                        'rows': [['2' if change and calls == 2 else '1']], 'nextOffset': None}
            raise AssertionError(params)
        with patch.object(capture, 'get', side_effect=get), patch.object(capture, 'paused', return_value={
                'paused': True, 'pauseFrom': 'fixture-start', 'pauseUntil': 'fixture-end'}):
            if change:
                with self.assertRaisesRegex(RuntimeError, 'NOT consistent'):
                    capture.capture(root)
                self.assertFalse((root / 'capture-receipt.json').exists())
            else:
                capture.capture(root)
                self.assertEqual(json.loads((root / 'capture-receipt.json').read_text())['status'], 'CAPTURE_VERIFIED')
        self.assertEqual(calls, 2)

    def test_identical_scans_are_accepted(self):
        self.run_capture(False)

    def test_changed_rows_never_produce_a_verified_receipt(self):
        self.run_capture(True)


if __name__ == '__main__':
    unittest.main()
