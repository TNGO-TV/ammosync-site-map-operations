#!/usr/bin/env node
/**
 * Owned-first run. No Brave. No Places. No live engine.sqlite.
 * Directory / listing hits go in leads.json — not counted as own-site.
 * --resume loads accepted/rejected/leads in --out and skips those rows.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { discoverOne } from '../engine/owned-first-discover.mjs';

function arg(flag, fallback = '') {
  const i = process.argv.indexOf(flag);
  if (i < 0 || i + 1 >= process.argv.length) return fallback;
  return process.argv[i + 1];
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
  if (lines.length < 2) throw new Error('CSV_EMPTY');
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toUpperCase());
  const idx = (name) => headers.indexOf(name);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        q = !q;
        continue;
      }
      if (ch === ',' && !q) {
        cols.push(cur);
        cur = '';
        continue;
      }
      cur += ch;
    }
    cols.push(cur);
    const get = (name) => (idx(name) >= 0 ? (cols[idx(name)] || '').trim() : '');
    rows.push({
      licenseName: get('LICENSE_NAME'),
      businessName: get('BUSINESS_NAME') || get('LICENSE_NAME'),
      premiseStreet: get('PREMISE_STREET'),
      premiseCity: get('PREMISE_CITY'),
      premiseState: (get('PREMISE_STATE') || '').toUpperCase(),
      premiseZip: get('PREMISE_ZIP_CODE'),
      voicePhone: get('VOICE_PHONE'),
    });
  }
  return rows;
}

function rowKey(row) {
  return [row.businessName || '', row.premiseStreet || '', row.premiseCity || '', row.premiseState || '']
    .join('|')
    .toUpperCase();
}

function leadsFrom(rec) {
  const attempts = rec.ownedFirst?.attempts || [];
  const out = [];
  for (const a of attempts) {
    if (!a?.url) continue;
    if (a.rejectCode === 'DIRECTORY_ROOT' || a.rejectCode === 'DIRECTORY_ONLY') {
      out.push({
        businessName: rec.businessName,
        premiseCity: rec.premiseCity,
        premiseState: rec.premiseState,
        url: a.url,
        kind: 'directory-lead',
      });
    }
  }
  return out;
}

async function readJsonList(path) {
  try {
    const data = JSON.parse(await readFile(path, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

const input = arg('--in');
const outDir = arg('--out');
const state = String(arg('--state', 'CA')).toUpperCase();
const limit = Number(arg('--limit', '20')) || 20;
const resume = hasFlag('--resume');

if (!input || !outDir) {
  console.error('usage: node scripts/owned-first.mjs --in FILE.csv --state CA --limit 20 --out OUTDIR [--resume]');
  process.exit(2);
}

const raw = await readFile(input, 'utf8');
const all = parseCsv(raw).filter((r) => !r.premiseState || r.premiseState === state);
const slice = all.slice(0, Math.min(Math.max(limit, 0), all.length));

let accepted = [];
let rejected = [];
let leads = [];

if (resume) {
  accepted = await readJsonList(join(outDir, 'accepted.json'));
  rejected = await readJsonList(join(outDir, 'rejected.json'));
  leads = await readJsonList(join(outDir, 'leads.json'));
}

const done = new Set([...accepted, ...rejected].map(rowKey));

await mkdir(outDir, { recursive: true });

async function persist() {
  const report = {
    milestone: 'M23-OWNED-FIRST',
    state,
    source: input,
    sourceRows: all.length,
    processed: accepted.length + rejected.length,
    target: slice.length,
    accepted: accepted.length,
    rejected: rejected.length,
    leads: leads.length,
    resume,
    brave: false,
    places: false,
    nationalDbWrite: false,
    updatedAt: new Date().toISOString(),
  };
  await writeFile(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(join(outDir, 'accepted.json'), `${JSON.stringify(accepted, null, 2)}\n`);
  await writeFile(join(outDir, 'rejected.json'), `${JSON.stringify(rejected, null, 2)}\n`);
  await writeFile(join(outDir, 'leads.json'), `${JSON.stringify(leads, null, 2)}\n`);
  const md = [
    '# owned-first',
    '',
    `- state: ${state}`,
    `- processed: ${report.processed} of ${slice.length} (file has ${all.length})`,
    `- accepted own-site: ${accepted.length}`,
    `- no own-site: ${rejected.length}`,
    `- leads pile (directories, not websites): ${leads.length}`,
    `- resume: ${resume ? 'yes' : 'no'}`,
    '- Brave: off',
    '- Places: off',
    '- live national DB write: no',
    '',
  ].join('\n');
  await writeFile(join(outDir, 'SMOKE.md'), md);
}

for (let i = 0; i < slice.length; i += 1) {
  const row = slice[i];
  if (done.has(rowKey(row))) continue;
  process.stderr.write(`owned-first ${i + 1}/${slice.length} ${row.businessName} ${row.premiseCity} ${state}\n`);
  const found = await discoverOne(row, { state });
  const rec = { ...row, ownedFirst: found };
  leads.push(...leadsFrom(rec));
  if (found.outcome === 'accepted') accepted.push(rec);
  else rejected.push(rec);
  done.add(rowKey(row));
  if ((accepted.length + rejected.length) % 10 === 0 || i + 1 === slice.length) await persist();
}

await persist();
const final = await readFile(join(outDir, 'SMOKE.md'), 'utf8');
console.log(final);
