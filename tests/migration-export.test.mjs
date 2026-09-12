import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cellSql, handleMigrationExport, migrationPaused } from '../lib/migration-export.ts';

test('export literals preserve SQLite storage types and difficult values', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE x(v); INSERT INTO x VALUES(9223372036854775807),(-9223372036854775808),(CAST(X'610062' AS TEXT)),(X'00FF'),(NULL),(0.10000000000000001),(9e999),(-9e999),('quote''text'); CREATE TABLE restored(v)");
  const rows = db.prepare(`SELECT ${cellSql('v')} AS literal FROM x`).all();
  for (const row of rows) db.exec(`INSERT INTO restored VALUES(${row.literal})`);
  assert.deepEqual(db.prepare('SELECT typeof(v) AS t, hex(v) AS h FROM restored').all(), db.prepare('SELECT typeof(v) AS t, hex(v) AS h FROM x').all());
  db.close();
});

test('export is disabled by default and rejects wrong, expired, browser and mutation requests', async () => {
  const base = 'https://ammosync.co.za/api/owner/migration-export';
  const token = 'a'.repeat(64);
  const env = { AMMOSYNC_MIGRATION_TOKEN: token, AMMOSYNC_MIGRATION_EXPIRES_AT: new Date(Date.now()+60_000).toISOString(), DB: { withSession: () => ({}) } };
  const call = (init, e = env) => handleMigrationExport(new Request(base, init), e);
  assert.equal((await call({}, {})).status, 404);
  assert.equal((await call({headers: {authorization: `Bearer ${'b'.repeat(64)}`}})).status, 404);
  assert.equal((await call({headers: {authorization: `Bearer ${token}`}}, {...env, AMMOSYNC_MIGRATION_EXPIRES_AT: '2000-01-01'})).status, 404);
  assert.equal((await call({method: 'POST', headers: {authorization: `Bearer ${token}`}})).status, 403);
  assert.equal((await call({headers: {authorization: `Bearer ${token}`, origin: 'https://ammosync.co.za'}})).status, 403);
  assert.equal((await call({headers: {authorization: `Bearer ${token}`}})).status, 200);
});

test('pause is inactive by default, time bounded, and automatically expires', () => {
  const env = { AMMOSYNC_MIGRATION_PAUSE_FROM: '2026-09-08T16:00:00Z', AMMOSYNC_MIGRATION_PAUSE_UNTIL: '2026-09-08T16:20:00Z' };
  assert.equal(migrationPaused({}), false);
  assert.equal(migrationPaused(env, Date.parse('2026-09-08T15:59:59Z')), false);
  assert.equal(migrationPaused(env, Date.parse('2026-09-08T16:01:00Z')), true);
  assert.equal(migrationPaused(env, Date.parse('2026-09-08T16:20:00Z')), false);
  assert.equal(migrationPaused({...env, AMMOSYNC_MIGRATION_PAUSE_UNTIL: '2026-09-08T18:00:00Z'}, Date.parse('2026-09-08T16:01:00Z')), false);
});

