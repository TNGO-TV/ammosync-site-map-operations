import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("Mission Control book is honest: Hermes not attached, Stripe TEST", async () => {
  const book = await readRel("lib/operations-mission-control.ts");
  assert.match(book, /NOT ATTACHED/);
  assert.match(book, /Hermes-ammosync is not attached/);
  assert.match(book, /status: "TEST"/);
  assert.match(book, /Production capture is OFF/);
  assert.doesNotMatch(book, /Hermes attached|Hermes LIVE|Hermes is up/i);
  assert.doesNotMatch(book, /Stripe LIVE|live cash unlocked|PRODUCTION capture ON/i);
});

test("operations navy desk renders four Mission Control panels", async () => {
  const dash = await readRel("app/operations-dashboard.tsx");
  const home = await readRel("app/operations/operations-dashboard-home.tsx");
  const preview = await readRel("app/dev/operations-dashboard-shell/page.tsx");

  assert.match(dash, /Mission Control/);
  assert.match(dash, /Four honest panels/);
  assert.match(dash, /missionControl/);
  assert.match(dash, /Hermes is not attached/);
  assert.doesNotMatch(dash, /#6d28d9|#7c3aed|#8b5cf6/i);

  assert.match(home, /OPERATIONS_MISSION_CONTROL/);
  assert.match(home, /missionControl=\{OPERATIONS_MISSION_CONTROL\.panels\}/);

  assert.match(preview, /OPERATIONS_MISSION_CONTROL/);
  assert.match(preview, /missionControl=\{OPERATIONS_MISSION_CONTROL\.panels\}/);
});
