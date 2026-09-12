import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const schema=JSON.parse(readFileSync(new URL('../../docs/contracts/tervory-map-handover-v1.schema.json',import.meta.url),'utf8'));
const ajv=new Ajv({allErrors:true,strict:false});addFormats(ajv);const validate=ajv.compile(schema);
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=r=>JSON.stringify(['licenseName','premiseStreet','premiseCity','premiseState','premiseZip'].map(k=>r[k].trim().toUpperCase()));
const timestamp=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))?Date.parse(s):NaN;
const safeUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
// Operator-only offline assessment. Context is independently assembled from trusted
// receipts/current registry/owner state and locally hashed evidence, never the package.
export function reviewHandover(bytes,context,now=Date.now()){
 if(bytes.length>256*1024)throw new Error('PACKAGE_TOO_LARGE');
 let data;try{data=JSON.parse(bytes.toString('utf8'));}catch{throw new Error('INVALID_JSON');}
 if(!validate(data))throw new Error('SCHEMA_INVALID: '+validate.errors.map(e=>`${e.instancePath} ${e.keyword}`).join('; '));
 const packageHash=hash(bytes),exported=timestamp(data.exportedAt),checked=timestamp(context.capturedAt);
 if(!Number.isFinite(exported)||exported>now)throw new Error('INVALID_EXPORT_TIME');
 if(context.authorizedPackageSha256!==packageHash)throw new Error('UNAUTHORIZED_PACKAGE_HASH');
 if(!Number.isFinite(checked)||checked>now||now-checked>15*60*1000)throw new Error('STALE_CONTEXT');
 if(!Array.isArray(context.locations)||!Array.isArray(context.evidence)||!Array.isArray(context.priorBatches))throw new Error('INVALID_CONTEXT');
 const prior=context.priorBatches.find(p=>p.batchId===data.batchId);
 if(prior&&prior.sha256!==packageHash)throw new Error('BATCH_ID_CONFLICT');
 const seen=new Set(),fields=[];
 for(const row of data.records){
  const matches=context.locations.filter(l=>l.record.licenseId===row.licenseId);
  if(matches.length>1)throw new Error('AMBIGUOUS_REGISTRY_CONTEXT');
  const current=matches[0];
  for(const field of row.fields){
   const key=JSON.stringify([row.licenseId,field.field]);if(seen.has(key))throw new Error('DUPLICATE_FIELD');seen.add(key);
   const reasons=[],r=field.review,observed=timestamp(field.source.observedAt),reviewed=timestamp(r.reviewedAt),expires=timestamp(r.expiresAt);
   if(!current||current.record.licenseNumber!==row.licenseNumber||identity(current.record)!==identity(row.identity))reasons.push('LOCATION_MISMATCH');
   if(!current||current.snapshotId!==data.snapshotId||current.sourcePeriod!==data.sourcePeriod)reasons.push('SNAPSHOT_MISMATCH');
   if(!Number.isFinite(observed)||observed>exported)reasons.push('INVALID_OBSERVATION_TIME');
   if(r.status!=='VERIFIED'||!r.publicEligible||!r.locationConfirmed)reasons.push('NOT_REVIEWED_FOR_PUBLICATION');
   if(r.status==='VERIFIED'&&(!Number.isFinite(reviewed)||reviewed<observed||reviewed>exported||!Number.isFinite(expires)||expires<=reviewed||expires<=now))reasons.push('INVALID_OR_EXPIRED_REVIEW');
   if(!safeUrl(field.source.url)||(field.field==='website'&&!safeUrl(field.value)))reasons.push('UNSAFE_URL');
   if(!context.evidence.some(e=>e.url===field.source.url&&e.sha256===field.source.sha256))reasons.push('EVIDENCE_NOT_CORROBORATED');
   if(field.field==='coordinates'&&current?.profile)reasons.push('EXISTING_OWNER_DECISION');
   const before=field.field==='website'?current?.record.website??null:current?.profile??null;
   const status=reasons.length?'HOLD':'READY_FOR_OWNER_REVIEW';
   fields.push({licenseId:row.licenseId,field:field.field,status,reasons,expectedOwnerVersion:current?.profile?.version??0,...(reasons.length?{}:{before,proposed:field.value})});
  }
 }
 return {contractVersion:1,batchId:data.batchId,packageSha256:packageHash,assessedAt:new Date(now).toISOString(),contextCapturedAt:context.capturedAt,replay:!!prior,mode:'PRIVATE_PREFLIGHT_NO_WRITES',summary:{total:fields.length,ready:fields.filter(f=>f.status==='READY_FOR_OWNER_REVIEW').length,held:fields.filter(f=>f.status==='HOLD').length},fields};
}
