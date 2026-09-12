import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const route = readFileSync(
  new URL("app/api/orders/[orderId]/capture/route.ts", root),
  "utf8",
);
const ui = readFileSync(new URL("app/working-model.tsx", root), "utf8");
const migration = readFileSync(
  new URL("drizzle/0012_shiny_shiva.sql", root),
  "utf8",
);

test("warehouse-hold enqueue, replay and race responses use the shared fail-closed status", () => {
  assert.match(route, /getLatestWorkflowStatus/);
  assert.match(route, /return await warehouseHoldResponse\(\{ \.\.\.input, replayed: true \}\)/);
  assert.match(route, /const pending = workflow\.nextAction === "WAIT"/);
  assert.match(route, /status: pending \? 202 : 200/);
  assert.match(route, /location: `\/api\/orders\/\$\{input\.order\.id\}\?accountId=\$\{encodeURIComponent\(input\.purchasingAccountId\)\}`/);
  assert.match(route, /"retry-after": "2"/);
});

test("warehouse-hold eligibility is asserted inside the atomic D1 batch", () => {
  assert.match(route, /INSERT INTO products\s+SELECT product\.\* FROM products product\s+WHERE product\.id = \? AND NOT EXISTS/);
  assert.match(route, /orders\.payment_authorization_expires_at > queued\.created_at/);
  assert.match(route, /allocation\.state = 'ESCROWED'/);
  assert.match(route, /SUM\(balance\.sealed_boxes\)[\s\S]*= orders\.quantity/);
  assert.match(migration, /orders\.payment_authorization_expires_at > NEW\.created_at/);
  assert.match(migration, /OLD\.payment_authorization_expires_at > command\.created_at/);
});

test("the customer UI never describes a pending warehouse hold as a completed capture", () => {
  assert.match(ui, /data\.order\.status === "WAREHOUSE_HOLD_PENDING"/);
  assert.match(ui, /Warehouse hold requested\.[\s\S]*payment has not been captured/);
  assert.match(ui, /order\.runtimeMode === "DEMO" \? "Capture & allocate" : "Request warehouse hold"/);
});
