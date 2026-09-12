import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handoverPacket } from '../scripts/dealer-map/handover-packet.mjs';

function fixture() {
 const records = ['ready', 'held'].map(licenseId => ({ licenseId, licenseNumber: licenseId, identity: { licenseName: '<script>alert(1)</script>|[x](bad)', premiseCity: 'Test', premiseState: 'AZ' }, fields: [{ field: 'website', value: `https://${licenseId}.example/`, source: { url: 'https://source.example/' }, review: { expiresAt: '2026-09-16T09:45:38.645Z' } }] }));
 const bytes = Buffer.from(JSON.stringify({ batchId: 'fixture', records }));
 const report = { mode: 'PRIVATE_PREFLIGHT_NO_WRITES', batchId: 'fixture', packageSha256: createHash('sha256').update(bytes).digest('hex'), assessedAt: '2026-09-09T09:50:43.405Z', contextCapturedAt: '2026-09-09T09:50:43.306Z', replay: false, summary: { total: 2, ready: 1, held: 1 }, fields: [{ licenseId: 'ready', field: 'website', status: 'READY_FOR_OWNER_REVIEW', before: null, proposed: records[0].fields[0].value, reasons: [], expectedOwnerVersion: 0 }, { licenseId: 'held', field: 'website', status: 'HOLD', reasons: ['NOT_REVIEWED_FOR_PUBLICATION'], expectedOwnerVersion: 0 }] };
 return { bytes, report };
}
const render = f => handoverPacket(f.bytes, Buffer.from(JSON.stringify(f.report)));
test('packet preserves provenance, escapes source text and excludes held values and decisions', () => {
 const p = render(fixture());
 assert.equal(p.manifest.decisions.length, 1);
 assert.equal(p.manifest.decisions[0].decision, 'PENDING');
 assert.equal(p.manifest.ownerApprovedAt, null);
 assert.match(p.markdown, /NOT&#95;REVIEWED&#95;FOR&#95;PUBLICATION/);
 assert.doesNotMatch(p.markdown, /<script>|\[x\]|https:\/\/held.example/);
 assert.match(p.markdown, /&#60;script&#62;/);
 assert.equal(p.manifest.reportSha256.length, 64);
});
test('mismatched, incomplete and altered reports cannot produce a review packet', () => {
 for (const change of [r => r.packageSha256 = 'bad', r => r.fields.pop(), r => r.fields[0].proposed = 'https://wrong.example/', r => r.summary.ready = 2, r => r.fields[1].proposed = 'held', r => r.fields[1] = r.fields[0]]) {
  const f = fixture(); change(f.report); assert.throws(() => render(f));
 }
});
test('CLI creates private files once and never overwrites an existing packet', async () => {
 const { mkdtempSync, writeFileSync, readFileSync, statSync, rmSync } = await import('node:fs');
 const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
 const { spawnSync } = await import('node:child_process'); const { fileURLToPath } = await import('node:url');
 const dir = mkdtempSync(join(tmpdir(), 'map-packet-'));
 try {
  const f = fixture(); writeFileSync(join(dir, 'package.json'), f.bytes); writeFileSync(join(dir, 'report.json'), JSON.stringify(f.report));
  const out = join(dir, 'packet'), args = [fileURLToPath(new URL('../scripts/dealer-map/create-handover-packet.mjs', import.meta.url)), join(dir, 'package.json'), join(dir, 'report.json'), out];
  const first = spawnSync(process.execPath, args, { encoding: 'utf8' }); assert.equal(first.status, 0, first.stderr);
  assert.equal(statSync(out).mode & 0o777, 0o700);
  for (const name of ['REVIEW.md', 'decisions.pending.json']) assert.equal(statSync(join(out, name)).mode & 0o777, 0o600);
  const before = readFileSync(join(out, 'REVIEW.md'));
  assert.equal(spawnSync(process.execPath, args).status, 1);
  assert.deepEqual(readFileSync(join(out, 'REVIEW.md')), before);
 } finally { rmSync(dir, { recursive: true, force: true }); }
});
