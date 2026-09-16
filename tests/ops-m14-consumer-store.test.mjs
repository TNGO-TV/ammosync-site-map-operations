import test from "node:test";
import assert from "node:assert/strict";
import { readRel, assertConsumerHomeDesks, assertOpsOwnerGated } from "./ops-desk-pages.mjs";

test("store URL redirects to vault; vault mounts StoreDesk", async () => {
  const store = await readRel("app/app/store/page.tsx");
  assert.match(store, /redirect\("\/app\/vault"\)/);
  const vault = await readRel("app/app/vault/page.tsx");
  assert.match(vault, /requireAudienceAccess\("CONSUMER", "\/app\/vault"\)/);
  assert.match(vault, /StoreDesk/);
});

test("consumer home lists Vault", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
