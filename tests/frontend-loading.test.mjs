import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function ensureHeroDecoded() {
  const jpg = join(root, "public/ammosync-home-hero.jpg");
  if (!existsSync(jpg)) {
    const decoded = spawnSync(process.execPath, [join(root, "scripts/decode-home-hero.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(decoded.status, 0, decoded.stderr || decoded.stdout);
  }
}

test("the public hero uses compressed modern formats (no vinext optimizer)", () => {
  ensureHeroDecoded();
  const source = readFileSync(join(root, "app/marketing-landing.tsx"), "utf8");
  const layout = readFileSync(join(root, "app/layout.tsx"), "utf8");
  assert.match(source, /import heroImage from "\.\.\/public\/ammosync-home-hero\.jpg"/);
  assert.match(source, /<picture>/);
  assert.match(source, /ammosync-home-hero\.webp/);
  assert.match(source, /ammosync-home-hero\.avif/);
  assert.match(source, /<img[\s\S]*heroSrc/);
  assert.match(source, /fetchPriority="high"/);
  assert.match(layout, /rel="preload"/);
  assert.match(layout, /ammosync-home-hero\.webp/);
  assert.doesNotMatch(source, /from "next\/image"/);
  assert.doesNotMatch(source, /_vinext\/image/);
  assert.doesNotMatch(source, /ammosync-home-hero\.png/);
});

test("homepage hero assets stay under the LCP weight budget", () => {
  ensureHeroDecoded();
  const webp = statSync(join(root, "public/ammosync-home-hero.webp")).size;
  const avif = statSync(join(root, "public/ammosync-home-hero.avif")).size;
  const jpg = statSync(join(root, "public/ammosync-home-hero.jpg")).size;
  assert.ok(webp < 80_000, `webp too large: ${webp}`);
  assert.ok(avif < 80_000, `avif too large: ${avif}`);
  assert.ok(jpg < 160_000, `jpg too large: ${jpg}`);
});
