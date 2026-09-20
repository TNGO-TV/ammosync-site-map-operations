import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("public chrome does not sell Tervory voice or a live production shelf", async () => {
  const layout = await readRel("app/layout.tsx");
  const landing = await readRel("app/marketing-landing.tsx");
  const offers = await readRel("app/offers/page.tsx");
  const news = await readRel("app/news/page.tsx");
  const brief = await readRel("app/news/news-brief.tsx");
  const shelf = await readRel("app/public-shelf.tsx");
  const dealers = await readRel("app/dealers/page.tsx");
  const mapPage = await readRel("app/dealer-map/page.tsx");
  const map = await readRel("app/dealer-map/dealer-map.tsx");
  const feed = await readRel("lib/market-lab-feed.ts");

  const publicChrome = [layout, landing, offers, news, brief, shelf, dealers, mapPage].join("\n");

  assert.match(layout, /Buy Ammo Smarter\. Trade It Easier/);
  assert.match(layout, /Public demo shelf/);
  assert.match(offers, /Public demo shelf/);
  assert.match(offers, /Seeded demo/);
  assert.match(shelf, /Public demo shelf/);
  assert.match(shelf, /not live U\.S\. prices/);
  assert.match(landing, /Buy Ammo Smarter/);
  assert.match(landing, /seeded demo, not live U\.S\. prices/);
  assert.match(news, /Demo shelf/);
  assert.match(brief, /Demo shelf/);

  assert.doesNotMatch(publicChrome, /If it exists we will find it/);
  assert.doesNotMatch(publicChrome, /Live U\.S\. ammunition prices/);
  assert.doesNotMatch(offers, /Live shelf/);
  assert.doesNotMatch(news, /Live shelf/);
  assert.doesNotMatch(brief, /Live shelf/);
  assert.doesNotMatch(shelf, /aria-label="Live shelf"/);
  assert.doesNotMatch(landing, />Live shelf</);
  assert.doesNotMatch(landing, /href=\"\/offers\">Live shelf/);

  assert.doesNotMatch(publicChrome, /76,?000/);
  assert.doesNotMatch(mapPage, /76,?000/);
  assert.doesNotMatch(map, /76,?000/);
  assert.doesNotMatch(dealers, /Tervory/i);
  assert.doesNotMatch(offers, /Tervory/i);
  assert.doesNotMatch(landing, /Tervory/i);
});

test("world-wire honesty stays: Tervory is another product, not this shelf", async () => {
  const news = await readRel("app/news/page.tsx");
  const feed = await readRel("lib/market-lab-feed.ts");
  const mapPage = await readRel("app/dealer-map/page.tsx");
  const map = await readRel("app/dealer-map/dealer-map.tsx");

  assert.match(news, /world wire lands when Tervory is wired/);
  assert.match(feed, /World wire and plant-level ingest stay in Tervory/);
  assert.match(feed, /Tervory will feed world industry news into this desk/);
  assert.match(mapPage, /Not a live FFL headcount/);
  assert.match(map, /Back to directory/);
  assert.doesNotMatch(map, /Back to live directory/);
  assert.match(map, /does not publish a live FFL headcount/);
});
