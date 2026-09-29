import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const WORKERS = new Set(['base', 'tiger', 'market-lab', 'radix', 'tisan']);
const ID = /^[a-z0-9][a-z0-9_-]{0,60}$/;
function validateId(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('Invalid skill id');
  return id;
}
function safePath(file, directory = false) {
  const absolute = path.resolve(file);
  let current = path.parse(absolute).root;
  for (const segment of absolute.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Skill symlink refused');
  }
  const stat = fs.lstatSync(absolute);
  if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error('Invalid skill file type');
  return absolute;
}
function root(config) {
  const dir = config.skalaRoot || config.skillsRoot;
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw new Error('Absolute skalaRoot required');
  return safePath(dir, true);
}
export function showSkill(config, id) {
  validateId(id);
  const file = safePath(path.join(root(config), id, 'SKILL.md'));
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const bytes = fs.readFileSync(fd);
    if (!bytes.length) throw new Error('Empty skill refused');
    return { id, path: file, body: bytes.toString('utf8'), sha256: createHash('sha256').update(bytes).digest('hex') };
  } finally { fs.closeSync(fd); }
}
export function listSkills(config) {
  return fs.readdirSync(root(config)).sort().map(id => showSkill(config, id));
}

// Fixed program, never interpolated into shell text. Existing private content stays inside the worker.
const INSTALL = String.raw`
import os, sys, json, hashlib, secrets
p = json.load(sys.stdin)
b = p['body'].encode('utf-8')
if hashlib.sha256(b).hexdigest() != p['sha256']: raise RuntimeError('Skill hash mismatch')
flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW

def directory(parts, create=False):
    fd = os.open('/', flags)
    try:
        for part in parts:
            if not part or part in ('.', '..'): raise RuntimeError('Unsafe directory')
            if create:
                try: os.mkdir(part, 0o700, dir_fd=fd)
                except FileExistsError: pass
            nxt = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = nxt
        return fd
    except:
        os.close(fd)
        raise

def matches(fd):
    try: src = os.open('SKILL.md', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    except FileNotFoundError: return False
    try:
        import stat
        if not stat.S_ISREG(os.fstat(src).st_mode): raise RuntimeError('Skill must be a regular file')
        with os.fdopen(src, 'rb', closefd=False) as f: digest = hashlib.sha256(f.read()).hexdigest()
        if digest != p['sha256']: raise RuntimeError('Existing skill differs; private learning preserved')
        return True
    finally: os.close(src)

def install(fd):
    if matches(fd): return
    name = '.install-' + secrets.token_hex(16)
    tmp = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400, dir_fd=fd)
    try:
        with os.fdopen(tmp, 'wb') as f:
            f.write(b)
            f.flush()
            os.fsync(f.fileno())
        try: os.link(name, 'SKILL.md', src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
        except FileExistsError: matches(fd)
    finally: os.unlink(name, dir_fd=fd)

base = p['home'].split('/')[1:]
# The configured worker home must already exist.
home = directory(base)
os.close(home)
usable = directory(base + ['skills', p['id']], True)
try:
    matches(usable)
    revision = directory(base + ['skala', p['id'], p['sha256']], True)
    try: install(revision)
    finally: os.close(revision)
    install(usable)
finally: os.close(usable)
print(json.dumps({'id': p['id'], 'sha256': p['sha256'], 'status': 'installed'}))
`;

export async function teachSkill(config, workerName, id, run) {
  if (!WORKERS.has(workerName) || !Object.hasOwn(config.workers || {}, workerName)) throw new Error('Unknown worker');
  const worker = config.workers[workerName];
  if (worker.container !== `hermes-${workerName}`) throw new Error('Worker container mismatch');
  if (typeof worker.home !== 'string' || !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(worker.home)) throw new Error('Invalid worker home');
  const skill = showSkill(config, id);
  const output = await run('docker', ['exec', '-i', '-u', 'hermes', worker.container, 'python3', '-c', INSTALL], {
    input: JSON.stringify({ id, body: skill.body, sha256: skill.sha256, home: worker.home }),
  });
  let receipt;
  try { receipt = JSON.parse(output); } catch { throw new Error('Invalid skill installation receipt'); }
  if (receipt.id !== id || receipt.sha256 !== skill.sha256 || receipt.status !== 'installed') throw new Error('Skill receipt mismatch');
  return { ...receipt, worker: workerName, container: worker.container,
    path: `${worker.home}/skills/${id}/SKILL.md`,
    revisionPath: `${worker.home}/skala/${id}/${skill.sha256}/SKILL.md` };
}
