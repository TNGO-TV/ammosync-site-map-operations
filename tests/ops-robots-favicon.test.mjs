import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (rel) => readFile(new URL(rel, root), "utf8");

test("robots.ts allows public paths and blocks portals", async () => {
  const robots = await read("app/robots.ts");
  assert.match(robots, /allow: \["\/", "\/offers"/);
  assert.match(robots, /\/dealers/);
  assert.match(robots, /disallow:[\s\S]*"\/app"/);
  assert.match(robots, /disallow:[\s\S]*"\/operations"/);
  assert.match(robots, /sitemap: "https:\/\/ammosync\.com\/sitemap\.xml"/);
});

test("sitemap includes public terminal routes", async () => {
  const sitemap = await read("app/sitemap.ts");
  assert.match(sitemap, /ammosync\.co\.za/);
  assert.match(sitemap, /\/client/);
  assert.match(sitemap, /\/lab/);
});

test("favicon.ico route redirects to favicon.svg", async () => {
  const route = await read("app/favicon.ico/route.ts");
  assert.match(route, /favicon\.svg/);
  assert.match(route, /308/);
});
