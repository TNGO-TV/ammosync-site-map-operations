import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const names = ['base', 'tiger', 'market-lab', 'radix', 'tisan'];
export function worker(config, name) {
  if (!names.includes(name) || !Object.hasOwn(config.workers, name)) throw new Error('Name one worker: '+names.join(', '));
  return config.workers[name];
}
export function loadConfig(file) {
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (c.version !== 1) throw new Error('Unsupported CLI configuration version');
  if (!c.skalaRoot && c.skillsRoot) c.skalaRoot = c.skillsRoot;
  if (!c.skillsRoot && c.skalaRoot) c.skillsRoot = c.skalaRoot;
  for (const key of ['skalaRoot','secretsRoot','runtimeRoot']) {
    if (typeof c[key] !== 'string' || !path.isAbsolute(c[key])) throw new Error('Configuration requires absolute '+key);
  }
  const workspaces = new Set();
  for (const name of names) {
    const w = worker(c, name);
    if (w.container !== 'hermes-'+name || w.home !== '/opt/data' || !path.isAbsolute(w.workspace) || !/^[\w.-]+\/[\w.-]+$/.test(w.repo)) throw new Error('Invalid registry entry: '+name);
    const real = fs.existsSync(w.workspace) ? fs.realpathSync(w.workspace) : path.resolve(w.workspace);
    if ([...workspaces].some(other=>real===other||real.startsWith(other+path.sep)||other.startsWith(real+path.sep))) throw new Error('Workers cannot share a workspace');
    workspaces.add(real);
  }
  const appFile=path.join(c.runtimeRoot,'github-app.json');
  if (!c.githubApp && fs.existsSync(appFile)) {
    if (fs.lstatSync(appFile).isSymbolicLink()) throw new Error('Unsafe GitHub App configuration');
    c.githubApp=JSON.parse(fs.readFileSync(appFile,'utf8'));
  }
  c.tank ??= {seats:[],routes:{}};
  const seats = new Set();
  for (const s of c.tank.seats) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(s.id) || seats.has(s.id) || !s.provider || !s.model || !Array.isArray(s.workers) || s.workers.some(n=>!names.includes(n))) throw new Error('Invalid tank seat');
    seats.add(s.id);
  }
  for (const route of Object.values(c.tank.routes)) if (!Array.isArray(route) || route.some(id=>!seats.has(id))) throw new Error('Invalid tank route');
  return c;
}
export function cleanEnv(extra = {}) {
  const keys = ['PATH','HOME','USER','LANG','LC_ALL','TMPDIR','SSH_AUTH_SOCK'];
  return {...Object.fromEntries(keys.filter(k=>process.env[k]).map(k=>[k,process.env[k]])),...extra};
}
export function run(cmd, args, opts = {}) {
  return new Promise((resolve,reject)=>{
    const p=spawn(cmd,args,{cwd:opts.cwd,env:cleanEnv(opts.env),stdio:['pipe','pipe','pipe'],shell:false,detached:process.platform!=='win32'});
    let out='', size=0, overflow=false, expired=false;
    const stop=()=>{try{if(process.platform!=='win32'&&p.pid)process.kill(-p.pid,'SIGKILL');else p.kill('SIGKILL');}catch{}};
    const timer=setTimeout(()=>{expired=true;stop();},opts.timeoutMs ?? 30000);
    p.stdout.on('data', b=>{size+=b.length;if(size>4*1024*1024){overflow=true;stop();}else out+=b;});
    p.stderr.on('data',()=>{}); // External diagnostics may contain credentials; never reflect them.
    p.on('error',()=>{clearTimeout(timer);reject(new Error('Cannot execute '+path.basename(cmd)));});
    p.on('close',code=>{clearTimeout(timer);if(code===0&&!overflow&&!expired)resolve(out);else reject(new Error(path.basename(cmd)+(expired?' timed out':overflow?' exceeded output limit':' failed (exit '+code+')')));});
    p.stdin.on('error',()=>{});
    p.stdin.end(opts.input);
  });
}
export const shellQuote = s => "'"+String(s).replaceAll("'", "'\\''")+"'";
export function remoteArgs(host, argv) {
  if (!/^(?:[a-zA-Z0-9_.-]+@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(host)) throw new Error('Invalid SSH host');
  return ['-o','BatchMode=yes','-o','ConnectTimeout=10','-o','ServerAliveInterval=30',host,
    '/srv/tervory/workspaces/radix/bin/tervory-cli '+argv.map(shellQuote).join(' ')];
}
export async function inspectWorkers(config, executor=run) {
  const rows=[];
  for (const name of names) {
    const w=worker(config,name);
    try {
      const raw=await executor('docker',['inspect','--format','{{json .State.Status}}\n{{json .Mounts}}\n{{json .HostConfig.Privileged}}\n{{json .HostConfig.NetworkMode}}',w.container]);
      const [status,mounts,privileged,network]=raw.trim().split('\n').map(s=>JSON.parse(s));
      rows.push({worker:name,status,mounts,privileged,network});
    } catch { rows.push({worker:name,status:'unavailable'}); }
  }
  return rows;
}
export function isolationProblems(rows) {
  const problems=[];
  for (const row of rows) {
    if (row.status !== 'running') problems.push(row.worker+': container unavailable or not running');
    if (row.privileged || row.network==='host') problems.push(row.worker+': privileged or host network');
    if (!row.mounts?.some(m=>m.Destination==='/opt/data')) problems.push(row.worker+': no private data mount');
    for(const m of row.mounts??[]) {
      if(m.Destination.includes('docker.sock') || m.Source==='/' || m.Source==='/srv' || m.Source==='/srv/tervory' || m.Source.startsWith('/srv/tervory/secrets')) problems.push(row.worker+': host control or secret mount');
      for(const other of rows) if(other.worker!==row.worker) for(const n of other.mounts??[]) {
        if(m.Source===n.Source || m.Source.startsWith(n.Source+'/') || n.Source.startsWith(m.Source+'/')) problems.push(row.worker+': mount overlaps '+other.worker);
      }
    }
  }
  return [...new Set(problems)];
}
export function pickSeat(config,name,{seat='auto',complexity='standard',kind='general'}={}) {
  worker(config,name);
  if(!['simple','standard','complex'].includes(complexity) || !['general','code','research'].includes(kind)) throw new Error('Invalid job complexity or kind');
  const candidates=seat==='auto' ? config.tank.routes[kind+':'+complexity]??[] : [seat];
  for(const id of candidates) {
    const s=config.tank.seats.find(s=>s.id===id);
    if(s?.enabled && s.workers.includes(name)) return {id:s.id,provider:s.provider,model:s.model,kind,complexity,reason:seat==='auto'?'configured '+kind+':'+complexity+' route':'owner selection'};
  }
  throw new Error('No enabled tank seat for this worker and scope; configure a verified provider/model route');
}
