import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { addressKey, projectLocation, validateProfile, mapQuery } from '../lib/dealer-map/contracts.ts';
const record={licenseId:'branch-1',licenseNumber:'test-license',licenseName:'Example Legal',businessName:'Example Shop',premiseStreet:'Private premise',premiseCity:'Reno',premiseState:'NV',premiseZip:'89501',website:'https://example.org/',businessEmail:'private@example.org',rawEvidence:'DO NOT PUBLISH'};
const profile={license_id:record.licenseId,address_key:addressKey(record),participation:'JOINED',latitude_e6:39500000,longitude_e6:-119800000,precision:'AREA',coordinate_source:'Owner verified source',coordinates_public:1,updated_at:'2026-09-08',version:1,updated_by:'PRIVATE OWNER'};
test('public projection is an allowlist; candidate research and claimant identity cannot escape',()=>{
 const projected=projectLocation(record,profile);
 assert.equal(projected.participation,'JOINED');assert.equal(projected.coordinates.precision,'AREA');
 assert.deepEqual(Object.keys(projected).sort(),['id','licenseNumber','name','city','state','participation','website','coordinates','updatedAt'].sort());
 assert.doesNotMatch(JSON.stringify(projected),/Private premise|PRIVATE OWNER|private@example|DO NOT PUBLISH/);
});
test('registry presence is grey and location changes invalidate pins and joined status',()=>{
 assert.equal(projectLocation(record).participation,'UNJOINED');assert.equal(projectLocation(record).coordinates,null);
 const moved=projectLocation({...record,premiseStreet:'A different branch'},profile);
 assert.equal(moved.participation,'UNJOINED');assert.equal(moved.coordinates,null);
});
test('private, unsourced, invalid or incomplete coordinates never become public pins',()=>{
 for(const patch of [{coordinates_public:0},{latitude_e6:null},{latitude_e6:91e6},{longitude_e6:181e6},{coordinate_source:null},{precision:null}])assert.equal(projectLocation(record,{...profile,...patch}).coordinates,null);
 assert.equal(projectLocation({...record,website:'javascript:alert(1)'},profile).website,null);
});
const valid={participation:'JOINED',confirmJoined:true,note:'Reviewed branch onboarding',latitude:'39.5',longitude:'-119.8',precision:'AREA',coordinateSource:'Reviewed source URL',coordinatesPublic:true,version:0};
test('joined requires explicit confirmation and both coordinates require provenance',()=>{
 assert.equal(validateProfile(valid).participation,'JOINED');
 for(const patch of [{confirmJoined:false},{latitude:''},{longitude:'200'},{coordinateSource:''},{note:'ok'},{version:-1},{latitude:null}])assert.throws(()=>validateProfile({...valid,...patch}));
 assert.equal(validateProfile({...valid,latitude:'',longitude:''}).latitude,null);
});
test('state and query bounds reject unbounded registry requests',()=>{
 assert.deepEqual(mapQuery(new URLSearchParams()),{state:'NV',query:''});
 for(const input of ['state=XX','q=a','q='+ 'x'.repeat(101)])assert.throws(()=>mapQuery(new URLSearchParams(input)));
});
const sql=readFileSync(new URL('../drizzle/0028_dealer_map_participation.sql',import.meta.url),'utf8');
test('isolated migration creates only site map tables; duplicate claims cannot create joined profiles',()=>{
 const db=new DatabaseSync(':memory:');db.exec(sql);
 assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name),['dealer_map_claims','dealer_map_events','dealer_map_profiles']);
 const insert=db.prepare("INSERT INTO dealer_map_claims VALUES (?,?,?,?,?,?,?,?,?)");
 insert.run('claim','branch','address','user','email@example.org','Name','Owner','Evidence','now');
 assert.throws(()=>insert.run('claim-2','branch','address','user','email@example.org','Name','Owner','Evidence','now'),/UNIQUE/);
 assert.equal(db.prepare('SELECT count(*) AS n FROM dealer_map_profiles').get().n,0);db.close();
});
test('concurrent review version conflict rolls back the entire profile change',()=>{
 const db=new DatabaseSync(':memory:');db.exec(sql);
 db.prepare('INSERT INTO dealer_map_events VALUES (?,?,?,?,?,?,?)').run('first','branch',1,'owner','now','joined','{}');
 db.exec('BEGIN');
 assert.throws(()=>{try{db.prepare('INSERT INTO dealer_map_profiles VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('branch','address','JOINED',null,null,null,null,0,'now','owner',1);db.prepare('INSERT INTO dealer_map_events VALUES (?,?,?,?,?,?,?)').run('second','branch',1,'owner','now','conflict','{}');db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}},/UNIQUE/);
 assert.equal(db.prepare('SELECT count(*) AS n FROM dealer_map_profiles').get().n,0);db.close();
});
test('database rejects incomplete coordinates and preserves review history',()=>{
 const db=new DatabaseSync(':memory:');db.exec(sql);
 assert.throws(()=>db.prepare('INSERT INTO dealer_map_profiles VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('b','a','JOINED',39e6,null,'AREA','a source',1,'now','owner',1),/CHECK/);
 db.prepare('INSERT INTO dealer_map_events VALUES (?,?,?,?,?,?,?)').run('e','b',1,'owner','now','review','{}');
 assert.throws(()=>db.exec("UPDATE dealer_map_events SET note='changed'"),/MAP_EVENT_IMMUTABLE/);
 assert.throws(()=>db.exec('DELETE FROM dealer_map_events'),/MAP_EVENT_IMMUTABLE/);db.close();
});
