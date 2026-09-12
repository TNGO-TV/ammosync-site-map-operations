import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { hostname } from 'node:os';

const root = '/srv/ammosync/runtime/migration-20260908';
const release = '/srv/ammosync/workspaces/tervory-vps-runtime';
const capture = '/srv/ammosync/private-data/sites-live-20260908T1545Z';
const hash = b => createHash('sha256').update(b).digest('hex');
const envFile = async name => Object.fromEntries((await readFile(root + '/' + name + '.env', 'utf8')).trim().split('\n').map(line => { const i=line.indexOf('='); return [line.slice(0,i),line.slice(i+1)]; }));
const validation = await envFile('validation'), candidate = await envFile('candidate');
const unit = name => 'ammosync-tervory-validation-' + name + '.service';
const systemctl = (...args) => execFileSync('systemctl', ['--user', ...args], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(fn, limit=15000) { const end=Date.now()+limit; let value; while(Date.now()<end) { try { value=await fn(); if(value)return value; } catch {} await pause(10); } throw new Error('Acceptance checkpoint timed out'); }
const origin = 'http://127.0.0.1:8809';
const headers = { authorization:'Bearer ' + validation.TERVORY_API_TOKEN };
const api = (path, options={}) => fetch(origin + path, {...options,headers:{...headers,...options.headers}});
const sourceDb = new DatabaseSync(root + '/tervory-candidate/engine.sqlite', {readOnly:true});
const original = sourceDb.prepare("SELECT * FROM tervory_source_files WHERE scope_code='NV'").get(); sourceDb.close();
const bytes = await readFile(capture + '/objects/' + hash(original.object_key) + '.bin');
assert.equal(hash(bytes), original.sha256);
const upload = () => { const form=new FormData(); form.set('datasetKind',original.dataset_kind); form.set('sourcePeriod',original.source_period); form.set('stateCode','NV'); form.set('sourceUrl',original.source_url); form.set('file',new Blob([bytes],{type:'text/csv'}),original.original_filename); return form; };
const db = new DatabaseSync(root + '/tervory-validation/engine.sqlite', {readOnly:true,timeout:5000});
assert.equal(db.prepare('SELECT count(*) AS n FROM tervory_processing_jobs').get().n,0,'Acceptance requires fresh empty ledger');
let rollbackProcess;
try {
  const candidateHeaders={authorization:'Bearer '+candidate.TERVORY_API_TOKEN};
  assert.equal((await fetch('http://127.0.0.1:8808/v1/health')).status,401);
  const standby = await (await fetch('http://127.0.0.1:8808/v1/health',{headers:candidateHeaders})).json();
  assert.equal(standby.status,'STANDBY'); assert.equal(standby.writerActive,false);
  assert.equal((await fetch('http://127.0.0.1:8808/v1/source-files',{method:'POST',headers:candidateHeaders})).status,503);
  assert.equal((await fetch('http://127.0.0.1:8808/v1/health',{headers:{...candidateHeaders,origin:'https://ammosync.co.za'}})).status,403);
  systemctl('start',unit('api'));
  await waitFor(async()=> (await api('/v1/health')).status===200);
  const response=await api('/v1/source-files',{method:'POST',body:upload()});
  assert.equal(response.status,201,await response.clone().text());
  const created=await response.json(),jobId=created.sourceFile.jobId,sourceId=created.sourceFile.id;
  const job=()=>db.prepare('SELECT * FROM tervory_processing_jobs WHERE id=?').get(jobId);
  assert.equal(job().status,'PENDING');
  // The upload API and its client are gone before independent processing begins.
  systemctl('stop',unit('api'));
  assert.equal(systemctl('show',unit('api'),'-p','ActiveState','--value'),'inactive');
  systemctl('start',unit('worker'));
  const partial=await waitFor(()=>{const row=job();return row.cursor_record>0?row:false;});
  assert.ok(partial.cursor_record<859,'Must interrupt before completion');
  systemctl('kill','--signal=SIGKILL','--kill-whom=main',unit('worker'));
  const interrupted=job();
  console.log(JSON.stringify({stage:'WORKER_KILLED_AFTER_COMMITTED_PROGRESS',cursor:interrupted.cursor_record,status:interrupted.status}));
  assert.ok(interrupted.cursor_record<859);
  const recovered=await waitFor(()=>job().status==='SUCCEEDED'?job():false,180000);
  const restarts=Number(systemctl('show',unit('worker'),'-p','NRestarts','--value'));
  assert.ok(restarts>=1);
  assert.equal(recovered.accepted_records,859); assert.equal(recovered.rejected_records,0); assert.equal(recovered.warning_records,0);
  systemctl('stop',unit('worker'));
  systemctl('start',unit('api'));
  await waitFor(async()=> (await api('/v1/health')).status===200);
  const completed=await (await api('/v1/jobs/'+jobId)).json(); assert.equal(completed.job.status,'SUCCEEDED');
  const beforeCount=db.prepare('SELECT count(*) AS n FROM tervory_license_observations').get().n;
  const replay=await api('/v1/source-files',{method:'POST',body:upload()}); assert.equal(replay.status,200);
  assert.equal((await replay.json()).sourceFile.jobId,jobId);
  assert.equal(db.prepare('SELECT count(*) AS n FROM tervory_processing_jobs').get().n,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM tervory_license_observations').get().n,beforeCount);
  assert.equal(beforeCount,859);
  const download=await api('/v1/source-files/'+sourceId+'/original'); assert.equal(download.status,200);
  assert.equal(hash(Buffer.from(await download.arrayBuffer())),original.sha256);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(Object.values(db.prepare('PRAGMA integrity_check').get())[0],'ok');
  systemctl('stop',unit('api')); db.close();
  const backup=await import(pathToFileURL(release+'/adapters/linux/backup.mjs'));
  const manifest=await backup.snapshotStorage(root+'/tervory-validation',root+'/tervory-validation-backup');
  await backup.verifySnapshot(root+'/tervory-validation-backup');
  await backup.restoreSnapshot(root+'/tervory-validation-backup',root+'/tervory-validation-rollback');
  rollbackProcess=spawn('/usr/local/bin/node',['--experimental-strip-types',release+'/scripts/api.mjs'],{env:{...process.env,...validation,TERVORY_DATA_DIR:root+'/tervory-validation-rollback',TERVORY_API_PORT:'8810'},stdio:['ignore','ignore','pipe']});
  let rollbackError=''; rollbackProcess.stderr.on('data',b=>rollbackError+=b);
  const rollbackUrl='http://127.0.0.1:8810';
  await waitFor(async()=> (await fetch(rollbackUrl+'/v1/health',{headers})).status===200);
  const rollbackJob=await(await fetch(rollbackUrl+'/v1/jobs/'+jobId,{headers})).json();
  assert.equal(rollbackJob.job.status,'SUCCEEDED');assert.equal(rollbackJob.job.acceptedRecords,859);
  const restoredOriginal=await fetch(rollbackUrl+'/v1/source-files/'+sourceId+'/original',{headers});
  assert.equal(hash(Buffer.from(await restoredOriginal.arrayBuffer())),original.sha256);
  const exited=new Promise(resolve=>rollbackProcess.once('exit',resolve));rollbackProcess.kill('SIGTERM');assert.equal(await exited,0,rollbackError);rollbackProcess=null;
  systemctl('restart','ammosync-tervory-standby-api.service');
  await waitFor(async()=> (await fetch('http://127.0.0.1:8808/v1/health',{headers:candidateHeaders})).status===200);
  const receipt={status:'PASSED',completedAt:new Date().toISOString(),host:hostname(),engineRelease:release,
    controlledJob:{ledger:root+'/tervory-validation',jobId,sourceId,originalSha256:original.sha256,accepted:859,rejected:0,warnings:0},
    independentWorker:{apiStoppedBeforeProcessing:true,crashSignal:'SIGKILL',interruptedCursor:interrupted.cursor_record,recoveredAutomatically:true,supervisorRestarts:restarts,originalLeaseSeconds:90},
    duplicateReplay:{sameJob:true,jobs:1,observations:859},sourceDownloadHashVerified:true,integrity:'ok',foreignKeyErrors:0,
    health:{unauthenticated:401,browserOrigin:403,standbyWrite:503,standbyRestartPassed:true},
    rollback:{backup:root+'/tervory-validation-backup',restored:root+'/tervory-validation-rollback',databaseSha256:manifest.databaseSha256,apiHealthPassed:true,completedJobPreserved:true,originalHashVerified:true},
    productionWriterActivated:false,finalCloudDeltaVerified:false,httpsBridgeVerified:false};
  await writeFile(root+'/tervory-acceptance.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify(receipt));
} finally {
  if(rollbackProcess)rollbackProcess.kill('SIGTERM');
  try{systemctl('stop',unit('api'),unit('worker'));}catch{}
  try{db.close();}catch{}
}
