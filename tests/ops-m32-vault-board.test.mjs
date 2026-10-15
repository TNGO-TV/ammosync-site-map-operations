import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("homepage uses a compressed hero picture without next/image", async () => {
  const landing = await readRel("app/marketing-landing.tsx");
  assert.match(landing, /Scoop yours/);
  assert.match(landing, /Build your Stack/);
  assert.doesNotMatch(landing, /If it exists we will find it/);
  assert.doesNotMatch(landing, /PublicShelf/);
  assert.match(landing, /ammosync-home-hero\.jpg/);
  assert.match(landing, /ammosync-home-hero\.webp/);
  assert.match(landing, /ammosync-home-hero\.avif/);
  assert.match(landing, /<picture>/);
  assert.match(landing, /<img/);
  assert.doesNotMatch(landing, /from "next\/image"/);
  assert.doesNotMatch(landing, /ammosync-home-hero\.png/);
});

test("consumer Buy desk notice is on the dark surface", async () => {
  const buy = await readRel("app/app/buy/buy-desk.module.css");
  const path = await readRel("app/app/path-desk.module.css");
  assert.match(buy, /rgba\(196, 132, 90, 0\.08\)/);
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
