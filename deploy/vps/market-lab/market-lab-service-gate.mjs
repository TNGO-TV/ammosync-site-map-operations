import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {isAbsolute, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const fail = code => {throw Object.assign(new Error(code), {code});};
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hashPattern = /^[a-f0-9]{64}$/;

function canonical(path, directory = false, privateAccess = true) {
  if (!isAbsolute(path ?? '') || resolve(path) !== path || realpathSync(path) !== path) fail('MARKET_LAB_CANONICAL_PATH_REQUIRED');
  const stat = lstatSync(path);
  if (!(directory ? stat.isDirectory() : stat.isFile()) || (privateAccess && ((stat.mode & 0o077) || stat.uid !== process.getuid()))) fail('MARKET_LAB_PRIVATE_PATH_REQUIRED');
  return stat;
}

function privateJson(path) {
  if (canonical(path).size > 1024 * 1024) fail('MARKET_LAB_RECEIPT_TOO_LARGE');
  const bytes = readFileSync(path);
  return {bytes, value: JSON.parse(bytes)};
}

export function pinnedJson(binding) {
  if (!binding || !hashPattern.test(binding.sha256 ?? '')) fail('MARKET_LAB_RECEIPT_BINDING_REQUIRED');
  const result = privateJson(binding.path);
  if (sha256(result.bytes) !== binding.sha256) fail('MARKET_LAB_RECEIPT_HASH_MISMATCH');
  return result.value;
}

export async function verifyActivation(env = process.env) {
  if (process.platform !== 'linux') fail('MARKET_LAB_LINUX_REQUIRED');
  if (env.NODE_OPTIONS || env.NODE_PATH || Object.keys(env).some(key => /^(MARKET_LAB|CLOUD)_.*(?:FIXTURE|ADAPTER|MODULE|LOADER)/.test(key) && env[key])) fail('MARKET_LAB_RUNTIME_OVERRIDE_FORBIDDEN');
  const activationBinding = {path: env.MARKET_LAB_ACTIVATION_PATH, sha256: env.MARKET_LAB_ACTIVATION_SHA256};
  const activation = pinnedJson(activationBinding);
  if (activation.schema !== 'market-lab-production-activation-v1' || activation.approved !== true || activation.revoked === true) fail('MARKET_LAB_ACTIVATION_REQUIRED');
  const {dataDirectory, releaseDirectory} = activation;
  if (dataDirectory !== env.MARKET_LAB_DATA || releaseDirectory !== env.MARKET_LAB_REPO) fail('MARKET_LAB_ACTIVATION_PATH_MISMATCH');
  canonical(dataDirectory, true);
  canonical(releaseDirectory, true, false);
  if (!/^[a-f0-9]{40}$/.test(activation.releaseCommit ?? '') || !hashPattern.test(activation.configSha256 ?? '')) fail('MARKET_LAB_RELEASE_BINDING_REQUIRED');
  const git = args => execFileSync('git', ['-C', releaseDirectory, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  if (git(['rev-parse', 'HEAD']) !== activation.releaseCommit || git(['status', '--porcelain', '--untracked-files=no'])) fail('MARKET_LAB_RELEASE_CHANGED');
  const cliPath = join(releaseDirectory, 'scripts/market-lab-cloud.mjs');
  canonical(cliPath, false, false);
  const {openCloudReadOnlyDatabase} = await import(pathToFileURL(join(releaseDirectory, 'src/local/cloud-status.js')));
  const {sql, config} = openCloudReadOnlyDatabase(dataDirectory);
  try {
    const marker = privateJson(join(dataDirectory, 'runtime.json')).value;
    if (config.mode !== 'service' || config.authenticationMode !== 'IMPERSONATED_ADC') fail('MARKET_LAB_SERVICE_CONFIG_REQUIRED');
    if (sha256(JSON.stringify(config)) !== activation.configSha256 || marker.configSha256 !== activation.configSha256 || sql.prepare('SELECT config_sha256 FROM cloud_runtime WHERE id=1').get()?.config_sha256 !== activation.configSha256) fail('MARKET_LAB_CONFIG_BINDING_MISMATCH');
  } finally {sql.close();}
  const statuses = {
    integrationReceipt: 'MARKET_LAB_COMPLETED_BATCH_ADOPTION_VERIFIED',
    credentialRenewalReceipt: 'REAL_TOKEN_EXPIRY_AND_RENEWAL_VERIFIED',
    rollbackReceipt: 'FINAL_MARKET_LAB_ROLLBACK_VERIFIED',
  };
  for (const [name, status] of Object.entries(statuses)) {
    const receipt = pinnedJson(activation[name]);
    if (receipt.status !== status) fail('MARKET_LAB_VERIFIED_RECEIPT_REQUIRED');
    if ((name === 'integrationReceipt' && receipt.target !== dataDirectory) || (name === 'rollbackReceipt' && receipt.dataDirectory !== dataDirectory)) fail('MARKET_LAB_RECEIPT_DATA_MISMATCH');
  }
  return {activation, activationBinding, config, cliPath};
}

export function readLinuxProcess(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) fail('MARKET_LAB_PROCESS_INVALID');
  const text = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const fields = text.slice(text.lastIndexOf(')') + 2).trim().split(/\s+/);
  if (['Z', 'X'].includes(fields[0])) fail('MARKET_LAB_PROCESS_DEAD');
  return {pid, startTicks: fields[19], bootId: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()};
}

export function publishCollectorProcess(context) {
  const {activation, activationBinding} = context;
  const path = join(activation.dataDirectory, 'collector-process.json');
  const temporary = `${path}.${randomUUID()}.tmp`;
  const record = {schema: 'market-lab-collector-process-v1', ...readLinuxProcess(process.pid), startedAt: new Date().toISOString(), activationSha256: activationBinding.sha256, dataDirectory: activation.dataDirectory, releaseCommit: activation.releaseCommit};
  writeFileSync(temporary, `${JSON.stringify(record)}\n`, {mode: 0o600, flag: 'wx'});
  renameSync(temporary, path);
  return () => {
    try {
      const current = privateJson(path).value;
      if (current.pid === record.pid && current.startTicks === record.startTicks && current.bootId === record.bootId) unlinkSync(path);
    } catch (error) {if (error.code !== 'ENOENT') throw error;}
  };
}

export function collectorProcessStatus(context, workerHeartbeatAt, now = Date.now()) {
  try {
    const {activation, activationBinding} = context;
    pinnedJson(activationBinding);
    const record = privateJson(join(activation.dataDirectory, 'collector-process.json')).value;
    if (record.schema !== 'market-lab-collector-process-v1' || record.activationSha256 !== activationBinding.sha256 || record.dataDirectory !== activation.dataDirectory || record.releaseCommit !== activation.releaseCommit) return {active: false, reason: 'PROCESS_BINDING_MISMATCH'};
    const live = readLinuxProcess(record.pid);
    if (live.startTicks !== record.startTicks || live.bootId !== record.bootId) return {active: false, reason: 'PROCESS_IDENTITY_MISMATCH'};
    const heartbeat = Date.parse(workerHeartbeatAt), started = Date.parse(record.startedAt);
    if (!Number.isFinite(heartbeat) || !Number.isFinite(started) || heartbeat < started || heartbeat > now + 1000 || now - heartbeat > 180000) return {active: false, reason: 'WORKER_HEARTBEAT_NOT_RECENT'};
    return {active: true, reason: null};
  } catch {return {active: false, reason: 'COLLECTOR_UNVERIFIED'};}
}

export function observerSnapshot(status, collector, {instanceId, startedAt, now = Date.now()} = {}) {
  const service = status.mode === 'service';
  const fullEngineReady = service && collector.active && status.health.state === 'healthy';
  return {
    schema: 'market-lab-runtime-observer-health-v2', service: 'market-lab-private-runtime-observer', instanceId, startedAt,
    checkedAt: new Date(now).toISOString(), mode: status.mode, processHealthy: true, databaseReadable: true,
    collectorActive: service && collector.active, collectorVerificationIssue: service ? collector.reason : null,
    writerCutover: service && collector.active, googleIdentityConfigured: service, fullEngineReady,
    processingHealthy: service && collector.active && !status.scheduler.errorCode && !(status.counts.failed > 0),
    engineHealth: status.health.state, engineIssues: status.health.issues.map(issue => issue.code),
    jobCounts: status.counts, lastSuccessfulIngestionCycle: status.latestSuccessfulCycle?.completed_at ?? null,
  };
}
