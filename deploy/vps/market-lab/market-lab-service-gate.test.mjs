import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {collectorProcessStatus, observerSnapshot, publishCollectorProcess, sha256, verifyActivation} from './market-lab-service-gate.mjs';

const packageDirectory = dirname(fileURLToPath(import.meta.url));
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'market-lab-gate-test-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const repo = join(root, 'release'), data = join(root, 'data');
  mkdirSync(join(repo, 'src/local'), {recursive: true});
  mkdirSync(join(repo, 'scripts')); mkdirSync(data, {mode: 0o700});
  const json = (path, value) => writeFileSync(path, JSON.stringify(value), {mode: 0o600});
  json(join(repo, 'package.json'), {type: 'module'});
  // This isolated release doubles only the status reader and CLI, never a real service.
  writeFileSync(join(repo, 'src/local/cloud-status.js'), `
    import {DatabaseSync} from 'node:sqlite';
    import {readFileSync} from 'node:fs';
    export function openCloudReadOnlyDatabase(data) {
      return {sql:new DatabaseSync(data+'/market.sqlite',{readOnly:true}),config:JSON.parse(readFileSync(data+'/config.json'))};
    }
  `);
  writeFileSync(join(repo, 'scripts/market-lab-cloud.mjs'), 'console.log(JSON.stringify({argv:process.argv,pid:process.pid}));');
  execFileSync('git', ['init', '-q', repo]);
  execFileSync('git', ['-C', repo, 'add', '.']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=Gate Test', '-c', 'user.email=gate@example.invalid', 'commit', '-qm', 'Isolated gate test release']);
  const config = {schema: 'market-lab-cloud-runtime-v1', mode: 'service', authenticationMode: 'IMPERSONATED_ADC'};
  const configSha256 = sha256(JSON.stringify(config));
  json(join(data, 'config.json'), config); json(join(data, 'runtime.json'), {configSha256});
  const sql = new DatabaseSync(join(data, 'market.sqlite'));
  sql.exec('CREATE TABLE cloud_runtime(id INTEGER PRIMARY KEY,config_sha256 TEXT)');
  sql.prepare('INSERT INTO cloud_runtime VALUES(1,?)').run(configSha256); sql.close();
  chmodSync(join(data, 'market.sqlite'), 0o600);
  const receipt = (name, status) => {
    const path = join(root, name); json(path, {status, target: data, dataDirectory: data});
    return {path, sha256: sha256(readFileSync(path))};
  };
  const activation = {
    schema: 'market-lab-production-activation-v1', approved: true, dataDirectory: data, releaseDirectory: repo,
    releaseCommit: execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(), configSha256,
    integrationReceipt: receipt('integration.json', 'MARKET_LAB_COMPLETED_BATCH_ADOPTION_VERIFIED'),
    credentialRenewalReceipt: receipt('renewal.json', 'REAL_TOKEN_EXPIRY_AND_RENEWAL_VERIFIED'),
    rollbackReceipt: receipt('rollback.json', 'FINAL_MARKET_LAB_ROLLBACK_VERIFIED'),
  };
  const path = join(root, 'activation.json');
  const env = {PATH: process.env.PATH, MARKET_LAB_REPO: repo, MARKET_LAB_DATA: data, MARKET_LAB_ACTIVATION_PATH: path};
  const pin = () => {json(path, activation); env.MARKET_LAB_ACTIVATION_SHA256 = sha256(readFileSync(path));};
  pin();
  return {root, repo, data, config, activation, env, pin, json};
}

test('only the pinned, private approved release and service database pass', async t => {
  const f = fixture(t), result = await verifyActivation(f.env);
  assert.equal(result.cliPath, join(f.repo, 'scripts/market-lab-cloud.mjs'));
  assert.equal(result.activation.dataDirectory, f.data);
});

test('activation missing, changed, revoked, or public fails before engine start', async t => {
  const f = fixture(t), path = f.env.MARKET_LAB_ACTIVATION_PATH;
  await assert.rejects(verifyActivation({...f.env, MARKET_LAB_ACTIVATION_PATH: join(f.root, 'missing.json')}));
  writeFileSync(path, `${readFileSync(path)}\n`);
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_RECEIPT_HASH_MISMATCH'});
  f.activation.revoked = true; f.pin();
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_ACTIVATION_REQUIRED'});
  delete f.activation.revoked; f.pin(); chmodSync(path, 0o644);
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_PRIVATE_PATH_REQUIRED'});
});

test('receipt hash or completion status mismatch refuses activation', async t => {
  const f = fixture(t), binding = f.activation.credentialRenewalReceipt;
  f.json(binding.path, {status: 'PENDING'});
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_RECEIPT_HASH_MISMATCH'});
  binding.sha256 = sha256(readFileSync(binding.path)); f.pin();
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_VERIFIED_RECEIPT_REQUIRED'});
});

test('wrong directory, symlink, commit, or tracked changes refuse activation', async t => {
  const f = fixture(t);
  await assert.rejects(verifyActivation({...f.env, MARKET_LAB_DATA: f.root}), {code: 'MARKET_LAB_ACTIVATION_PATH_MISMATCH'});
  const alias = join(f.root, 'data-alias'); symlinkSync(f.data, alias);
  await assert.rejects(verifyActivation({...f.env, MARKET_LAB_ACTIVATION_PATH: alias + '/../activation.json'}), {code: 'MARKET_LAB_CANONICAL_PATH_REQUIRED'});
  const commit = f.activation.releaseCommit; f.activation.releaseCommit = '0'.repeat(40); f.pin();
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_RELEASE_CHANGED'});
  f.activation.releaseCommit = commit; f.pin();
  writeFileSync(join(f.repo, 'scripts/market-lab-cloud.mjs'), 'throw new Error("changed")');
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_RELEASE_CHANGED'});
});

