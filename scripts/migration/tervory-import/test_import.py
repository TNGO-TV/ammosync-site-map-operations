import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('tervory_import', HERE / 'import.py')
importer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(importer)
RELEASE = importer.DEFAULT_RELEASE


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory(prefix='regression-', dir=HERE)
        self.root = Path(self.scratch.name)
        self.source = self.root / 'source.sqlite'
        self.capture = self.root / 'capture'
        self.capture.mkdir()
        (self.capture / 'objects').mkdir()
        self.data = b'preserved original fixture bytes\n'
        self.sha = hashlib.sha256(self.data).hexdigest()
        self.key = 'tervory/atf/2026-08/nv/' + self.sha + '/fixture.csv'
        self.object_name = hashlib.sha256(self.key.encode()).hexdigest()
        self.manifest = {'references': [{'key': self.key, 'sha256': self.sha, 'size': len(self.data)}]}
        (self.capture / 'objects.json').write_text(json.dumps(self.manifest))
        (self.capture / 'objects' / (self.object_name + '.bin')).write_bytes(self.data)
        (self.capture / 'objects' / (self.object_name + '.json')).write_text(json.dumps({
            'key': self.key, 'size': len(self.data), 'httpMetadata': {'contentType': 'text/csv'},
            'customMetadata': {'sha256': self.sha}, 'etag': 'original-provider-etag', 'uploaded': '2026-08-01T00:00:00.000Z'}))
        db = sqlite3.connect(self.source)
        for file in [RELEASE / 'preserved/ammosync-v49/drizzle/0026_yellow_jimmy_woo.sql', RELEASE / 'engine/migrations/0001_durable_worker.sql']:
            db.executescript(file.read_text().replace('--> statement-breakpoint', ''))
        db.execute('CREATE TABLE tervory_cloud_heartbeat (id TEXT PRIMARY KEY, status TEXT, last_completed_at INTEGER)')
        db.execute("INSERT INTO tervory_cloud_heartbeat(rowid,id,status,last_completed_at) VALUES(42,'ingestion','READY',1788000000)")
        db.execute('''INSERT INTO tervory_source_files(rowid,id,authority,dataset_kind,source_period,scope_code,state_code,source_url,original_filename,media_type,object_key,sha256,byte_size,status,received_by_user_id,received_at)
            VALUES(77,'source-fixture','ATF','ATF_FFL_STATE','2026-08','NV','NV','https://www.atf.gov/fixture','fixture.csv','text/csv',?,?,?,'RECEIVED','fixture-owner',1788000000)''', (self.key, self.sha, len(self.data)))
        db.execute('''INSERT INTO tervory_processing_jobs(rowid,id,source_file_id,status,created_by_user_id,created_at,updated_at,batch_attempts,total_attempts,next_attempt_at)
            VALUES(81,'job-fixture','source-fixture','FAILED','fixture-owner',1788000000,1788000010,2,8,1788000300)''')
        db.execute('''INSERT INTO tervory_job_events(sequence,id,job_id,event_type,cursor_record,accepted_records,rejected_records,duplicate_records,evidence_sha256,detail_json,actor_user_id,occurred_at)
            VALUES(91,'event-fixture','job-fixture','FAILED',0,0,0,0,?,'{"reason":"original evidence"}','fixture-owner',1788000010)''', (self.sha,))
        db.execute("UPDATE sqlite_sequence SET seq=121 WHERE name='tervory_job_events'")
        db.commit()
        db.close()
        self.source_hash = importer.file_hash(self.source)

    def tearDown(self):
        self.scratch.cleanup()

    def adopt(self, name='candidate', source=None, expected=None):
        return importer.import_storage(source or self.source, self.capture, self.root / name, RELEASE, expected)

    def test_preserves_rows_failed_job_attempts_sequences_metadata_and_source(self):
        receipt = self.adopt(expected=self.source_hash)
        self.assertEqual(receipt['importedTableCount'], 17)
        self.assertTrue(receipt['verification']['runtimeStartup'])
        self.assertFalse(receipt['verification']['processingStarted'])
        self.assertEqual(receipt['sequences'], {'tervory_job_events': 121})
        self.assertEqual(receipt['jobsUnchanged'][0]['status'], 'FAILED')
        self.assertEqual(receipt['objects'][0]['sourceMetadata']['etag'], 'original-provider-etag')
        self.assertEqual(receipt['cloudOnlyProvenance']['tervory_cloud_heartbeat']['digest']['rows'], 1)
        db = sqlite3.connect(self.root / 'candidate/engine.sqlite')
        self.assertEqual(db.execute('SELECT rowid,id FROM tervory_source_files').fetchall(), [(77, 'source-fixture')])
        self.assertEqual(db.execute('SELECT rowid,id,status,total_attempts,batch_attempts,next_attempt_at FROM tervory_processing_jobs').fetchall(), [(81, 'job-fixture', 'FAILED', 8, 2, 1788000300)])
        self.assertEqual(db.execute('SELECT rowid,sequence FROM tervory_job_events').fetchall(), [(91, 91)])
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'TERVORY_SOURCE_IDENTITY_IMMUTABLE'):
            db.execute("UPDATE tervory_source_files SET sha256=?", ('0' * 64,))
        db.close()
        self.assertEqual(importer.file_hash(self.source), self.source_hash)
        self.assertFalse(Path(str(self.source) + '-wal').exists())
        self.assertFalse(Path(str(self.source) + '-shm').exists())
        self.assertFalse((self.root / 'candidate/.import-pending').exists())

    def test_rebase_new_snapshot_preserves_first_candidate_and_later_state(self):
        self.adopt('candidate-one')
        first_hash = importer.file_hash(self.root / 'candidate-one/engine.sqlite')
        later = self.root / 'later.sqlite'
        shutil.copyfile(self.source, later)
        db = sqlite3.connect(later)
        db.execute("UPDATE tervory_processing_jobs SET total_attempts=9,updated_at=1788000200")
        db.execute('''INSERT INTO tervory_job_events(sequence,id,job_id,event_type,cursor_record,accepted_records,rejected_records,duplicate_records,evidence_sha256,detail_json,actor_user_id,occurred_at)
            VALUES(150,'event-later','job-fixture','FAILED',0,0,0,0,?,'{}','fixture-owner',1788000200)''', (self.sha,))
        db.commit()
        db.close()
        receipt = self.adopt('candidate-two', later)
        self.assertEqual(receipt['jobsUnchanged'][0]['total_attempts'], 9)
        self.assertEqual(receipt['sequences']['tervory_job_events'], 150)
        self.assertEqual(receipt['tables']['tervory_job_events']['rows'], 2)
        self.assertEqual(importer.file_hash(self.root / 'candidate-one/engine.sqlite'), first_hash)
        self.assertEqual(importer.file_hash(self.source), self.source_hash)

    def test_refuses_existing_destination_without_touching_it(self):
        target = self.root / 'existing'
        target.mkdir()
        (target / 'sentinel').write_text('keep me')
        with self.assertRaises(FileExistsError):
            self.adopt('existing')
        self.assertEqual((target / 'sentinel').read_text(), 'keep me')
        self.assertEqual(list(target.iterdir()), [target / 'sentinel'])

    def test_missing_original_leaves_intended_root_unrunnable(self):
        (self.capture / 'objects' / (self.object_name + '.bin')).unlink()
        with self.assertRaises(Exception):
            self.adopt()
        self.assertFalse((self.root / 'candidate/storage.json').exists())
        self.assertFalse((self.root / 'candidate/engine.sqlite').exists())

    def test_corrupt_original_leaves_intended_root_unrunnable(self):
        (self.capture / 'objects' / (self.object_name + '.bin')).write_bytes(b'wrong bytes')
        with self.assertRaises(Exception):
            self.adopt()
        self.assertFalse((self.root / 'candidate/storage.json').exists())
        self.assertEqual(importer.file_hash(self.source), self.source_hash)

    def test_unknown_tervory_table_is_rejected_without_silent_loss(self):
        db = sqlite3.connect(self.source)
        db.execute('CREATE TABLE tervory_unreviewed(id TEXT)')
        db.commit()
        db.close()
        with self.assertRaisesRegex(ValueError, 'Unreviewed cloud Tervory tables'):
            self.adopt()
        self.assertFalse((self.root / 'candidate/storage.json').exists())

    def test_unknown_column_is_rejected(self):
        db = sqlite3.connect(self.source)
        db.execute('ALTER TABLE tervory_processing_jobs ADD COLUMN unreviewed TEXT')
        db.commit()
        db.close()
        with self.assertRaisesRegex(ValueError, 'Schema column mismatch'):
            self.adopt()
        self.assertFalse((self.root / 'candidate/storage.json').exists())

    def test_source_wal_and_wrong_expected_hash_are_rejected(self):
        with self.assertRaisesRegex(ValueError, 'expected value'):
            self.adopt(expected='0' * 64)
        self.assertFalse((self.root / 'candidate').exists())
        Path(str(self.source) + '-wal').write_bytes(b'live journal')
        with self.assertRaisesRegex(ValueError, 'sealed standalone snapshot'):
            self.adopt()
        self.assertFalse((self.root / 'candidate').exists())

    def test_digest_distinguishes_sqlite_types_nulls_blobs_and_rowids(self):
        db = sqlite3.connect(':memory:')
        db.execute('CREATE TABLE typed_values(value)')
        db.executemany('INSERT INTO typed_values(rowid,value) VALUES(?,?)', [(8, None), (19, 9007199254740997), (24, 1.25), (31, '1'), (50, b'\x00\xff')])
        before = importer.table_digest(db, 'typed_values')
        db.execute("UPDATE typed_values SET value=1 WHERE rowid=31")
        after_type = importer.table_digest(db, 'typed_values')
        self.assertNotEqual(before, after_type)
        db.execute('UPDATE typed_values SET rowid=51 WHERE rowid=50')
        self.assertNotEqual(after_type, importer.table_digest(db, 'typed_values'))
        db.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
