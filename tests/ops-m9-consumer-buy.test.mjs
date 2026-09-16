import test from "node:test";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
} from "./ops-desk-pages.mjs";

test("consumer buy page gates CONSUMER and mounts BuyDesk", async () => {
  await assertConsumerDesk("buy", "BuyDesk");
});

test("consumer home lists the live desks including Buy", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
