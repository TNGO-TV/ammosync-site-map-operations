import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const root='/srv/ammosync/runtime/migration-20260908',data=root+'/market-lab';
const repo='/srv/ammosync/workspaces/market-lab-vps-runtime';
const node=root+'/toolchain/node-v24.19.0-linux-x64/bin/node';
const gcloud=root+'/toolchain/google-cloud-sdk/bin/gcloud';
const units='/home/ammosync/.config/systemd/user';
const ctl=(...args)=>execFileSync('systemctl',['--user',...args],{encoding:'utf8'}).trim();
assert.ok(existsSync(node)&&existsSync(gcloud));
assert.equal(existsSync(root+'/market-lab-gcloud/application_default_credentials.json'),false,'Identity changes require a fresh review');
const {digest}=await import(pathToFileURL(repo+'/src/local/cloud-job-ledger.js'));
const {validateCloudConfig}=await import(pathToFileURL(repo+'/src/local/cloud-runtime.js'));
const config=JSON.parse(readFileSync(data+'/config.json'));
const marker=JSON.parse(readFileSync(data+'/runtime.json'));
assert.equal(marker.configSha256,digest(config));assert.equal(config.mode,'staging');
const before=structuredClone({config,marker});
ctl('stop','ammosync-market-lab-observer.service');
config.gcloudPath=gcloud;config.cloudSdkConfigDirectory=root+'/market-lab-gcloud';validateCloudConfig(config);
marker.configSha256=digest(config);
const db=new DatabaseSync(data+'/market.sqlite');
try {
  assert.equal(db.prepare('SELECT config_sha256 FROM cloud_runtime WHERE id=1').get().config_sha256,before.marker.configSha256);
  assert.equal(db.prepare('SELECT worker_token FROM cloud_runtime WHERE id=1').get().worker_token,null);
  db.prepare('UPDATE cloud_runtime SET config_sha256=? WHERE id=1').run(marker.configSha256);
} finally {db.close();}
for(const [name,value]of [['config.json',config],['runtime.json',marker]]){
  writeFileSync(data+'/'+name+'.pending',JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(data+'/'+name+'.pending',data+'/'+name);
}
writeFileSync(data+'/toolchain-rebind.receipt.json',JSON.stringify({completedAt:new Date().toISOString(),before,after:{config,marker},preservedIdentity:true,collectorEnabled:false,onlyDatabaseMutation:'cloud_runtime.config_sha256'},null,2)+'\n',{flag:'wx',mode:0o600});
const observerPath=units+'/ammosync-market-lab-observer.service';
const observer=readFileSync(observerPath,'utf8');
assert.ok(observer.includes('ExecStart=/usr/local/bin/node '));
writeFileSync(observerPath,observer.replace('ExecStart=/usr/local/bin/node ','ExecStart='+node+' '));
writeFileSync(units+'/ammosync-market-lab-collector.service',`[Unit]
Description=AmmoSync Market Lab collector (not commissioned)
ConditionPathExists=${data}/collector.activation-approved
[Service]
Type=simple
WorkingDirectory=${repo}
ExecStart=${node} ${repo}/scripts/market-lab-cloud.mjs serve --data-dir ${data}
Restart=on-failure
RestartSec=15
TimeoutStopSec=120
NoNewPrivileges=yes
UMask=0077
`,{flag:'wx'});
writeFileSync(units+'/ammosync-tiger-worker.service',`[Unit]
Description=AmmoSync Tiger one-shot worker (real provider missing)
ConditionPathExists=${root}/tiger/provider.activation-approved
ConditionPathExists=${root}/tiger/approved-provider.mjs
[Service]
Type=oneshot
WorkingDirectory=/srv/ammosync/workspaces/tervory-tiger-vps-runtime
Environment=TIGER_REPO=/srv/ammosync/workspaces/tervory-tiger-vps-runtime
Environment=TIGER_DB=${root}/tiger/tiger.sqlite
Environment=TIGER_EVIDENCE_ROOT=${root}/tiger/evidence
Environment=TIGER_PROVIDER_MODULE=${root}/tiger/approved-provider.mjs
ExecStart=/bin/sh ${root}/package/market-lab/tiger-worker-once.sh
TimeoutStartSec=120
NoNewPrivileges=yes
UMask=0077
`,{flag:'wx'});
ctl('daemon-reload');ctl('start','ammosync-market-lab-observer.service');
ctl('start','ammosync-market-lab-collector.service','ammosync-tiger-worker.service');
for(const unit of ['ammosync-market-lab-collector.service','ammosync-tiger-worker.service'])assert.equal(ctl('show',unit,'-p','ConditionResult','--value'),'no');
const health=async()=>{for(let i=0;i<100;i++){try{const r=await fetch('http://127.0.0.1:8792/health');if(r.status===200)return await r.json();}catch{}await new Promise(r=>setTimeout(r,20));}throw new Error('Observer failed');};
const first=await health();assert.equal(first.collectorActive,false);
assert.equal((await fetch('http://127.0.0.1:8792/ready')).status,503);
assert.equal((await fetch('http://127.0.0.1:8792/health',{method:'POST'})).status,405);
ctl('restart','ammosync-market-lab-observer.service');const second=await health();assert.notEqual(first.instanceId,second.instanceId);
const receipt={status:'PASSED',completedAt:new Date().toISOString(),nodeVersion:execFileSync(node,['--version'],{encoding:'utf8'}).trim(),observerHealth:first,observerRestartVerified:true,readinessHttp:503,mutationRejected:405,collectorGate:'inactive; condition false',tigerGate:'inactive; condition false',googleIdentityConfigured:false};
writeFileSync(root+'/secondary-services.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(receipt));
