import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { addressKey, projectLocation } from '../lib/dealer-map/contracts.ts';
import { validateClaimReview, claimLocation } from '../lib/dealer-map/claims.ts';
const root=new URL('../',import.meta.url);
const contracts=ts.transpileModule(readFileSync(new URL('lib/dealer-map/contracts.ts',root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const encoded=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const pilotCode=ts.transpileModule(readFileSync(new URL('lib/dealer-map/pilot.ts',root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('"./contracts"',JSON.stringify(encoded(contracts)));
const {NEVADA_PILOT,pilotProfile}=await import(encoded(pilotCode));
const record=p=>({licenseId:p.id,licenseNumber:p.license,licenseName:p.identity[0],businessName:null,premiseStreet:p.identity[1],premiseCity:p.identity[2],premiseState:p.identity[3],premiseZip:p.identity[4],website:null});
test('real pilot pins are grey, address-bound and revoked by any saved owner profile',()=>{
 for(const p of NEVADA_PILOT){const r=record(p),seed=pilotProfile(r);assert.equal(projectLocation(r,seed).participation,'UNJOINED');assert.equal(projectLocation(r,seed).coordinates.latitude,p.lat/1e6);
 assert.equal(pilotProfile({...r,premiseStreet:'moved'}),undefined);assert.equal(pilotProfile({...r,licenseNumber:'changed'}),undefined);
 const removed={...seed,coordinates_public:0,version:1};assert.equal(projectLocation(r,pilotProfile(r,removed)).coordinates,null);
 const moved={...removed,address_key:'old identity'};assert.equal(pilotProfile(r,moved),moved);assert.equal(projectLocation(r,moved).coordinates,null);
 }
});
test('claim verification requires explicit evidence, authority confirmation and current version',()=>{
 const v={id:'claim-123',status:'VERIFIED',version:0,note:'Verified through business callback',confirmRepresentative:true};assert.equal(validateClaimReview(v).status,'VERIFIED');
 for(const patch of [{confirmRepresentative:false},{note:'ok'},{version:-1},{status:'JOINED'},{id:'x'}])assert.throws(()=>validateClaimReview({...v,...patch}));
 const p=NEVADA_PILOT[0];assert.equal(claimLocation({address_key:addressKey(record(p)),license_id:p.id}).query,p.identity[0]);
});
function database(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(readFileSync(new URL('drizzle/0028_dealer_map_participation.sql',root),'utf8'));db.prepare('INSERT INTO dealer_map_claims VALUES (?,?,?,?,?,?,?,?,?)').run('claim-123','branch','address','user','email@example.org','Name','Owner','Evidence','2026-09-08T00:00:00.000Z');db.exec(readFileSync(new URL('drizzle/0029_dealer_claims_inbox.sql',root),'utf8'));return db;}
test('additive inbox migration retains old claims and applies pending defaults',()=>{
 const db=database(),claim=db.prepare('SELECT * FROM dealer_map_claims').get();assert.equal(claim.note,'Evidence');assert.equal(claim.status,'PENDING');assert.equal(claim.version,0);assert.equal(claim.license_number,null);
 assert.throws(()=>db.exec("UPDATE dealer_map_claims SET status='JOINED'"),/INVALID_CLAIM_STATUS/);db.close();
});
test('claim review history is immutable and duplicate versions roll back the decision',()=>{
 const db=database();db.prepare('INSERT INTO dealer_claim_events VALUES (?,?,?,?,?,?,?)').run('event-1','claim-123',1,'VERIFIED','owner','now','Confirmed');db.exec("UPDATE dealer_map_claims SET status='VERIFIED',version=1");
 assert.equal(db.prepare('SELECT count(*) AS n FROM dealer_map_profiles').get().n,0);
 db.exec('BEGIN');try{db.exec("UPDATE dealer_map_claims SET status='REJECTED',version=2");db.prepare('INSERT INTO dealer_claim_events VALUES (?,?,?,?,?,?,?)').run('event-2','claim-123',1,'REJECTED','owner','now','Conflict');assert.fail('must conflict');}catch(e){db.exec('ROLLBACK');assert.match(e.message,/UNIQUE/);}
 assert.equal(db.prepare('SELECT status FROM dealer_map_claims').get().status,'VERIFIED');
 assert.throws(()=>db.exec("UPDATE dealer_claim_events SET note='rewrite'"),/CLAIM_EVENT_IMMUTABLE/);assert.throws(()=>db.exec('DELETE FROM dealer_claim_events'),/CLAIM_EVENT_IMMUTABLE/);db.close();
});
// Execute the actual handlers against SQLite with authenticated context and registry adapters.
const harness={owner:true,user:{userId:'user',email:'email@example.org'},db:null,records:[]};
globalThis.__mapInboxTest=harness;
const adapter=encoded(`const h=globalThis.__mapInboxTest;
export function getD1(){return {prepare(sql){const stmt=h.db.prepare(sql);let args=[];return {bind(...a){args=a;return this},async first(){return stmt.get(...args)||null},async all(){return {results:stmt.all(...args)}},async run(){return stmt.run(...args)}}},async batch(statements){h.db.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());h.db.exec('COMMIT');return out;}catch(e){h.db.exec('ROLLBACK');throw e}}}}
export async function requireTervoryOwner(){if(!h.owner)throw new Error('Forbidden');return {id:'owner'}}
export function tervoryError(){return Response.json({message:'Forbidden'},{status:403})}
export async function mapBody(r){return r.json()}
export async function readMapRegistry(){return {records:h.records}}
export async function getChatGPTUser(){return h.user}
export async function getOwnerUser(){return h.user}
export async function resolveMapLocation(){return h.records[0]}
export class ReviewHttpError extends Error {constructor(status,code,message){super(message);this.name='ReviewHttpError';this.status=status;this.code=code}}
export function resolveRuntimeMode(){return 'PILOT'}
export function getServerEnvironment(){return {}}
export async function requireDealerClaimActor(){if(!h.user)throw new ReviewHttpError(401,'AUTHENTICATION_REQUIRED','Sign in');return {identity:h.user}}
export async function getDeskDealerClaim(){return null}
export async function insertDeskDealerClaim(){return {id:'desk',status:'PENDING'}}
export function listDeskDealerMap(){return []}
`);
const claimLib=encoded(ts.transpileModule(readFileSync(new URL('lib/dealer-map/claims.ts',root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const mutationCode=ts.transpileModule(readFileSync(new URL('lib/dealer-map/mutations.ts',root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/from "([^"]+)"/g,(_,name)=>'from '+JSON.stringify(name.endsWith('/contracts')?encoded(contracts):name.endsWith('/registry')?adapter:new URL('lib/tervory/site-bridge-http.ts',root).href));
async function handler(path){let code=ts.transpileModule(readFileSync(new URL(path,root),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
code=code.replace(/from "([^"]+)"/g,(_,name)=>'from '+JSON.stringify(name.endsWith('/contracts')?encoded(contracts):name.endsWith('/claims')?claimLib:name.endsWith('/mutations')?encoded(mutationCode):name.endsWith('/pilot')?encoded(pilotCode):adapter));return import(encoded(code));}
const inbox=await handler('app/api/dealer-map/claims/route.ts'),own=await handler('app/api/dealer-map/claim/route.ts');
const mapList=await handler('app/api/dealer-map/route.ts');
const request=body=>new Request('https://example.org/api/dealer-map/claims',{method:'POST',headers:{'content-type':'application/json',origin:'https://example.org'},body:JSON.stringify(body)});
test('directory list rejects anonymous/non-owner with OPERATIONS_REQUIRED and never returns registry JSON',async()=>{
 harness.db=database();harness.user=null;harness.records=[{licenseId:'branch',licenseNumber:'lic',licenseName:'Shop',businessName:'Shop',premiseStreet:'1 Main',premiseCity:'Reno',premiseState:'NV',premiseZip:'89501',website:null}];
 const denied=await mapList.GET(new Request('https://example.org/api/dealer-map?state=NV'));
 assert.equal(denied.status,403);
 const body=await denied.json();
 assert.equal(body.locations,undefined);
 assert.match(String(body.message||''),/operations|Closest-dealer/i);
 harness.user={userId:'user',email:'email@example.org'};
 // Owner-path in harness may 503 without full registry/D1 wiring — must not be 401/403 gate.
 const allowed=await mapList.GET(new Request('https://example.org/api/dealer-map?state=NV'));
 assert.notEqual(allowed.status,401);
 assert.notEqual(allowed.status,403);
 harness.db.close();
});
test('private inbox rejects nonowners; claimant status hides other identities and private notes',async()=>{
 harness.db=database();harness.owner=false;
 assert.equal((await inbox.GET(new Request('https://example.org/api/dealer-map/claims'))).status,403);
 assert.equal((await inbox.POST(request({}))).status,403);
 harness.user={userId:'someone-else'};assert.equal((await (await own.GET(new Request('https://example.org/api/dealer-map/claim?id=branch'))).json()).claim,null);
 harness.user={userId:'user'};const result=await (await own.GET(new Request('https://example.org/api/dealer-map/claim?id=branch'))).json();assert.deepEqual(Object.keys(result.claim).sort(),['id','status','created_at','reviewed_at'].sort());
 harness.user=null;assert.equal((await own.GET(new Request('https://example.org/api/dealer-map/claim?id=branch'))).status,401);harness.db.close();
});
test('review handler rechecks registry identity, rejects stale versions and never joins a dealer',async()=>{
 harness.db=database();harness.owner=true;const p=NEVADA_PILOT[0],r=record(p);harness.records=[r];
 harness.db.prepare('UPDATE dealer_map_claims SET license_id=?,address_key=?,license_number=?,state_code=?').run(r.licenseId,addressKey(r),r.licenseNumber,'NV');
 const decision={id:'claim-123',status:'VERIFIED',version:0,note:'Independent business callback checked',confirmRepresentative:true};
 harness.records=[{...r,premiseStreet:'Moved'}];assert.equal((await inbox.POST(request(decision))).status,409);
 harness.records=[r];assert.equal((await inbox.POST(request(decision))).status,200);assert.equal(harness.db.prepare('SELECT status FROM dealer_map_claims').get().status,'VERIFIED');
 assert.equal(harness.db.prepare('SELECT count(*) AS n FROM dealer_map_profiles').get().n,0);
 assert.equal((await inbox.POST(request(decision))).status,409);
 assert.equal(harness.db.prepare('SELECT count(*) AS n FROM dealer_claim_events').get().n,1);harness.db.close();
});
test('inbox cursor handles equal timestamps without duplicate or skipped claims',async()=>{
 harness.db=database();harness.owner=true;
 const insert=harness.db.prepare('INSERT INTO dealer_map_claims (id,license_id,address_key,claimant_id,claimant_email,contact_name,business_role,note,created_at) VALUES (?,?,?,?,?,?,?,?,?)');
 for(let i=0;i<52;i++)insert.run('page-'+String(i).padStart(3,'0'),'branch-'+i,'address','user'+i,'email','Name','Role','Note','2026-09-08T00:00:00.000Z');
 const first=await (await inbox.GET(new Request('https://example.org/api/dealer-map/claims'))).json();assert.equal(first.claims.length,50);assert.equal(first.counts.PENDING,53);
 const second=await (await inbox.GET(new Request('https://example.org/api/dealer-map/claims?'+new URLSearchParams(first.next)))).json();assert.equal(second.claims.length,3);assert.equal(second.next,null);assert.equal(new Set([...first.claims,...second.claims].map(c=>c.id)).size,53);harness.db.close();
});
const manage=await handler('app/api/dealer-map/manage/route.ts');
function profileRequest(location,confirmJoined,version=0){return request({licenseId:location.licenseId,licenseNumber:location.licenseNumber,state:'NV',participation:'JOINED',confirmJoined,note:'Controlled test of completed branch onboarding',latitude:'',longitude:'',version});}
test('complete claim journey keeps review private and joining separate',async()=>{
 harness.db=database();harness.owner=false;const location=record(NEVADA_PILOT[0]);harness.records=[location];harness.user={userId:'new-user',email:'new@example.org'};
 const body={licenseId:location.licenseId,licenseNumber:location.licenseNumber,state:'NV',contactName:'Example Person',businessRole:'Manager',note:'Controlled verification details',authorized:true};
 const first=await own.POST(request(body));assert.equal(first.status,200);const submitted=await first.json();assert.equal(submitted.status,'PENDING');
 const repeated=await (await own.POST(request(body))).json();assert.equal(repeated.reference,submitted.reference);
 assert.equal((await manage.POST(profileRequest(location,true))).status,403);
 harness.owner=true;const review=await inbox.POST(request({id:submitted.reference,status:'VERIFIED',version:0,note:'Private independently checked authority evidence',confirmRepresentative:true}));assert.equal(review.status,200);
 const ownStatus=await (await own.GET(new Request('https://example.org/api/dealer-map/claim?id='+location.licenseId))).json();assert.equal(ownStatus.claim.status,'VERIFIED');assert.doesNotMatch(JSON.stringify(ownStatus),/Private independently|new@example/);
 assert.equal(harness.db.prepare('SELECT count(*) AS n FROM dealer_map_profiles').get().n,0);
 assert.equal((await manage.POST(profileRequest(location,false))).status,400);
 assert.equal((await manage.POST(profileRequest(location,true))).status,200);
 const saved=harness.db.prepare('SELECT * FROM dealer_map_profiles').get();assert.equal(projectLocation(location,saved).participation,'JOINED');
 assert.equal((await manage.POST(profileRequest(location,true))).status,409);
 assert.equal(projectLocation({...location,premiseStreet:'Moved address'},saved).participation,'UNJOINED');
 harness.user={userId:'different-user',email:'different@example.org'};assert.equal((await (await own.GET(new Request('https://example.org/api/dealer-map/claim?id='+location.licenseId))).json()).claim,null);
 harness.db.close();
});
test('claim submission rejects cross-origin, oversized and mismatched-location requests without writes',async()=>{
 harness.db=database();harness.user={userId:'new-user',email:'new@example.org'};const location=record(NEVADA_PILOT[0]);harness.records=[location];
 const body={licenseId:location.licenseId,licenseNumber:location.licenseNumber,state:'NV',contactName:'Name',businessRole:'Manager',note:'Evidence',authorized:true};
 const cross=new Request('https://example.org/api/dealer-map/claim',{method:'POST',headers:{'content-type':'application/json',origin:'https://other.example'},body:JSON.stringify(body)});assert.equal((await own.POST(cross)).status,400);
 assert.equal((await own.POST(request({...body,note:'x'.repeat(9000)}))).status,400);
 assert.equal((await own.POST(request({...body,licenseId:'another-location'}))).status,400);
 assert.equal((await own.POST(request({...body,authorized:false}))).status,400);
 harness.user=null;assert.equal((await own.POST(request(body))).status,401);
 assert.equal(harness.db.prepare('SELECT count(*) AS n FROM dealer_map_claims').get().n,1);harness.db.close();
});
test('account claim cap allows retry of an existing claim but rejects an eleventh identity',async()=>{
 harness.db=database();harness.user={userId:'capped-user',email:'cap@example.org'};const location=record(NEVADA_PILOT[0]);harness.records=[location];
 const insert=harness.db.prepare('INSERT INTO dealer_map_claims (id,license_id,address_key,claimant_id,claimant_email,contact_name,business_role,note,created_at) VALUES (?,?,?,?,?,?,?,?,?)');
 for(let i=0;i<10;i++)insert.run('cap-'+i,i===0?location.licenseId:'license-'+i,addressKey(location),'capped-user','cap@example.org','Name','Role','Evidence','now');
 const body={licenseId:location.licenseId,licenseNumber:location.licenseNumber,state:'NV',contactName:'Name',businessRole:'Manager',note:'Evidence',authorized:true};
 assert.equal((await own.POST(request(body))).status,200);
 const another={...location,licenseId:'eleventh'};harness.records=[another];assert.equal((await own.POST(request({...body,licenseId:another.licenseId}))).status,429);
 assert.equal(harness.db.prepare("SELECT count(*) AS n FROM dealer_map_claims WHERE claimant_id='capped-user'").get().n,10);harness.db.close();
});
