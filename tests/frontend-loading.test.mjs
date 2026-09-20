import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the public hero uses a direct PNG img (no vinext optimizer)", () => {
  const source = readFileSync(new URL("../app/marketing-landing.tsx", import.meta.url), "utf8");
  assert.match(source, /import heroImage from "\.\.\/public\/ammosync-home-hero\.png"/);
  assert.match(source, /<img[\s\S]*heroImage/);
  assert.doesNotMatch(source, /from "next\/image"/);
  assert.doesNotMatch(source, /_vinext\/image/);
});
