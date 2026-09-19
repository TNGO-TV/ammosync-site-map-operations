import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("ops central-node surface is owner-gated and shows registry + empty graphs", async () => {
  const page = await readRel("app/operations/central-node/page.tsx");
  const board = await readRel("app/operations/central-node/central-node-board.tsx");
  const api = await readRel("app/api/operations/central-node/route.ts");
  const layout = await readRel("app/operations/layout.tsx");

  assert.match(page, /requireOwnerUser\("\/operations\/central-node"\)/);
  assert.match(page, /loadCentralNodeSnapshot/);
  assert.match(page, /CentralNodeBoard/);
  assert.doesNotMatch(page, /sk_live_|sk_test_|STRIPE_SECRET/);

  assert.match(board, /Connection registry/);
  assert.match(board, /Four Peaks hub display/);
  assert.match(board, /Tervory feed slots/);
  assert.match(board, /Dealer map/);
  assert.match(board, /Customer visible: no/);
  assert.match(board, /PRODUCTION capture off/);
  assert.doesNotMatch(board, /Flare|Rescue/);
  assert.doesNotMatch(board, /sk_live_/);

  assert.match(api, /requireOperationsMember/);
  assert.match(api, /loadCentralNodeSnapshot/);
  assert.doesNotMatch(api, /sk_live_/);

  assert.match(layout, /\/operations\/central-node/);
  assert.match(layout, /Central node/);

  const preview = await readRel("app/dev/central-node-shell/page.tsx");
  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /assembleCentralNodeSnapshot/);
  assert.match(preview, /isLocalHost/);
});

test("client and dealer portals do not import the central-node dealers feed", async () => {
  const clientHome = await readRel("app/app/page.tsx");
  const clientDash = await readRel("app/customer-dashboard.tsx");
  const dealerHome = await readRel("app/dealer/page.tsx");
  const dealerDash = await readRel("app/dealer-dashboard.tsx");
  const opsHome = await readRel("app/operations/page.tsx");

  for (const [name, source] of [
    ["client home", clientHome],
    ["client dash", clientDash],
    ["dealer home", dealerHome],
    ["dealer dash", dealerDash],
    ["ops home", opsHome],
  ]) {
    assert.doesNotMatch(source, /lib\/central-node/, name);
    assert.doesNotMatch(source, /sk_live_/, name);
  }

  assert.match(dealerHome, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(clientHome, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
});

test("CHECKPOINT lists how each connection plugs in", async () => {
  const checkpoint = await readRel("CHECKPOINT.md");
  assert.match(checkpoint, /central node/i);
  assert.match(checkpoint, /How each connection plugs in/);
  assert.match(checkpoint, /Stripe — status `sandbox`/);
  assert.match(checkpoint, /Delivery — status `sandbox`/);
  assert.match(checkpoint, /Tervory Base — status `planned`/);
  assert.match(checkpoint, /Tervory Tiger — status `planned`/);
  assert.match(checkpoint, /Tervory Market Lab — status `planned`/);
  assert.match(checkpoint, /Dealers — status `sandbox`/);
  assert.match(checkpoint, /GET \/v1\/overview/);
  assert.match(checkpoint, /seriesForAudience/);
  assert.match(checkpoint, /FP-\*/);
  assert.match(checkpoint, /\/operations\/central-node/);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
  assert.match(checkpoint, /What works in sandbox/);
  assert.match(checkpoint, /What still needs real keys/);
});
