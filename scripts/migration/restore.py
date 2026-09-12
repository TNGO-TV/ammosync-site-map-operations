"""Restore a captured exporter directory into a NEW isolated SQLite file.

Never opens a preserved or existing destination for writing. Does not start engines.
"""
import hashlib
import json
import pathlib
import sqlite3
import sys


def qi(value):
    return '"' + value.replace('"', '""') + '"'


def restore(source, destination):
    source, destination = pathlib.Path(source), pathlib.Path(destination)
    capture_path = (source / 'capture-receipt.json').resolve(strict=True)
    capture_bytes = capture_path.read_bytes()
    capture = json.loads(capture_bytes)
    if capture['status'] != 'CAPTURE_VERIFIED':
        raise ValueError('capture was not verified')
    for table, expected in capture['table_sha256'].items():
        path = source / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
        with path.open('rb') as handle:
            if hashlib.file_digest(handle, 'sha256').hexdigest() != expected:
                raise ValueError('captured table hash mismatch')
    # Exclusive reservation prevents accidental initialization over preserved data.
    with destination.open('xb'):
        pass
    schema = json.loads((source / 'schema.json').read_text())
    db = sqlite3.connect(destination)
    db.execute('PRAGMA foreign_keys=OFF')
    counts = {}
    sql_path = destination.with_suffix('.sql')
    with sql_path.open('x') as out:
        def execute(sql):
            out.write(sql + ';\n')
            db.execute(sql)
        execute('PRAGMA foreign_keys=OFF')
        execute('BEGIN TRANSACTION')
        for item in schema['schema']:
            if item['type'] == 'table':
                execute(item['sql'])
        for table in sorted(s['name'] for s in schema['schema'] if s['type'] == 'table'):
            count = 0
            path = source / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
            for line in path.open():
                page = json.loads(line)
                if page['table'] != table:
                    raise ValueError('table identity mismatch')
                for row in page['rows']:
                    if len(row) != len(page['columns']):
                        raise ValueError('column count mismatch')
                    execute('INSERT INTO ' + qi(table) + '(' + ','.join(map(qi, page['columns']))
                            + ') VALUES(' + ','.join(row) + ')')
                    count += 1
            counts[table] = count
            if db.execute('SELECT COUNT(*) FROM ' + qi(table)).fetchone()[0] != count:
                raise ValueError('row count mismatch')
        if schema.get('sequences'):
            execute('DELETE FROM sqlite_sequence')
            for seq in schema['sequences']:
                name = seq['name'].replace("'", "''")
                execute("INSERT INTO sqlite_sequence(name,seq) VALUES('" + name + "'," + str(int(seq['seq'])) + ')')
        # Data is inserted before triggers so restoration does not replay events.
        for item in schema['schema']:
            if item['type'] != 'table':
                execute(item['sql'])
        execute('COMMIT')
    integrity = db.execute('PRAGMA integrity_check').fetchall()
    foreign_keys = db.execute('PRAGMA foreign_key_check').fetchall()
    if integrity != [('ok',)] or foreign_keys:
        raise ValueError(f'restore integrity failed: {integrity}; FK errors={len(foreign_keys)}')
    db.close()
    objects = json.loads((source / 'objects.json').read_text())['references']
    for obj in objects:
        path = source / 'objects' / (hashlib.sha256(obj['key'].encode()).hexdigest() + '.bin')
        digest = hashlib.file_digest(path.open('rb'), 'sha256').hexdigest()
        if digest != obj['sha256'] or path.stat().st_size != obj['size']:
            raise ValueError('object hash or size mismatch')
    result = {'status': 'ISOLATED_RESTORE_VERIFIED', 'database': str(destination.resolve()),
              'capture_receipt_path': str(capture_path),
              'capture_receipt_sha256': hashlib.sha256(capture_bytes).hexdigest(),
              'database_sha256': hashlib.file_digest(destination.open('rb'), 'sha256').hexdigest(),
              'sql_sha256': hashlib.file_digest(sql_path.open('rb'), 'sha256').hexdigest(),
              'table_counts': counts, 'object_references': len(objects), 'integrity': 'ok',
              'foreign_key_errors': 0, 'runtime_connected': False}
    destination.with_suffix('.receipt.json').write_text(json.dumps(result, indent=2) + '\n')
    return result


if __name__ == '__main__':
    print(json.dumps(restore(sys.argv[1], sys.argv[2]), indent=2))