test('handler export restores foreign keys, rowids, sequences and objects without replaying triggers', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE parent(id INTEGER PRIMARY KEY AUTOINCREMENT, value);
    CREATE TABLE child(id TEXT PRIMARY KEY, parent_id INTEGER REFERENCES parent(id));
    CREATE TABLE events(message TEXT); CREATE TRIGGER event AFTER INSERT ON parent BEGIN INSERT INTO events VALUES('insert'); END;
    INSERT INTO parent VALUES(1,CAST(X'610062' AS TEXT)); INSERT INTO parent VALUES(20,X'FF00'); DELETE FROM parent WHERE id=20;
    INSERT INTO child(rowid,id,parent_id) VALUES(7,'child',1);
    CREATE TABLE tervory_source_files(object_key TEXT,sha256 TEXT,byte_size INTEGER);
    CREATE TABLE market_research_capture_submissions(storage_object_key TEXT,ciphertext_sha256 TEXT,ciphertext_byte_size INTEGER);`);
  const bytes = Buffer.from('preserved evidence');
  const hash = value => createHash('sha256').update(value).digest('hex');
  db.prepare('INSERT INTO tervory_source_files VALUES(?,?,?)').run('test/object',hash(bytes),bytes.length);
  const session = { getBookmark: () => 'fixture', prepare(sql) {
    let params = [];
    const statement = {bind(...values) {params=values; return statement;},
      async first() {return db.prepare(sql).get(...params) ?? null;},
      async all() {return {results: db.prepare(sql).all(...params)};}};
    return statement;
  }};
  const token = 'a'.repeat(64);
  const env = {DB: {withSession: () => session}, AMMOSYNC_MIGRATION_TOKEN: token,
    AMMOSYNC_MIGRATION_EXPIRES_AT: new Date(Date.now()+60_000).toISOString(),
    RESEARCH_EVIDENCE: {async get() {return {size: bytes.length, etag:'fixture', body: new ReadableStream({start(c) {c.enqueue(bytes); c.close();}})};}}};
  async function get(params) {
    const response = await handleMigrationExport(new Request('https://ammosync.co.za/api/owner/migration-export?' + new URLSearchParams(params), {headers: {authorization: `Bearer ${token}`}}),env);
    assert.equal(response.status,200);
    return response.json();
  }
  const root = mkdtempSync(join(tmpdir(),'ammosync-restore-test-'));
  mkdirSync(join(root,'tables')); mkdirSync(join(root,'objects'));
  const schema = await get({action:'schema'});
  writeFileSync(join(root,'schema.json'),JSON.stringify(schema));
  const hashes = {};
  for (const table of schema.schema.filter(s=>s.type==='table')) {
    const page = await get({action:'table',table:table.name});
    const digest = await get({action:'table-digest',table:table.name});
    assert.equal(digest.sha256,hash(JSON.stringify([page.table,page.columns,page.rows,page.nextOffset])));
    assert.equal(digest.rowCount,page.rows.length);
    assert.equal(digest.nextOffset,page.nextOffset);
    assert.equal(digest.offset,0);
    const content = JSON.stringify(page)+'\n';
    hashes[table.name]=hash(content);
    writeFileSync(join(root,'tables',hash(table.name)+'.jsonl'),content);
  }
  writeFileSync(join(root,'capture-receipt.json'),JSON.stringify({status:'CAPTURE_VERIFIED',table_sha256:hashes}));
  writeFileSync(join(root,'objects.json'),JSON.stringify(await get({action:'objects'})));
  writeFileSync(join(root,'objects',hash('test/object')+'.bin'),bytes);
  const path=join(root,'restored.sqlite');
  const result=spawnSync('python3',['scripts/migration/restore.py',root,path],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const receipt=JSON.parse(result.stdout);
  assert.equal(receipt.capture_receipt_path,join(root,'capture-receipt.json'));
  assert.equal(receipt.capture_receipt_sha256,hash(readFileSync(join(root,'capture-receipt.json'))));
  const restored=new DatabaseSync(path);
  assert.deepEqual(restored.prepare('SELECT * FROM sqlite_sequence').all(), db.prepare('SELECT * FROM sqlite_sequence').all());
  assert.deepEqual(restored.prepare('SELECT rowid,* FROM child').all(), db.prepare('SELECT rowid,* FROM child').all());
  assert.deepEqual(restored.prepare('SELECT * FROM events').all(), db.prepare('SELECT * FROM events').all());
  const before=hash(readFileSync(path));
  assert.notEqual(spawnSync('python3',['scripts/migration/restore.py',root,path]).status,0);
  assert.equal(hash(readFileSync(path)),before);
  restored.close(); db.close();
});

test('full bucket export preserves pagination, unreferenced objects and version checks', async () => {
  const token='c'.repeat(64), bytes=Buffer.from('unreferenced object');
  const object={key:'orphan/key',size:bytes.length,version:'one',etag:'etag',uploaded:new Date(0),httpMetadata:{contentType:'text/plain'},customMetadata:{kind:'evidence'},checksums:{sha256:createHash('sha256').update(bytes).digest().buffer}};
  let listedOptions;
  const env={AMMOSYNC_MIGRATION_TOKEN:token,AMMOSYNC_MIGRATION_EXPIRES_AT:new Date(Date.now()+60000).toISOString(),RESEARCH_EVIDENCE:{list:async options=>{listedOptions=options;return {objects:[object],truncated:true,cursor:'next'};},head:async()=>object,get:async()=>({...object,body:new ReadableStream({start(c){c.enqueue(bytes);c.close();}})})}};
  const get=(params,headers={authorization:`Bearer ${token}`})=>handleMigrationExport(new Request('https://ammosync.co.za/api/owner/migration-export?'+new URLSearchParams(params),{headers}),env);
  assert.equal((await get({action:'bucket-list'},{})).status,404);
  const list=await (await get({action:'bucket-list',cursor:'old'})).json();
  assert.equal(list.cursor,'next');assert.equal(list.truncated,true);assert.equal(list.objects[0].key,'orphan/key');
  assert.deepEqual(listedOptions,{limit:500,cursor:'old',include:['httpMetadata','customMetadata']});
  assert.equal((await get({action:'bucket-object',key:'orphan/key',version:'old'})).status,409);
  assert.equal(await (await get({action:'bucket-object',key:'orphan/key',version:'one'})).text(),bytes.toString());
  assert.equal((await (await get({action:'bucket-object',key:'orphan/key',metadata:'1'})).json()).customMetadata.kind,'evidence');
  assert.equal((await get({action:'owner-runtime'})).status,409);
  env.AMMOSYNC_MIGRATION_PAUSE_FROM=new Date(Date.now()-1000).toISOString();env.AMMOSYNC_MIGRATION_PAUSE_UNTIL=new Date(Date.now()+60000).toISOString();
  env.TERVORY_ENGINE_API_TOKEN='fixture';env.PLATFORM_SECRET='must-not-export';
  const exported=await (await get({action:'owner-runtime'})).json();
  assert.equal(exported.entries.find(e=>e.key==='TERVORY_ENGINE_API_TOKEN').value,'fixture');
  assert.equal(exported.entries.some(e=>e.key==='PLATFORM_SECRET'||e.key==='AMMOSYNC_MIGRATION_TOKEN'),false);
});
