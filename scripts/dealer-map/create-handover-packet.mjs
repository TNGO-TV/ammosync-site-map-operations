import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handoverPacket } from './handover-packet.mjs';

async function bounded(path, max) {
 if ((await stat(path)).size > max) throw new Error('INPUT_TOO_LARGE');
 const bytes = await readFile(path);
 if (bytes.length > max) throw new Error('INPUT_TOO_LARGE');
 return bytes;
}
try {
 const [packagePath, reportPath, output, ...extra] = process.argv.slice(2);
 if (!packagePath || !reportPath || !output || extra.length) throw new Error('Usage: node scripts/dealer-map/create-handover-packet.mjs PACKAGE TRUSTED_RECEIVER_REPORT NEW_PRIVATE_DIRECTORY');
 const packet = handoverPacket(await bounded(packagePath, 256 * 1024), await bounded(reportPath, 2 * 1024 * 1024));
 // An existing directory, including a symlink, fails before any output is written.
 await mkdir(output, { mode: 0o700 });
 await writeFile(join(output, 'REVIEW.md'), packet.markdown, { flag: 'wx', mode: 0o600 });
 await writeFile(join(output, 'decisions.pending.json'), JSON.stringify(packet.manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
 console.log(JSON.stringify({ mode: packet.manifest.mode, pending: packet.manifest.decisions.length }));
} catch (error) { console.error(error.message); process.exitCode = 1; }
