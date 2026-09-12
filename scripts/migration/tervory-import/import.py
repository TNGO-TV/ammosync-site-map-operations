#!/usr/bin/env python3
"""Reviewed Sites -> NEW Linux Tervory storage import; no services or network.

Every invocation creates a candidate. It never merges into, reopens jobs in, or
overwrites existing runtime storage. A later verified cloud snapshot can be
imported into another NEW destination using the same command.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from datetime import datetime, timezone

HERE = Path(__file__).resolve().parent
DEFAULT_RELEASE = Path('/srv/ammosync/workspaces/tervory-vps-runtime')
FOUNDATION_TABLES = {
    'tervory_enrichment_events', 'tervory_enrichment_facts', 'tervory_job_events',
    'tervory_job_write_guards', 'tervory_license_observations', 'tervory_licenses',
    'tervory_locations', 'tervory_monthly_snapshots', 'tervory_organizations',
    'tervory_processing_jobs', 'tervory_reconciliation_exceptions',
    'tervory_reconciliation_type_totals', 'tervory_reconciliations',
    'tervory_source_evidence', 'tervory_source_files', 'tervory_source_records',
    'tervory_worker_events',
}
# Note: 17 ledger tables + cloud heartbeat = 18 live Tervory tables.
PROVENANCE_TABLES = {'tervory_cloud_heartbeat'}
NULLABILITY_VARIANTS = {('tervory_job_write_guards', 'job_id'), ('tervory_worker_events', 'id')}


def quoted(name):
    return '"' + name.replace('"', '""') + '"'


def file_hash(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def canonical_path(path, kind):
    path = Path(path)
    if not path.is_absolute() or path.resolve(strict=True) != path or path.is_symlink():
        raise ValueError(f'{kind} must be an existing canonical absolute path')
    if (kind.endswith('directory') and not path.is_dir()) or (kind.endswith('file') and not path.is_file()):
        raise ValueError(f'Invalid {kind}')
    return path


def source_connection(path):
    # immutable=1 prevents journals, locks, or SQLite sidecar creation on source.
    for suffix in ('-wal', '-journal'):
        if Path(str(path) + suffix).exists():
            raise ValueError('Source must be a sealed standalone snapshot without WAL/journal')
    return sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True)


def tables(db):
    return {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'tervory_%'")}


def columns(db, table):
    return db.execute('PRAGMA table_info(' + quoted(table) + ')').fetchall()


def encode_value(value):
    if value is None:
        return ['null']
    if isinstance(value, int):
        return ['integer', str(value)]
    if isinstance(value, float):
        return ['real', value.hex()]
    if isinstance(value, str):
        return ['text', value]
    if isinstance(value, bytes):
        return ['blob', base64.b64encode(value).decode('ascii')]
    raise TypeError('Unrecognized SQLite value')


def table_digest(db, table):
    digest = hashlib.sha256()
    names = [row[1] for row in columns(db, table)]
    digest.update(json.dumps(names, ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
    count = 0
    for row in db.execute('SELECT rowid,* FROM ' + quoted(table) + ' ORDER BY rowid'):
        digest.update(json.dumps([encode_value(value) for value in row], ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
        count += 1
    return {'rows': count, 'typedRowidSha256': digest.hexdigest(), 'columns': names}


def sequences(db, names):
    if not db.execute("SELECT 1 FROM sqlite_schema WHERE name='sqlite_sequence'").fetchone():
        return {}
    return {name: seq for name, seq in db.execute('SELECT name,seq FROM sqlite_sequence') if name in names}


def check_database(db):
    if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise ValueError('SQLite integrity check failed')
    if db.execute('PRAGMA foreign_key_check').fetchall():
        raise ValueError('SQLite foreign key check failed')


def run_adapter(command, release, root, capture=None):
    args = ['node', '--experimental-strip-types', str(HERE / 'adapter.mjs'), command, str(release), str(root)]
    if capture is not None:
        args.append(str(capture))
    result = subprocess.run(args, text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


def private_json(path, value):
    with open(path, 'x', encoding='utf8') as out:
        os.chmod(path, 0o600)
        json.dump(value, out, indent=2, ensure_ascii=False)
        out.write('\n')
        out.flush()
        os.fsync(out.fileno())


def sync_dir(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def import_storage(source_db, capture_dir, destination, release=DEFAULT_RELEASE, expected_sha256=None):
    source_db = canonical_path(source_db, 'source database file')
    capture_dir = canonical_path(capture_dir, 'capture directory')
    release = canonical_path(release, 'engine release directory')
    destination = Path(destination)
    if not destination.is_absolute() or destination.name in ('', '.', '..'):
        raise ValueError('Destination must be a NEW absolute directory')
    canonical_path(destination.parent, 'destination parent directory')
    if destination.exists() or destination.is_symlink():
        raise FileExistsError('Destination must not exist; use a NEW candidate directory')
    initial_source_hash = file_hash(source_db)
    if expected_sha256 and initial_source_hash != expected_sha256:
        raise ValueError('Source database SHA-256 does not match expected value')
    initial_manifest_hash = file_hash(capture_dir / 'objects.json')
    original = source_connection(source_db)
    try:
        check_database(original)
        original_tables = tables(original)
        if not FOUNDATION_TABLES <= original_tables:
            raise ValueError('Missing expected Tervory foundation tables: ' + ','.join(sorted(FOUNDATION_TABLES - original_tables)))
        if original.execute('SELECT count(*) FROM tervory_job_write_guards').fetchone()[0]:
            raise ValueError('Snapshot contains an in-progress atomic job write guard')
        # Reserve target exclusively. A runnable marker exists only under this
        # child until all import checks pass; intended target is not runnable.
        destination.mkdir(mode=0o700)
        pending = destination / '.import-pending'
        run_adapter('initialize', release, pending)
        target = sqlite3.connect(pending / 'engine.sqlite')
        try:
            target.execute('PRAGMA foreign_keys=OFF')
            target.execute('PRAGMA synchronous=FULL')
            target_tables = tables(target) - {'tervory_schema_migrations'}
            unrecognized = original_tables - target_tables - PROVENANCE_TABLES
            if unrecognized:
                raise ValueError('Unreviewed cloud Tervory tables: ' + ','.join(sorted(unrecognized)))
            imported = sorted(original_tables & target_tables)
            variants = []
            for name in imported:
                if any(row[6] for db in [original, target] for row in db.execute('PRAGMA table_xinfo(' + quoted(name) + ')')):
                    raise ValueError('Generated/hidden columns require a separately reviewed mapping: ' + name)
                left, right = columns(original, name), columns(target, name)
                if len(left) != len(right):
                    raise ValueError('Schema column mismatch in ' + name)
                for source_column, target_column in zip(left, right):
                    if source_column == target_column:
                        continue
                    comparable_source, comparable_target = list(source_column), list(target_column)
                    if (name, source_column[1]) in NULLABILITY_VARIANTS and source_column[3] == 1 and target_column[3] == 0:
                        comparable_source[3] = comparable_target[3]
                        variants.append({'table': name, 'column': source_column[1], 'difference': 'cloud explicit NOT NULL on TEXT primary key'})
                    if comparable_source != comparable_target:
                        raise ValueError('Unreviewed schema mismatch: ' + name + '.' + source_column[1])
                # Explicit rowid copy is required; WITHOUT ROWID is unsupported.
                original.execute('SELECT rowid FROM ' + quoted(name) + ' LIMIT 0')
            if any(target.execute('SELECT count(*) FROM ' + quoted(name)).fetchone()[0] for name in imported):
                raise ValueError('Initialized target is unexpectedly nonempty')
            trigger_rows = target.execute("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name").fetchall()
            target.execute('BEGIN IMMEDIATE')
            try:
                for name, sql in trigger_rows:
                    target.execute('DROP TRIGGER ' + quoted(name))
                for name in imported:
                    names = [row[1] for row in columns(original, name)]
                    insert = 'INSERT INTO ' + quoted(name) + '(rowid,' + ','.join(map(quoted, names)) + ') VALUES(' + ','.join('?' for _ in range(len(names) + 1)) + ')'
                    cursor = original.execute('SELECT rowid,* FROM ' + quoted(name) + ' ORDER BY rowid')
                    while batch := cursor.fetchmany(1000):
                        target.executemany(insert, batch)
                source_sequences = sequences(original, imported)
                for name in imported:
                    target.execute('DELETE FROM sqlite_sequence WHERE name=?', (name,))
                target.executemany('INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)', source_sequences.items())
                for name, sql in trigger_rows:
                    target.execute(sql)
                if target.execute("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name").fetchall() != trigger_rows:
                    raise ValueError('Destination trigger definitions were not restored exactly')
                check_database(target)
                target.commit()
            except BaseException:
                target.rollback()
                raise
            verified_tables = {}
            for name in imported:
                before, after = table_digest(original, name), table_digest(target, name)
                if before != after:
                    raise ValueError('Imported rowid/value/type/hash mismatch: ' + name)
                verified_tables[name] = after
            if source_sequences != sequences(target, imported):
                raise ValueError('Autoincrement sequence mismatch')
            if target.execute("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name").fetchall() != trigger_rows:
                raise ValueError('Missing destination triggers')
            target.execute('PRAGMA foreign_keys=ON')
            check_database(target)
            # Close WAL safely before final publication into intended root.
            target.execute('PRAGMA wal_checkpoint(TRUNCATE)')
            target.execute('PRAGMA journal_mode=DELETE')
            provenance = {}
            for name in sorted(original_tables & PROVENANCE_TABLES):
                provenance[name] = {'schema': original.execute('SELECT sql FROM sqlite_schema WHERE type=\'table\' AND name=?', (name,)).fetchone()[0],
                    'columns': [row[1] for row in columns(original, name)],
                    'rows': [[encode_value(value) for value in row] for row in original.execute('SELECT rowid,* FROM ' + quoted(name) + ' ORDER BY rowid')],
                    'digest': table_digest(original, name)}
            jobs = [dict(zip(['id', 'status', 'cursor_record', 'total_attempts', 'lease_token', 'lease_expires_at'], row)) for row in original.execute('SELECT id,status,cursor_record,total_attempts,lease_token,lease_expires_at FROM tervory_processing_jobs ORDER BY id')]
        finally:
            target.close()
        objects = run_adapter('objects', release, pending, capture_dir)
        run_adapter('verify-runtime', release, pending)
        with sqlite3.connect(pending / 'engine.sqlite') as closed_copy:
            closed_copy.execute('PRAGMA wal_checkpoint(TRUNCATE)')
            closed_copy.execute('PRAGMA journal_mode=DELETE')
        # sqlite3's context manager commits but does not close its connection.
        closed_copy.close()
        if file_hash(source_db) != initial_source_hash or file_hash(capture_dir / 'objects.json') != initial_manifest_hash:
            raise ValueError('Preserved source database or object manifest changed during import')
        receipt = {'status': 'IMPORTED_AND_VERIFIED', 'authoritative': False,
            'purpose': 'Candidate runtime; single-writer cutover requires separate final cloud-delta reconciliation and service checks',
            'createdAt': datetime.now(timezone.utc).isoformat(), 'sourceDatabase': str(source_db),
            'sourceDatabaseSha256': initial_source_hash, 'captureDirectory': str(capture_dir), 'captureObjectsManifestSha256': initial_manifest_hash,
            'engineRelease': str(release), 'destination': str(destination), 'tables': verified_tables,
            'importedTableCount': len(imported), 'importedRowCount': sum(item['rows'] for item in verified_tables.values()),
            'sequences': source_sequences, 'schemaVariants': variants, 'jobsUnchanged': jobs, 'objects': objects['copied'],
            'cloudOnlyProvenance': provenance, 'newEmptyTables': sorted(target_tables - original_tables),
            'engineDatabaseSha256': file_hash(pending / 'engine.sqlite'),
            'verification': {'rowidsAndTypedValues': True, 'allImportedTableHashes': True, 'foreignKeys': True, 'integrity': True,
                'triggerDefinitionsRestored': True, 'sourceDatabaseUnchanged': True, 'originalBytesAndMetadata': True,
                'runtimeStartup': True, 'processingStarted': False}}
        private_json(destination / 'import-receipt.json', receipt)
        # No service can open intended root until this marker is published LAST.
        for name in ['engine.sqlite', 'objects']:
            os.rename(pending / name, destination / name)
        sync_dir(destination)
        os.rename(pending / 'storage.json', destination / 'storage.json')
        pending.rmdir()
        sync_dir(destination)
        sync_dir(destination.parent)
        return receipt
    finally:
        original.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-db', required=True, type=Path)
    parser.add_argument('--capture-dir', required=True, type=Path)
    parser.add_argument('--destination', required=True, type=Path)
    parser.add_argument('--engine-release', type=Path, default=DEFAULT_RELEASE)
    parser.add_argument('--expected-source-sha256')
    args = parser.parse_args()
    try:
        receipt = import_storage(args.source_db, args.capture_dir, args.destination, args.engine_release, args.expected_source_sha256)
    except Exception as error:
        print(json.dumps({'status': 'IMPORT_FAILED', 'error': str(error), 'destinationRunnable': (args.destination / 'storage.json').exists()}), file=sys.stderr)
        return 1
    print(json.dumps({'status': receipt['status'], 'destination': receipt['destination'],
        'tables': receipt['importedTableCount'], 'rows': receipt['importedRowCount'], 'objects': len(receipt['objects']),
        'sourceDatabaseSha256': receipt['sourceDatabaseSha256'], 'receipt': str(args.destination / 'import-receipt.json')}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
