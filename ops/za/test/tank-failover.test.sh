#!/usr/bin/env bash
# AUTO off + selected-seat failover. No docker, no keys, no paid probe.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

ROOT="$ROOT" node --input-type=module <<'EOF'
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.env.ROOT;
const { loadConfig, pickSeat, failoverIds } = await import(root + '/lib/cli/core.js');
const plan = JSON.parse(fs.readFileSync(path.join(root, 'config/tank-seats.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tank-failover-'));
const workspace = (name) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  return dir;
};
const seats = plan.seats.map((s) => ({
  ...s,
  enabled: true,
  workers: Object.entries(plan.faces).filter(([, ids]) => ids.includes(s.id)).map(([face]) => face),
}));
const configPath = path.join(tmp, 'cli.json');
const cfg = {
  version: 1,
  skalaRoot: path.join(tmp, 'skala'),
  secretsRoot: path.join(tmp, 'secrets'),
  runtimeRoot: path.join(tmp, 'runtime'),
  workers: Object.fromEntries(['base','tiger','market-lab','radix','tisan'].map((name) => [name, {
    container: 'hermes-' + name,
    home: '/opt/data',
    workspace: workspace(name),
    repo: 'zenascapetown-code/tervory-' + name,
  }])),
  tank: {
    auto: { enabled: false },
    defaultSeat: plan.defaultSeat || 'codex-oauth',
    seats,
    routes: {},
    failover: plan.faces,
  },
};
fs.mkdirSync(cfg.skalaRoot);
fs.mkdirSync(cfg.secretsRoot);
fs.mkdirSync(cfg.runtimeRoot);
fs.writeFileSync(configPath, JSON.stringify(cfg));
const loaded = loadConfig(configPath);

const unnamed = pickSeat(loaded, 'tisan');
if (unnamed.id !== 'codex-oauth' || unnamed.provider !== 'openai-codex' || unnamed.model !== 'gpt-6-sol') {
  console.error('tisan default seat', unnamed); process.exit(1);
}
if (unnamed.failover[0] !== 'deepseek-flash') {
  console.error('codex failover next', unnamed.failover); process.exit(1);
}
let threw = false;
try { pickSeat(loaded, 'market-lab'); } catch (e) {
  threw = /AUTO is off/.test(e.message);
}
if (!threw) { console.error('market-lab must not default to Codex'); process.exit(1); }
try { pickSeat(loaded, 'tisan', { seat: 'auto' }); console.error('explicit auto still refused'); process.exit(1); } catch (e) {
  if (!/AUTO is off/.test(e.message)) { console.error(e.message); process.exit(1); }
}

const picked = pickSeat(loaded, 'tisan', { seat: 'deepseek-flash' });
if (picked.id !== 'deepseek-flash') { console.error('selected seat'); process.exit(1); }
if (picked.failover[0] !== 'deepseek-v4-pro') { console.error('next on list', picked.failover); process.exit(1); }
if (!/no funds or does not connect/.test(picked.note)) { console.error('failover note'); process.exit(1); }

const ml = pickSeat(loaded, 'market-lab', { seat: 'perplexity-sonar' });
if (ml.failover.join(',') !== 'perplexity-sonar-pro,perplexity-sonar-reasoning') {
  console.error('ml failover', ml.failover); process.exit(1);
}
if (failoverIds(loaded, 'market-lab').some((id) => !id.startsWith('perplexity'))) {
  console.error('market-lab must only list Perplexity', failoverIds(loaded, 'market-lab')); process.exit(1);
}
if (failoverIds(loaded, 'tisan')[0] !== 'codex-oauth') {
  console.error('tisan preferred seat', failoverIds(loaded, 'tisan')); process.exit(1);
}
if (failoverIds(loaded, 'tisan').some((id) => id.startsWith('perplexity'))) {
  console.error('tisan must not list Perplexity'); process.exit(1);
}
try { pickSeat(loaded, 'tisan', { seat: 'perplexity-sonar' }); console.error('tisan must refuse perplexity'); process.exit(1); } catch {}
try { pickSeat(loaded, 'market-lab', { seat: 'grok-oauth' }); console.error('ml must refuse grok'); process.exit(1); } catch {}
console.log('ok');
EOF
pass "AUTO off, named seat, failover next, ML=Perplexity only"

grep -q "AUTO is off" "$ROOT/bin/tervory" || fail "tervory models/send must say AUTO is off"
grep -q "next model on the list" "$ROOT/bin/tervory" || fail "tervory must carry failover note"
grep -A20 "^pick_seat" "$ROOT/bin/tervory" | grep -q 'provider="openai-codex"' || fail "pick_seat must default to Codex OAuth"
grep -A20 "^pick_seat" "$ROOT/bin/tervory" | grep -q 'model="gpt-6-sol"' || fail "pick_seat must default to gpt-6-sol"
pass "tervory CLI defaults unnamed jobs to Codex OAuth"

grep -q '"model": "gpt-6-sol"' "$ROOT/config/tank-seats.json" || fail "codex-oauth seat must name live gpt-6-sol"
if grep -q '"model": "gpt-5.4"' "$ROOT/config/tank-seats.json"; then
  fail "codex-oauth still names stale gpt-5.4"
fi
pass "codex-oauth seat model is live catalog slug"

echo "all tests passed"
