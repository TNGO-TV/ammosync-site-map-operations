import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("owner operations hub and research-capture are Google-gated first-class routes", async () => {
  const hub = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const dash = await readFile(new URL("app/operations-dashboard.tsx", root), "utf8");
  const capture = await readFile(new URL("app/operations/research-capture/page.tsx", root), "utf8");
  const layout = await readFile(new URL("app/operations/layout.tsx", root), "utf8");
  const frame = await readFile(new URL("app/operations/operations-desk-frame.tsx", root), "utf8");

  assert.match(hub, /requireOwnerUser\("\/operations"\)/);
  assert.match(hub, /OperationsDashboardHome/);
  assert.match(dash, /\/operations\/research-capture/);
  assert.match(dash, /\/operations\/provider-tests/);
  assert.doesNotMatch(hub, /PublicDemoExperience/);

  assert.match(capture, /requireOwnerUser\("\/operations\/research-capture"\)/);
  assert.match(capture, /QuickResearchCapture/);
  assert.match(capture, /requireOwnerResearchMember/);
  assert.doesNotMatch(capture, /PublicDemoExperience/);

  assert.match(layout, /OperationsDeskFrame/);
  assert.match(frame, /Owner operations/);
  assert.match(frame, /\/operations\/research-capture/);
});
