import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertConsumerHomeDesks, assertDealerHubDesks } from "./ops-desk-pages.mjs";

const root = new URL("../", import.meta.url);

test("smoke script still covers hubs and join", async () => {
  const smoke = await readFile(new URL("scripts/staging-anonymous-smoke.mjs", root), "utf8");
  for (const path of ["/", "/app", "/dealer", "/join"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("live hubs still list desks", async () => {
  await assertConsumerHomeDesks();
  await assertDealerHubDesks();
});
