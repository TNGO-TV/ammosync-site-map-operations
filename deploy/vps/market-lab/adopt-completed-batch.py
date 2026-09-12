#!/usr/bin/env python3
"""Adopt completed Drive work and retained pricing into a NEW staging directory.

All input databases are read-only. No network, collection, configuration
activation, or service operation is performed. The completed batch supplies the
runtime/source identity so future Drive replay retains its existing activation.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3


class AdoptionError(RuntimeError):
    pass


def require(condition, code):
    if not condition:
        raise AdoptionError(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def private_directory(path):
    path = Path(path)
    require(path.is_absolute() and path.resolve() == path, 'REAL_ABSOLUTE_PATH_REQUIRED')
    info = path.stat()
    require(path.is_dir() and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            'PRIVATE_OWNED_DIRECTORY_REQUIRED')
    return path


def inventory(path):
    """Include all source files, not just the referenced immutable objects."""
    result = []
    for entry in sorted(path.rglob('*')):
        require(not entry.is_symlink(), 'SOURCE_SYMLINK_REFUSED')
        if entry.is_dir():
            continue
        require(entry.is_file(), 'SOURCE_SPECIAL_FILE_REFUSED')
        data = entry.read_bytes()
        info = entry.stat()
        result.append({'path': str(entry.relative_to(path)), 'bytes': len(data),
                       'sha256': sha(data), 'mode': info.st_mode & 0o777,
                       'mtimeNs': info.st_mtime_ns, 'uid': info.st_uid})
    return result


def readonly(path):
    db = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    db.execute('PRAGMA busy_timeout=5000')
    db.execute('BEGIN')
    return db


def schema(db):
    return [tuple(row) for row in db.execute(
        'SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type,name')]


def columns(db, table):
    return list(db.execute('PRAGMA table_info(' + quote(table) + ')'))


def rows(db, table):
    return [dict(row) for row in db.execute('SELECT * FROM ' + quote(table) + ' ORDER BY rowid')]


def validate_source(db, directory):
    marker = json.loads((directory / 'runtime.json').read_text())
    config = json.loads((directory / 'config.json').read_text())
    require(config.get('schema') == 'market-lab-cloud-runtime-v1'
            and set(config) <= {'schema', 'mode', 'authenticationMode', 'gcloudPath',
                                'cloudSdkConfigDirectory', 'scanIntervalSeconds', 'fileAllowlist', 'siteWatch'},
            'RUNTIME_CONFIG_SCHEMA_INVALID')
    require(config['mode'] == 'staging', 'STAGING_SOURCE_REQUIRED')
    require(config['authenticationMode'] == 'IMPERSONATED_ADC', 'REAL_IMPERSONATED_READER_REQUIRED')
    config_hash = sha(compact(config).encode())
    require(marker['configSha256'] == config_hash, 'SOURCE_CONFIG_BINDING_INVALID')
    state = dict(db.execute('SELECT * FROM cloud_runtime WHERE id=1').fetchone())
    require(state['config_sha256'] == config_hash, 'SOURCE_DATABASE_CONFIG_BINDING_INVALID')
    require(state['worker_token'] is None and state['worker_lease_until'] is None,
            'ACTIVE_WORKER_REFUSED')
    require(state['cycle_id'] is None, 'INCOMPLETE_DISCOVERY_REFUSED')
    require(db.execute("SELECT count(*) FROM cloud_jobs WHERE state IN ('queued','running','failed')").fetchone()[0] == 0,
            'NONTERMINAL_OR_FAILED_JOBS_REFUSED')
    source_receipts = db.execute("SELECT * FROM owner_mutation_receipts WHERE action='source.register' AND idempotency_key=?",
                                 (marker['id'],)).fetchall()
    require(len(source_receipts) == 1, 'RUNTIME_SOURCE_RECEIPT_REQUIRED')
    request = {'displayName': 'AmmoSync approved Drive research folder', 'kind': 'owner_upload',
               'independenceGroup': 'owner-approved-research-drive',
               'rights': {'decision': 'grant', 'basis': 'owner_attestation',
                          'permissions': ['store', 'extract', 'derive_internal', 'quote_private'],
                          'policyVersion': 'rights-v1', 'attestedAt': marker['createdAt'],
                          'evidenceNote': 'Owner authorized continuing Market Lab ingestion from the existing approved research folders; private evidence and claims only. No model processing or training authorization.'}}
    require(source_receipts[0]['request_sha256'] == sha(compact(request).encode()),
            'RUNTIME_SOURCE_REPLAY_MISMATCH')
    return marker, config


def verify_data(db, directory):
    require([r[0] for r in db.execute('PRAGMA integrity_check')] == ['ok'], 'DATABASE_INTEGRITY_FAILED')
    require(not db.execute('PRAGMA foreign_key_check').fetchall(), 'FOREIGN_KEY_CHECK_FAILED')
    count = 0
    for row in db.execute('SELECT object_key,sha256,byte_length FROM raw_blobs'):
        require(re.fullmatch(r'raw/sha256/[a-f0-9]{2}/[a-f0-9]{64}', row['object_key']) is not None,
                'INVALID_EVIDENCE_OBJECT_KEY')
        require(row['object_key'] == 'raw/sha256/' + row['sha256'][:2] + '/' + row['sha256'],
                'EVIDENCE_OBJECT_KEY_HASH_MISMATCH')
        body = directory / 'evidence' / row['object_key'] / 'body.bin'
        require(body.is_file() and not body.is_symlink(), 'EVIDENCE_BODY_MISSING')
        data = body.read_bytes()
        require(len(data) == row['byte_length'] and sha(data) == row['sha256'], 'EVIDENCE_HASH_MISMATCH')
        count += 1
    bad = db.execute('''SELECT count(*) FROM citations ci JOIN claims cl ON cl.id=ci.claim_id
      JOIN evidence_captures ec ON ec.id=ci.evidence_capture_id JOIN raw_blobs b ON b.id=ec.raw_blob_id
      WHERE cl.evidence_capture_id<>ci.evidence_capture_id OR ci.raw_sha256<>b.sha256''').fetchone()[0]
    require(bad == 0, 'CITATION_ANCESTRY_MISMATCH')
    require(db.execute('SELECT count(*) FROM claims c WHERE NOT EXISTS(SELECT 1 FROM citations ci WHERE ci.claim_id=c.id)').fetchone()[0] == 0,
            'UNCITED_CLAIMS_FOUND')
    for row in db.execute('SELECT excerpt,excerpt_sha256 FROM citations'):
        require(sha(row['excerpt'].encode()) == row['excerpt_sha256'], 'CITATION_EXCERPT_HASH_MISMATCH')
    for row in db.execute('SELECT normalized_text,normalized_text_sha256,normalized_text_length FROM pdf_extracted_pages'):
        require(sha(row['normalized_text'].encode()) == row['normalized_text_sha256']
                and len(row['normalized_text']) == row['normalized_text_length'], 'PDF_PAGE_HASH_MISMATCH')
    return {'integrity': ['ok'], 'foreignKeyErrors': 0, 'objectsVerified': count,
            'citationErrors': 0, 'uncitedClaims': 0, 'excerptErrors': 0,
            'counts': {t: db.execute('SELECT count(*) FROM ' + quote(t)).fetchone()[0]
                       for t in ['raw_blobs', 'evidence_captures', 'extraction_runs', 'claims', 'citations',
                                 'pricing_observations', 'pdf_extracted_pages', 'cloud_jobs', 'cloud_job_attempts']}}


def same_values(left, right):
    return left.keys() == right.keys() and all(type(left[k]) is type(right[k]) and left[k] == right[k] for k in left)


def lookup(db, table, pk, row):
    result = db.execute('SELECT * FROM ' + quote(table) + ' WHERE ' + ' AND '.join(quote(c) + ' IS ?' for c in pk),
                        [row[c] for c in pk]).fetchall()
    require(len(result) <= 1, 'NONUNIQUE_PRIMARY_KEY')
    return dict(result[0]) if result else None


def adopt(pricing_data, batch_data, target, batch_receipt, batch_audit):
    os.umask(0o077)
    pricing_data, batch_data = map(private_directory, [pricing_data, batch_data])
    require(pricing_data != batch_data, 'DISTINCT_SOURCES_REQUIRED')
    target = Path(target)
    require(target.is_absolute() and target.resolve() == target and not target.exists(), 'NEW_REAL_TARGET_REQUIRED')
    require(target.parent.is_dir(), 'TARGET_PARENT_REQUIRED')
    for source in [pricing_data, batch_data]:
        require(not target.is_relative_to(source) and not source.is_relative_to(target), 'TARGET_OUTSIDE_SOURCES_REQUIRED')
    batch_receipt, batch_audit = Path(batch_receipt), Path(batch_audit)
    require(batch_receipt.resolve() == batch_receipt and batch_audit.resolve() == batch_audit,
            'REAL_RECEIPT_PATH_REQUIRED')
    proof_hashes = {str(p): sha(p.read_bytes()) for p in [batch_receipt, batch_audit]}
    proof = json.loads(batch_receipt.read_text())
    audit = json.loads(batch_audit.read_text())
    require(proof['schema'] == 'market-lab-vps-drive-batch-v1' and proof['dataDirectory'] == str(batch_data),
            'BATCH_RECEIPT_BINDING_INVALID')
    require(audit['schema'] == 'market-lab-independent-drive-batch-audit-v1'
            and audit['batchDirectory'] == str(batch_data.parent)
            and audit['receiptSha256'] == proof_hashes[str(batch_receipt)]
            and audit['reconciliation']['allInventoriedVersionsAccountedFor'] is True
            and audit['verificationFailures'] == [], 'BATCH_AUDIT_NOT_VERIFIED')
    before = {str(p): inventory(p) for p in [pricing_data, batch_data]}
    original = readonly(pricing_data / 'market.sqlite')
    batch = readonly(batch_data / 'market.sqlite')
    result = None
    try:
        require(schema(original) == schema(batch), 'SCHEMA_MISMATCH')
        original_marker, _ = validate_source(original, pricing_data)
        batch_marker, _ = validate_source(batch, batch_data)
        baseline = {'pricing': verify_data(original, pricing_data), 'batch': verify_data(batch, batch_data)}
        require(all(batch.execute('SELECT count(*) FROM ' + quote(k)).fetchone()[0] == v
                    for k, v in audit['counts'].items()),
                'BATCH_AUDIT_COUNTS_CHANGED')
        migrations = {'pricing': rows(original, 'local_migration_ledger'),
                      'batch': rows(batch, 'local_migration_ledger')}
        require({r['migration_name']: r['migration_sha256'] for r in migrations['pricing']}
                == {r['migration_name']: r['migration_sha256'] for r in migrations['batch']}, 'MIGRATION_CONTENT_MISMATCH')
        tables = [r[0] for r in batch.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")]
        for table in tables:
            require(not any(r['table'] == 'cloud_job_attempts' for r in batch.execute('PRAGMA foreign_key_list(' + quote(table) + ')')),
                    'ATTEMPT_ID_REFERENCED_REMAP_REFUSED')
        target.mkdir(mode=0o700)
        result = sqlite3.connect(target / 'market.sqlite')
        result.row_factory = sqlite3.Row
        batch.backup(result)
        for name in ['runtime.json', 'config.json']:
            shutil.copyfile(batch_data / name, target / name)
        (target / 'evidence').mkdir(mode=0o700)
        for source in [batch_data, pricing_data]:
            for entry in before[str(source)]:
                if not entry['path'].startswith('evidence/'):
                    continue
                destination = target / entry['path']
                if destination.exists():
                    require(sha(destination.read_bytes()) == entry['sha256'], 'EVIDENCE_PATH_CONFLICT')
                else:
                    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    shutil.copyfile(source / entry['path'], destination)
                require(sha(destination.read_bytes()) == entry['sha256'], 'EVIDENCE_COPY_MISMATCH')
        result.execute('PRAGMA foreign_keys=ON')
        result.execute('BEGIN IMMEDIATE')
        result.execute('PRAGMA defer_foreign_keys=ON')
        mapping, inserted, rowid_offsets = {}, {}, {}
        for table in tables:
            if table in ['local_migration_ledger', 'cloud_runtime']:
                continue
            info = columns(result, table)
            names = [r['name'] for r in info]
            pk = [r['name'] for r in sorted(info, key=lambda r: r['pk']) if r['pk']]
            require(pk, 'TABLE_PRIMARY_KEY_REQUIRED')
            integer_key = len(pk) == 1 and next(r['type'].upper() for r in info if r['name'] == pk[0]) == 'INTEGER'
            offset = result.execute('SELECT coalesce(max(rowid),0) FROM ' + quote(table)).fetchone()[0]
            rowid_offsets[table] = 0 if integer_key else offset
            inserted[table] = 0
            for source_row in original.execute('SELECT rowid AS _migration_rowid_,* FROM ' + quote(table) + ' ORDER BY rowid'):
                row = dict(source_row)
                old_rowid = row.pop('_migration_rowid_')
                existing = lookup(result, table, pk, row)
                if existing is not None:
                    if same_values(existing, row):
                        continue
                    require(table == 'cloud_job_attempts', 'ROW_CONFLICT:' + table)
                    old_id = row['id']
                    row['id'] = result.execute('SELECT coalesce(max(id),0)+1 FROM cloud_job_attempts').fetchone()[0]
                    mapping[str(old_id)] = row['id']
                values = [row[c] for c in names]
                insert_names = names
                if not integer_key:
                    insert_names = ['rowid'] + names
                    values = [offset + old_rowid] + values
                try:
                    result.execute('INSERT INTO ' + quote(table) + '(' + ','.join(map(quote, insert_names)) + ') VALUES ('
                                   + ','.join('?' for _ in values) + ')', values)
                except sqlite3.IntegrityError as error:
                    raise AdoptionError('CONSTRAINT_CONFLICT:' + table) from error
                inserted[table] += 1
        # Explicit inserts advance AUTOINCREMENT; preserve any larger historical high-water marks as well.
        sequences = {}
        for source in [batch, original]:
            for row in source.execute('SELECT name,seq FROM sqlite_sequence'):
                sequences[row['name']] = max(sequences.get(row['name'], 0), row['seq'])
        for name, high in sequences.items():
            current = result.execute('SELECT seq FROM sqlite_sequence WHERE name=?', (name,)).fetchone()
            require(current is not None, 'SEQUENCE_MISSING')
            if current[0] < high:
                result.execute('UPDATE sqlite_sequence SET seq=? WHERE name=?', (high, name))
        require(not result.execute('PRAGMA foreign_key_check').fetchall(), 'MERGED_FOREIGN_KEY_CHECK_FAILED')
        result.commit()
        require(schema(result) == schema(batch), 'RESULT_SCHEMA_CHANGED')
        verified_rows = {'pricing': {}, 'batch': {}}
        for label, source in [('pricing', original), ('batch', batch)]:
            for table in tables:
                if table == 'local_migration_ledger' or (label == 'pricing' and table == 'cloud_runtime'):
                    continue
                info = columns(result, table)
                pk = [r['name'] for r in sorted(info, key=lambda r: r['pk']) if r['pk']]
                checked = 0
                for row in rows(source, table):
                    if label == 'pricing' and table == 'cloud_job_attempts':
                        row['id'] = mapping.get(str(row['id']), row['id'])
                    observed = lookup(result, table, pk, row)
                    require(observed is not None and same_values(observed, row), 'TYPED_ROW_COPY_MISMATCH:' + table)
                    checked += 1
                verified_rows[label][table] = checked
        require(rows(result, 'local_migration_ledger') == migrations['batch'], 'BASE_MIGRATION_LEDGER_CHANGED')
        require(validate_source(result, target)[0] == batch_marker, 'BATCH_RUNTIME_IDENTITY_CHANGED')
        verification = verify_data(result, target)
        require(all(inventory(p) == before[str(p)] for p in [pricing_data, batch_data]), 'SOURCE_CHANGED_DURING_ADOPTION')
        require(all(sha(Path(p).read_bytes()) == digest for p, digest in proof_hashes.items()), 'PROOF_CHANGED_DURING_ADOPTION')
        result.close()
        result = None
        receipt = {'schema': 'market-lab-completed-batch-adoption-v1',
                   'completedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   'status': 'MARKET_LAB_COMPLETED_BATCH_ADOPTION_VERIFIED',
                   'state': 'STAGING_UNION_VERIFIED', 'target': str(target),
                   'sources': {'pricing': str(pricing_data), 'batch': str(batch_data)},
                   'proofSha256': proof_hashes, 'inputFiles': before,
                   'inputRuntimeMarkers': {'pricing': original_marker, 'batch': batch_marker},
                   'inputSchedulerStates': {
                       'pricing': dict(original.execute('SELECT * FROM cloud_runtime WHERE id=1').fetchone()),
                       'batch': dict(batch.execute('SELECT * FROM cloud_runtime WHERE id=1').fetchone())},
                   'baseRuntimeIdentity': 'completed_batch', 'migrationLedgerHistories': migrations,
                   'pricingAttemptIdRemap': mapping, 'pricingImplicitRowidOffsets': rowid_offsets,
                   'insertedPricingRows': inserted, 'allInputRowsAndTypesVerified': verified_rows,
                   'sqliteSequenceMinimums': sequences, 'baseline': baseline, 'verification': verification,
                   'outputDatabaseSha256': sha((target / 'market.sqlite').read_bytes()),
                   'sourcesUnchanged': True, 'credentialsCopied': False, 'modelCalls': 0,
                   'networkRequests': 0, 'collectionStarted': False, 'serviceActivated': False,
                   'candidatesMergedAsIndependentEvidence': False,
                   'excludedProofCopies': ['separate one-file acceptance; already represented in the batch']}
        (target / 'adoption.receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        return receipt
    finally:
        if result is not None:
            result.close()
        original.close()
        batch.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['pricing-data', 'batch-data', 'target', 'batch-receipt', 'batch-audit']:
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args()
    try:
        receipt = adopt(args.pricing_data, args.batch_data, args.target, args.batch_receipt, args.batch_audit)
        print(json.dumps({'state': receipt['state'], 'receipt': str(args.target / 'adoption.receipt.json'),
                          'verification': receipt['verification'], 'collectionStarted': False}))
    except (AdoptionError, OSError, sqlite3.Error, KeyError, ValueError) as error:
        print(json.dumps({'state': 'ADOPTION_REFUSED', 'error': str(error) if isinstance(error, AdoptionError) else type(error).__name__,
                          'collectionStarted': False}))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
