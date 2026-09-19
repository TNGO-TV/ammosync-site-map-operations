import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("homepage uses the vault photo without a raw img dump", async () => {
  const landing = await readRel("app/marketing-landing.tsx");
  assert.match(landing, /If it exists/);
  assert.match(landing, /PublicShelf/);
  assert.match(landing, /from "next\/image"/);
  assert.match(landing, /ammosync-home-hero\.png/);
  assert.match(landing, /priority/);
  assert.match(landing, /sizes=/);
  // vinext /_vinext/image is broken for this asset on Workers — require unoptimized static PNG
  assert.match(landing, /unoptimized/);
  assert.doesNotMatch(landing, /<img /);
});

test("consumer Buy desk notice is on the dark surface", async () => {
  const buy = await readRel("app/app/buy/buy-desk.module.css");
  const path = await readRel("app/app/path-desk.module.css");
  assert.match(buy, /rgba\(243, 180, 42, 0\.08\)/);
  assert.doesNotMatch(buy, /#fff8e6/);
  assert.doesNotMatch(path, /#fff8e6/);
});

test("audience shells match the desk language", async () => {
  const shell = await readRel("app/audience-shell.module.css");
  assert.doesNotMatch(shell, /#c9d7ea/);
  assert.match(shell, /border-radius: 2px/);
});

test("consumer Buy desk file is not a stub", async () => {
  const desk = await readRel("app/app/buy/buy-desk.tsx");
  assert.ok(desk.length > 1000);
});
