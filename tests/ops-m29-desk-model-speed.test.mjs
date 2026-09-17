import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("desk model reads run together and opening-balance is a member-scoped JOIN", async () => {
  const model = await readRel("lib/desk-model.ts");
  assert.match(model, /Promise\.all\(/);
  assert.match(model, /LEFT JOIN/);
  assert.match(model, /movement_type = 'OPENING_BALANCE'/);
  assert.match(model, /WHERE member_id = \? AND movement_type = 'OPENING_BALANCE'/);
  assert.match(model, /COALESCE\(cp\.sealed_boxes, 0\) - COALESCE\(opening\.openingQty, 0\)/);
  assert.match(model, /HAVING sealedBoxes > 0/);
  assert.doesNotMatch(model, /SELECT SUM\(movement\.quantity_delta\)/);
  assert.match(model, /INSERT OR IGNORE INTO member_balances/);
});

test("model route does not double-seed the consumer account", async () => {
  const route = await readRel("app/api/model/route.ts");
  assert.match(route, /resolvePurchasingContext/);
  assert.match(route, /getDeskModel/);
  assert.match(route, /ensureAudienceMembership/);
  assert.doesNotMatch(route, /ensureDefaultConsumerAccount/);
});

test("path-api dedupes in-flight GET and never dedupes a write", async () => {
  const api = await readRel("app/app/path-api.ts");
  assert.match(api, /inflightGets/);
  assert.match(api, /method === "GET" && !init\?\.body/);
  assert.match(api, /inflightGets\.delete/);
  assert.match(api, /credentials: "same-origin"/);
});
