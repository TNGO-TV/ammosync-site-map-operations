import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("Deliver desk posts handoff writes to the existing order route", async () => {
  const desk = await readFile(new URL("app/app/deliver/deliver-desk.tsx", root), "utf8");
  const helper = await readFile(new URL("lib/demo-desk-writes.ts", root), "utf8");
  const routeRel = "app/api/orders/[orderId]/handoff/route.ts";
  await access(new URL(routeRel, root));
  const route = await readFile(new URL(routeRel, root), "utf8");

  assert.match(desk, /\/api\/orders\/\$\{order\.id\}\/handoff/);
  assert.match(desk, /action: "RESERVE" \| "CONFIRM"/);
  assert.match(desk, /Request warehouse pickup/);
  assert.match(desk, /Confirm handoff/);
  assert.match(route, /handoffDeskOrder/);
  assert.match(route, /action === "RESERVE" \|\| payload.action === "CONFIRM"/);
  assert.match(helper, /action: "RESERVE" \| "CONFIRM"/);
  assert.match(helper, /READY_FOR_HANDOFF/);
  assert.match(helper, /PICKUP_RESERVED/);
  assert.doesNotMatch(desk, /fake stock|placeholder lot|OPENING_BALANCE/i);
});
