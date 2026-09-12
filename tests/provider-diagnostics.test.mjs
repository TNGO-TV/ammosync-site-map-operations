import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { analyzeSnapshot, diagnosticTimestamp } from '../lib/provider-diagnostics/analyze.ts';
const captured = JSON.parse(await readFile(new URL('../lib/provider-diagnostics/snapshot.json',import.meta.url),'utf8'));
const clone = () => structuredClone(captured);
const checkedAt = '2026-09-11T18:00:00.000Z';
const check = (r,id) => r.checks.find(c=>c.id===id);
test('real saved service response: connection and missing-auth checks pass, timezone stays unknown',()=>{
 const report=analyzeSnapshot(captured,checkedAt);
 assert.equal(report.feeds.length,17);assert.equal(report.quotas.length,6);
 assert.equal(check(report,'connection').state,'PASS');assert.equal(check(report,'auth-boundary').state,'PASS');
 assert.equal(check(report,'clock').state,'WARNING');assert.ok(report.feeds.every(f=>!f.timeZoneKnown));
 assert.equal(report.providerRequestsDuringValidation,0);
});
test('rechecking does not renew feed timestamps, acquisition time or historical evidence',()=>{
 const first=analyzeSnapshot(captured,checkedAt), later=analyzeSnapshot(captured,'2027-01-01T00:00:00Z');
 assert.deepEqual(first.feeds,later.feeds);assert.deepEqual(first.runs,later.runs);
 assert.equal(first.acquiredAt,later.acquiredAt);assert.notEqual(first.validatedAt,later.validatedAt);
});
test('zero allowance is preserved, missing or numeric-string allowance is not invented',()=>{
 const input=clone();input.payload.quotas.dump={limit:1,used:1,remaining:0};
 delete input.payload.quotas.images;input.payload.quotas.item.remaining='200';
 const r=analyzeSnapshot(input,checkedAt);
 assert.equal(r.quotas.find(q=>q.key==='dump').remaining,0);
 assert.equal(r.quotas.find(q=>q.key==='images').remaining,null);
 assert.equal(r.quotas.find(q=>q.key==='item').remaining,null);
 assert.equal(check(r,'quota').state,'FAIL');assert.equal(check(r,'capacity').state,'WARNING');
});
test('inconsistent or negative quota arithmetic fails',()=>{
 const input=clone();input.payload.quotas.status={limit:48,used:3,remaining:48};input.payload.quotas.updates.used=-1;
 assert.equal(check(analyzeSnapshot(input,checkedAt),'quota').state,'FAIL');
});
test('invalid calendar dates are rejected without automatic date rollover',()=>{
 for(const value of ['2026-02-30 10:00:00','2026-13-01 00:00:00','2026-09-11 24:00:00','not-a-date',null]) assert.equal(diagnosticTimestamp(value).raw,null);
 assert.deepEqual(diagnosticTimestamp('2026-09-11 11:25:58'),{raw:'2026-09-11 11:25:58',zoneKnown:false});
});
test('known-zone future timestamp fails while no timezone is silently assumed',()=>{
 const input=clone();input.payload.distributors[0].last_synced='2026-09-12T11:25:58Z';
 assert.equal(check(analyzeSnapshot(input,checkedAt),'clock').state,'FAIL');
});
test('duplicates and malformed envelopes fail; result records remain bounded',()=>{
 const input=clone();input.payload.distributors.push(input.payload.distributors[0]);
 assert.equal(check(analyzeSnapshot(input,checkedAt),'schema').state,'FAIL');
 input.payload.distributors=Array.from({length:101},(_,i)=>({distributor_code:`feed${i}`,last_synced:'2026-09-11 11:00:00',source:'reference'}));
 const r=analyzeSnapshot(input,checkedAt);assert.equal(check(r,'schema').state,'FAIL');assert.equal(r.feeds.length,100);
 input.payload=null;assert.equal(check(analyzeSnapshot(input,checkedAt),'schema').state,'FAIL');
});
test('unknown provider fields, injected names and secrets never pass the output allowlist',()=>{
 const input=clone();input.payload.api_key='secret-sentinel';input.payload.quotas.secret='secret-sentinel';
 input.payload.distributors[0].private_token='secret-sentinel';input.payload.distributors[1].distributor_code='<script>secret-sentinel</script>';
 const output=JSON.stringify(analyzeSnapshot(input,checkedAt));assert.ok(!output.includes('secret-sentinel'));assert.ok(!output.includes('<script>'));
});
test('a new authenticated failure is not concealed by a previous success',()=>{
 const input=clone();input.httpStatus=429;
 const report=analyzeSnapshot(input,checkedAt);assert.equal(check(report,'connection').state,'FAIL');assert.equal(report.httpStatus,429);
 assert.ok(report.runs.some(r=>r.httpStatus===200));
});
test('unexpected unauthenticated success fails the boundary check',()=>{
 const input=clone();input.runs.find(r=>r.id==='missing-auth').httpStatus=200;
 assert.equal(check(analyzeSnapshot(input,checkedAt),'auth-boundary').state,'FAIL');
});
