#!/usr/bin/env python3
"""Acceptance tests using read-only completed evidence and disposable outputs."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('adoption', Path(__file__).with_name('adopt-completed-batch.py'))
adoption = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adoption)
PRICING = Path('/srv/ammosync/runtime/migration-20260908/market-lab')
BATCH_ROOT = Path('/srv/ammosync/workspaces/market-lab/work/evaluation-20260908/drive-batch-LRGWRL')
BATCH = BATCH_ROOT / 'data'


@unittest.skipUnless(PRICING.is_dir() and BATCH.is_dir(), 'Completed VPS acceptance sources are required')
class CompletedBatchAdoptionTests(unittest.TestCase):
    def setUp(self):
        os.umask(0o077)
        self.scratch = tempfile.TemporaryDirectory(prefix='market-lab-union-test-')
        self.root = Path(self.scratch.name)

    def tearDown(self):
        self.scratch.cleanup()

    def run_adoption(self, pricing=PRICING, target=None):
        return adoption.adopt(pricing, BATCH, target or self.root / 'union',
                              BATCH_ROOT / 'batch.json', BATCH_ROOT / 'independent-audit.json')

    def pricing_copy(self):
        copied = self.root / 'pricing'
        shutil.copytree(PRICING, copied)
        return copied

    def change_database(self, directory, sql):
        with closing(sqlite3.connect(directory / 'market.sqlite')) as db:
            with db:
                db.executescript(sql)

    def test_real_union_preserves_both_histories_and_batch_replay_identity(self):
        original_files = {str(p): adoption.inventory(p) for p in [PRICING, BATCH]}
        receipt = self.run_adoption()
        target = self.root / 'union'
        self.assertEqual(receipt['state'], 'STAGING_UNION_VERIFIED')
        self.assertEqual(receipt['status'], 'MARKET_LAB_COMPLETED_BATCH_ADOPTION_VERIFIED')
        self.assertEqual(receipt['verification']['counts'], {
            'raw_blobs': 21, 'evidence_captures': 19, 'extraction_runs': 29,
            'claims': 1266, 'citations': 1266, 'pricing_observations': 1138,
            'pdf_extracted_pages': 696, 'cloud_jobs': 18, 'cloud_job_attempts': 9})
        self.assertEqual(receipt['pricingAttemptIdRemap'], {'1': 8, '2': 9})
        self.assertEqual((target / 'runtime.json').read_bytes(), (BATCH / 'runtime.json').read_bytes())
        self.assertEqual((target / 'config.json').read_bytes(), (BATCH / 'config.json').read_bytes())
        self.assertFalse(receipt['collectionStarted'])
        self.assertFalse(receipt['serviceActivated'])
        self.assertEqual(len(receipt['migrationLedgerHistories']['pricing']), 37)
        self.assertEqual(len(receipt['migrationLedgerHistories']['batch']), 37)
        with closing(sqlite3.connect(target / 'market.sqlite')) as db:
            counts = dict(db.execute('SELECT state,count(*) FROM cloud_jobs GROUP BY state'))
            self.assertEqual(counts, {'processed': 7, 'retained': 1, 'unsupported': 10})
            seq = dict(db.execute('SELECT name,seq FROM sqlite_sequence'))
            self.assertEqual(seq['owner_file_revision_imports'], 11)
            self.assertEqual(seq['pdf_extracted_pages'], 696)
            self.assertEqual(db.execute('SELECT count(*) FROM live_drive_activations').fetchone()[0], 1)
        self.assertEqual({str(p): adoption.inventory(p) for p in [PRICING, BATCH]}, original_files)

    def test_refuses_existing_target(self):
        target = self.root / 'existing'
        target.mkdir()
        (target / 'keep').write_text('existing data')
        with self.assertRaisesRegex(adoption.AdoptionError, 'NEW_REAL_TARGET_REQUIRED'):
            self.run_adoption(target=target)
        self.assertEqual((target / 'keep').read_text(), 'existing data')

    def test_refuses_unapproved_conflicting_key_instead_of_ignoring_it(self):
        copied = self.pricing_copy()
        self.change_database(copied, "UPDATE schema_meta SET value='deliberate-conflicting-value'")
        with self.assertRaisesRegex(adoption.AdoptionError, 'ROW_CONFLICT:schema_meta'):
            self.run_adoption(pricing=copied)

    def test_refuses_active_writer_before_creating_target(self):
        copied = self.pricing_copy()
        self.change_database(copied, "UPDATE cloud_runtime SET worker_token='test-active-owner',worker_lease_until='2099-01-01T00:00:00.000Z'")
        with self.assertRaisesRegex(adoption.AdoptionError, 'ACTIVE_WORKER_REFUSED'):
            self.run_adoption(pricing=copied)
        self.assertFalse((self.root / 'union').exists())

    def test_refuses_queued_job_before_creating_target(self):
        copied = self.pricing_copy()
        self.change_database(copied, "UPDATE cloud_jobs SET state='queued'")
        with self.assertRaisesRegex(adoption.AdoptionError, 'NONTERMINAL_OR_FAILED_JOBS_REFUSED'):
            self.run_adoption(pricing=copied)
        self.assertFalse((self.root / 'union').exists())

    def test_refuses_corrupt_raw_evidence(self):
        copied = self.pricing_copy()
        body = next((copied / 'evidence').rglob('body.bin'))
        body.chmod(0o600)
        body.write_bytes(body.read_bytes() + b'corruption')
        with self.assertRaisesRegex(adoption.AdoptionError, 'EVIDENCE_HASH_MISMATCH'):
            self.run_adoption(pricing=copied)

    def test_refuses_source_change_detected_at_final_boundary(self):
        original_inventory = adoption.inventory
        calls = {}

        def changed_inventory(path):
            calls[str(path)] = calls.get(str(path), 0) + 1
            records = original_inventory(path)
            if path == PRICING and calls[str(path)] > 1:
                records[0] = {**records[0], 'sha256': '0' * 64}
            return records

        with patch.object(adoption, 'inventory', changed_inventory):
            with self.assertRaisesRegex(adoption.AdoptionError, 'SOURCE_CHANGED_DURING_ADOPTION'):
                self.run_adoption()
        self.assertFalse((self.root / 'union' / 'adoption.receipt.json').exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