test('valid receipt for a different candidate cannot approve this data directory', async t => {
  const f = fixture(t);
  for (const [name, field] of [['integrationReceipt', 'target'], ['rollbackReceipt', 'dataDirectory']]) {
    const binding = f.activation[name], receipt = JSON.parse(readFileSync(binding.path));
    f.json(binding.path, {...receipt, [field]: f.root}); binding.sha256 = sha256(readFileSync(binding.path)); f.pin();
    await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_RECEIPT_DATA_MISMATCH'});
    f.json(binding.path, receipt); binding.sha256 = sha256(readFileSync(binding.path)); f.pin();
  }
});

test('service mode, validated config, marker, and database must share the pinned digest', async t => {
  const f = fixture(t);
  f.json(join(f.data, 'config.json'), {...f.config, mode: 'staging'});
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_SERVICE_CONFIG_REQUIRED'});
  f.json(join(f.data, 'config.json'), {...f.config, scanIntervalSeconds: 600});
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_CONFIG_BINDING_MISMATCH'});
  f.json(join(f.data, 'config.json'), f.config); f.json(join(f.data, 'runtime.json'), {configSha256: 'wrong'});
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_CONFIG_BINDING_MISMATCH'});
  f.json(join(f.data, 'runtime.json'), {configSha256: f.activation.configSha256});
  const db = new DatabaseSync(join(f.data, 'market.sqlite')); db.exec("UPDATE cloud_runtime SET config_sha256='wrong'"); db.close();
  await assert.rejects(verifyActivation(f.env), {code: 'MARKET_LAB_CONFIG_BINDING_MISMATCH'});
});

test('custom adapters, fixture settings, and Node loaders are refused', async t => {
  const f = fixture(t);
  for (const key of ['MARKET_LAB_ADAPTER_MODULE', 'CLOUD_FIXTURE_PATH', 'NODE_OPTIONS', 'NODE_PATH']) {
    await assert.rejects(verifyActivation({...f.env, [key]: 'override'}), {code: 'MARKET_LAB_RUNTIME_OVERRIDE_FORBIDDEN'});
  }
});

test('collector requires matching live Linux process and a heartbeat from this start', async t => {
  const f = fixture(t), context = await verifyActivation(f.env), cleanup = publishCollectorProcess(context);
  const path = join(f.data, 'collector-process.json'), record = JSON.parse(readFileSync(path));
  const now = Date.parse(record.startedAt);
  assert.equal(collectorProcessStatus(context, record.startedAt, now).active, true);
  assert.equal(collectorProcessStatus(context, new Date(now - 1).toISOString(), now).active, false);
  assert.equal(collectorProcessStatus(context, record.startedAt, now + 180001).active, false);
  for (const change of [{pid: 2147483647}, {startTicks: 'wrong'}, {bootId: 'wrong'}, {activationSha256: '0'.repeat(64)}]) {
    f.json(path, {...record, ...change});
    assert.equal(collectorProcessStatus(context, record.startedAt, now).active, false);
  }
  f.json(path, record); writeFileSync(f.env.MARKET_LAB_ACTIVATION_PATH, '{}');
  assert.equal(collectorProcessStatus(context, record.startedAt, now).active, false);
  cleanup(); assert.equal(collectorProcessStatus(context, record.startedAt, now).active, false);
});

test('live collection does not erase engine content and backup attention', () => {
  const status = {mode: 'service', scheduler: {errorCode: null}, counts: {failed: 0, unsupported: 10, retained: 1}, health: {state: 'attention', issues: [{code: 'UNSUPPORTED_FILES'}, {code: 'RETAINED_WITHOUT_EXTRACTION'}, {code: 'OFF_HOST_BACKUP_UNVERIFIED'}]}};
  let result = observerSnapshot(status, {active: true, reason: null});
  assert.equal(result.collectorActive, true); assert.equal(result.processingHealthy, true);
  assert.equal(result.fullEngineReady, false); assert.equal(result.engineIssues.length, 3);
  result = observerSnapshot({...status, health: {state: 'healthy', issues: []}}, {active: false, reason: 'COLLECTOR_UNVERIFIED'});
  assert.equal(result.fullEngineReady, false); assert.equal(result.processingHealthy, false);
  assert.equal(observerSnapshot({...status, health: {state: 'healthy', issues: []}}, {active: true, reason: null}).fullEngineReady, true);
  assert.equal(observerSnapshot({...status, mode: 'staging'}, {active: true, reason: null}).collectorActive, false);
});

test('wrapper imports the exact CLI in its own PID with only the bound data directory', async t => {
  const f = fixture(t);
  const child = spawn(process.execPath, [join(packageDirectory, 'market-lab-production-collector.mjs'), '--fixture', '/wrong'], {env: f.env, stdio: ['ignore', 'pipe', 'pipe']});
  let stdout = '', stderr = '';
  child.stdout.on('data', bytes => {stdout += bytes;}); child.stderr.on('data', bytes => {stderr += bytes;});
  const code = await new Promise((resolve, reject) => {child.on('error', reject); child.on('close', resolve);});
  assert.equal(code, 0, stderr);
  const result = JSON.parse(stdout);
  assert.deepEqual(result.argv, [process.execPath, join(f.repo, 'scripts/market-lab-cloud.mjs'), 'serve', '--data-dir', f.data]);
  assert.equal(result.pid, child.pid);
  assert.throws(() => readFileSync(join(f.data, 'collector-process.json')), {code: 'ENOENT'});
});
