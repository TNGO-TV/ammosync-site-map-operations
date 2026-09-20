import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("Request Release without a lot shows honest pick-lot notice", async () => {
  const dash = await readFile(new URL("app/customer-dashboard.tsx", root), "utf8");
  assert.match(dash, /action === "Request Release" && !lot/);
  assert.match(dash, /Pick a sealed lot in Vault, then Request Release/);
  assert.doesNotMatch(
    dash,
    /action === "Request Delivery" && !lot/,
  );
});
