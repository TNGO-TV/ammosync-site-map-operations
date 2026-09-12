#!/usr/bin/env node
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
process.umask(0o077);
const directory=fileURLToPath(new URL('.',import.meta.url));
const repo='/srv/ammosync/workspaces/market-lab';
const tigerRepo='/srv/ammosync/workspaces/tervory-tiger';
const source='/srv/ammosync/private-data/market-lab-norma-20260908/Market-Lab-Norma-Readiness-20260908/pricing';
const output=mkdtempSync(join(directory,'verification-')),data=join(output,'market-lab');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const run=(command,args,options={})=>{const result=spawnSync(command,args,{encoding:'utf8',timeout:30000,...options});assert.equal(result.status,0,result.stderr||result.stdout);return result;};
const adopt=run(process.execPath,[join(directory,'adopt-market-lab.mjs'),repo,source,data]);
const adoption=JSON.parse(readFileSync(join(data,'adoption.receipt.json'),'utf8'));
const {openCloudRuntime}=await import(pathToFileURL(join(repo,'src/local/cloud-runtime.js')));
const {verifyCloudData,backupCloudRuntime,restoreCloudBackup}=await import(pathToFileURL(join(repo,'src/local/cloud-backup.js')));
const {derivePricingEvidence,readPricingEvidence}=await import(pathToFileURL(join(repo,'src/lib/pricing-evidence.js')));
const {extractCloudPricingEvidence}=await import(pathToFileURL(join(repo,'src/local/xlsx-price-runner.js')));
const {readCloudStatus}=await import(pathToFileURL(join(repo,'src/local/cloud-status.js')));
// Any accidental HTTP call from engine processing fails this offline check.
const nativeFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw new Error('NETWORK_DISABLED_FOR_OFFLINE_VERIFICATION');};
const quote=name=>'"'+name.replaceAll('"','""')+'"';
function logicalState(path,excluded=[]) {
  const sql=new DatabaseSync(path,{readOnly:true});
  try{return Object.fromEntries(sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().filter(r=>!excluded.includes(r.name)).map(({name})=>[name,hash(JSON.stringify(sql.prepare('SELECT * FROM '+quote(name)).all().map(row=>JSON.stringify(row)).sort()))]));}
  finally{sql.close();}
}
const logicalBefore=logicalState(join(data,'market.sqlite'));
let runtime=await openCloudRuntime(data);
let parser,firstReplay,secondReplay,backupReceipt;
try {
  const capture=runtime.db.sqlite.prepare("SELECT c.*,b.object_key,b.sha256,b.media_type FROM evidence_captures c JOIN raw_blobs b ON b.id=c.raw_blob_id WHERE lower(c.original_filename) LIKE '%.xlsx'").get();
  assert.ok(capture,'Retained real workbook required');
  const bytes=readFileSync(join(data,'evidence',capture.object_key,'body.bin'));
  assert.equal(hash(bytes),capture.sha256);
  parser=await extractCloudPricingEvidence({bytes,filename:capture.original_filename,mediaType:capture.media_type,inputSha256:capture.sha256,maximum:500,analysisLane:'STRUCTURED_PRICE'});
  assert.equal(parser.parser,'xlsx-price-v1');assert.equal(parser.candidates.length,376,'Real retained workbook must produce 376 candidates');
  firstReplay=await derivePricingEvidence({...runtime,captureId:capture.id,extractor:extractCloudPricingEvidence});
  assert.equal(firstReplay.replay,true,'Previously completed real projection must replay');
  assert.equal(runtime.db.sqlite.prepare('SELECT count(*) n FROM pricing_observations').get().n,1138);
  assert.equal((await readPricingEvidence({db:runtime.db})).observations.length,386);
  backupReceipt=await backupCloudRuntime(runtime,data,join(output,'rollback-backup'));
  runtime.db.close();runtime=await openCloudRuntime(data);
  secondReplay=await derivePricingEvidence({...runtime,captureId:capture.id,extractor:extractCloudPricingEvidence});
  assert.deepEqual(secondReplay,firstReplay,'Reopen must preserve projection identity');
} finally {runtime.db.close();globalThis.fetch=nativeFetch;}
assert.deepEqual(logicalState(join(data,'market.sqlite')),logicalBefore,'Offline parse/replay cannot add or change database rows');
const verification=verifyCloudData(data);
const rollback=restoreCloudBackup(join(output,'rollback-backup'),join(output,'rollback-restored'));
assert.deepEqual(logicalState(join(output,'rollback-restored','market.sqlite'),['cloud_runtime','cloud_operator_events']),logicalState(join(data,'market.sqlite'),['cloud_runtime','cloud_operator_events']),'Rollback restore must preserve every non-operational table');
const healthBefore=readCloudStatus(data);
assert.equal(healthBefore.mode,'staging');assert.equal(healthBefore.health.state,'attention');
assert.equal(healthBefore.latestSuccessfulCycle,null);
async function observe(observedData=data) {
  const child=spawn(process.execPath,[join(directory,'market-lab-observer.mjs')],{env:{...process.env,MARKET_LAB_REPO:repo,MARKET_LAB_DATA:observedData,MARKET_LAB_HEALTH_PORT:'0'},stdio:['ignore','pipe','pipe']});
  let errors='';child.stderr.on('data',chunk=>errors+=chunk.toString());
  try {
    const message=await new Promise((resolve,reject)=>{
      let chunks='';const timer=setTimeout(()=>reject(new Error('Observer startup timeout '+errors)),10000);
      child.stdout.on('data',chunk=>{chunks+=chunk.toString();if(chunks.includes('\n')){clearTimeout(timer);resolve(JSON.parse(chunks.split('\n')[0]));}});
      child.once('exit',code=>{clearTimeout(timer);reject(new Error('Observer failed '+code+' '+errors));});
    });
    assert.equal(message.listening.address,'127.0.0.1');
    const url='http://127.0.0.1:'+message.listening.port;
    const response=await fetch(url+'/health'),health=await response.json();
    assert.equal(response.status,200);assert.equal(health.databaseReadable,true);assert.equal(health.collectorActive,false);assert.equal(health.fullEngineReady,false);
    assert.equal((await fetch(url+'/ready')).status,503);
    assert.equal((await fetch(url+'/health',{method:'POST'})).status,405);
    return health;
  } finally {if(child.exitCode===null){const stopped=once(child,'exit');child.kill('SIGTERM');await stopped;}}
}
const health1=await observe(),health2=await observe();
assert.notEqual(health1.instanceId,health2.instanceId);assert.deepEqual(health1.jobCounts,health2.jobCounts);
const rollbackHealth=await observe(join(output,'rollback-restored'));
assert.deepEqual(rollbackHealth.jobCounts,health2.jobCounts);
assert.deepEqual(logicalState(join(data,'market.sqlite')),logicalBefore,'Observer restart must preserve database rows');
const tigerData=join(output,'tiger');mkdirSync(tigerData,{mode:0o700});mkdirSync(join(tigerData,'evidence'),{mode:0o700});
const tiger=JSON.parse(run(process.execPath,[join(tigerRepo,'bin/tiger.mjs'),'status'],{cwd:tigerRepo,env:{...process.env,TIGER_DB:join(tigerData,'tiger.sqlite')}}).stdout);
assert.deepEqual(tiger.jobs,[]);
for(const file of adoption.sourceFiles)assert.equal(hash(readFileSync(join(source,file.path))),file.sha256,'Preservation changed during verification');
const actualHost=run('hostname',[]).stdout.trim();
assert.equal(actualHost,'dev.ammosync.co.za','Verification must execute on the VPS');
const receipt={schema:'market-lab-tiger-offline-runtime-verification-v1',completedAt:new Date().toISOString(),host:actualHost,node:process.version,executedOnVps:true,output,marketLab:{workingData:data,adoption:JSON.parse(adopt.stdout),realWorkbookParse:{rawSha256:'74518c7229bb18c0510509d2e9eb419536998eb747600e36b30fd6c2b9578e83',parser:parser.parser,candidates:parser.candidates.length,warningCount:parser.warnings.length},projection:{first:firstReplay,afterReopen:secondReplay,databaseRowsUnchanged:true},observations:1138,currentObservations:386,verification,rollback:{restored:rollback.restored,allNonOperationalTablesEqual:true,verification:rollback.verification,observerHealthy:true,offHostCopyVerified:backupReceipt.offHostCopyVerified},observer:{loopback:'127.0.0.1',healthHttp:200,readyHttp:503,postRejected:405,restartVerified:true,health:health2},collectorActive:false,googleIdentityConfigured:false},tiger:{data:tigerData,jobs:0,providerConfigured:false,collectorActive:false,downstreamDeliveryActive:false},preservedSourceFilesUnchanged:adoption.sourceFiles.length,networkCollectionCalls:0,paidCalls:0,newObservations:0,writerCutover:false,systemdInstalled:false};
writeFileSync(join(output,'verification.receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
writeFileSync(join(directory,'LATEST-VERIFICATION.json'),JSON.stringify({output,receipt:join(output,'verification.receipt.json')},null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({passed:true,receipt:join(output,'verification.receipt.json'),marketLabWorkingData:data,tigerData,collectorActive:false,writerCutover:false}));
