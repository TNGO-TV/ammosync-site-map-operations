import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [command, release, root, capture] = process.argv.slice(2);
const { initializeStorage } = await import(pathToFileURL(join(release, 'adapters/linux/migrations.mjs')));
const { LinuxObjectStore } = await import(pathToFileURL(join(release, 'adapters/linux/object-store.mjs')));
const { DatabaseSync } = await import('node:sqlite');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
if (command === 'initialize') {
  await initializeStorage(root);
  process.stdout.write(JSON.stringify({ status: 'INITIALIZED' }) + '\n');
} else if (command === 'objects') {
  const manifest = JSON.parse(await readFile(join(capture, 'objects.json'), 'utf8'));
  const references = new Map();
  for (const item of manifest.references) {
    const old = references.get(item.key);
    if (old && (old.sha256 !== item.sha256 || old.size !== item.size)) throw new Error('CONFLICTING_CAPTURE_OBJECT_REFERENCES');
    references.set(item.key, item);
  }
  const db = new DatabaseSync(join(root, 'engine.sqlite'), { readOnly: true });
  let rows;
  try {
    rows = db.prepare('SELECT object_key AS key, sha256, byte_size AS size FROM tervory_source_files ORDER BY id').all();
    rows.push(...db.prepare('SELECT object_key AS key, sha256, byte_size AS size FROM tervory_research_evidence ORDER BY id').all());
  } finally { db.close(); }
  const store = await LinuxObjectStore.open(join(root, 'objects'));
  const copied = [];
  for (const row of rows) {
    const reference = references.get(row.key);
    if (!reference || reference.sha256 !== row.sha256 || reference.size !== row.size) throw new Error('MISSING_OR_MISMATCHED_CAPTURE_OBJECT_REFERENCE');
    const name = hash(row.key);
    const bytes = await readFile(join(capture, 'objects', name + '.bin'));
    const metadataBytes = await readFile(join(capture, 'objects', name + '.json'));
    const metadata = JSON.parse(metadataBytes.toString('utf8'));
    if (hash(bytes) !== row.sha256 || bytes.length !== row.size || metadata.key !== row.key || metadata.size !== row.size) throw new Error('CAPTURE_OBJECT_INTEGRITY_MISMATCH');
    const options = { httpMetadata: metadata.httpMetadata, customMetadata: metadata.customMetadata };
    await store.put(row.key, bytes, options);
    const stored = await store.get(row.key);
    if (!stored || stored.etag !== row.sha256 || stored.size !== row.size || hash(new Uint8Array(await stored.arrayBuffer())) !== row.sha256
      || JSON.stringify(stored.httpMetadata) !== JSON.stringify(metadata.httpMetadata)
      || JSON.stringify(stored.customMetadata) !== JSON.stringify(metadata.customMetadata)) throw new Error('IMPORTED_OBJECT_VERIFICATION_FAILED');
    copied.push({ ...row, captureMetadataSha256: hash(metadataBytes), sourceMetadata: metadata });
  }
  process.stdout.write(JSON.stringify({ status: 'OBJECTS_VERIFIED', copied }) + '\n');
} else if (command === 'verify-runtime') {
  const { openTervoryWorkerRuntime } = await import(pathToFileURL(join(release, 'adapters/linux/runtime.mjs')));
  const runtime = await openTervoryWorkerRuntime({ TERVORY_DATA_DIR: root, TERVORY_WORKER_ACTOR_ID: 'migration-import-verifier' });
  await runtime.close();
  process.stdout.write(JSON.stringify({ status: 'RUNTIME_STARTUP_VERIFIED', processingStarted: false }) + '\n');
} else {
  throw new Error('Unknown adapter operation');
}
