import test from "node:test";
import assert from "node:assert/strict";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("consumer deliver page gates CONSUMER and mounts DeliverDesk", async () => {
  await assertConsumerDesk("deliver", "DeliverDesk");
});

test("deliver desk posts request pickup and confirm handoff", async () => {
  const desk = await readRel("app/app/deliver/deliver-desk.tsx");
  assert.match(desk, /\/api\/orders\//);
  assert.match(desk, /handoff/);
  assert.match(desk, /Request warehouse pickup/);
  assert.match(desk, /Confirm handoff/);
});

test("consumer home lists Deliver", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
