"""Read-only comparison of restored cells, schema and migration acceptance facts."""
import hashlib
import json
import pathlib
import sqlite3
import sys

from restore import qi


def cell(name):
    c = qi(name)
    return (f"CASE typeof({c}) WHEN 'null' THEN 'NULL' WHEN 'text' THEN 'CAST(X''' || "
            f"hex(CAST({c} AS BLOB)) || ''' AS TEXT)' WHEN 'blob' THEN 'X''' || hex({c}) || "
            f"'''' WHEN 'integer' THEN CAST({c} AS TEXT) WHEN 'real' THEN CASE WHEN {c} > "
            f"1.7976931348623157e308 THEN '9e999' WHEN {c} < -1.7976931348623157e308 THEN "
            f"'-9e999' ELSE printf('%!.17g', {c}) END END")


def verify(source, database):
    source, database = pathlib.Path(source), pathlib.Path(database)
    db = sqlite3.connect(database.resolve().as_uri() + '?mode=ro&immutable=1', uri=True)
    schema = json.loads((source / 'schema.json').read_text())
    verified = 0
    for item in schema['schema']:
        actual = db.execute('SELECT type, tbl_name, sql FROM sqlite_schema WHERE name=?', (item['name'],)).fetchone()
        if actual != (item['type'], item['tbl_name'], item['sql']):
            raise ValueError('Restored schema differs: ' + item['name'])
        if item['type'] != 'table':
            continue
        table = item['name']
        columns = db.execute('PRAGMA table_xinfo(' + qi(table) + ')').fetchall()
        path = source / 'tables' / (hashlib.sha256(table.encode()).hexdigest() + '.jsonl')
        offset = 0
        for line in path.open():
            page = json.loads(line)
            names = page['columns']
            if 'WITHOUT ROWID' in item['sql'].upper():
                order = ','.join(qi(c[1]) for c in sorted(columns, key=lambda c: c[5]) if c[5])
            else:
                order = qi(names[0])
            query = 'SELECT ' + ','.join(cell(n) for n in names) + ' FROM ' + qi(table) + ' ORDER BY ' + order + ' LIMIT 1000 OFFSET ?'
            rows = [list(row) for row in db.execute(query, (offset,))]
            if rows != page['rows']:
                raise ValueError('Restored cell/type comparison failed: ' + table)
            offset += len(rows)
            verified += len(rows)
    sequences = db.execute('SELECT name, CAST(seq AS TEXT) AS seq FROM sqlite_sequence ORDER BY name').fetchall()
    if [dict(zip(['name', 'seq'], r)) for r in sequences] != schema['sequences']:
        raise ValueError('Sequence high-water marks differ')
    def rows(sql):
        cursor = db.execute(sql)
        return [dict(zip([c[0] for c in cursor.description], row)) for row in cursor]
    result = {'status': 'READONLY_CELL_AND_SCHEMA_COMPARISON_PASSED', 'verified_rows': verified,
        'schema_definitions': len(schema['schema']),
        'sources': rows('SELECT scope_code, original_filename, status,total_records,accepted_records,rejected_records,duplicate_records,warning_records,sha256 FROM tervory_source_files ORDER BY scope_code'),
        'jobs': rows('SELECT status,total_records,accepted_records,warning_records FROM tervory_processing_jobs'),
        'warnings': rows("SELECT record_number,warning_json FROM tervory_source_records WHERE warning_json <> '[]' ORDER BY source_file_id,record_number"),
        'closed_gates': {table: db.execute('SELECT COUNT(*) FROM ' + qi(table)).fetchone()[0] for table in
            ['tervory_reconciliations','tervory_monthly_snapshots','tervory_enrichment_facts']}}
    db.close()
    return result


if __name__ == '__main__':
    print(json.dumps(verify(sys.argv[1], sys.argv[2]), indent=2))
