import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("public chrome is launch-ready and does not invent shelf, offers, or lots", async () => {
  const layout = await readRel("app/layout.tsx");
  const landing = await readRel("app/marketing-landing.tsx");
  const chrome = await readRel("app/marketing-chrome.tsx");
  const offers = await readRel("app/offers/page.tsx");
  const news = await readRel("app/news/page.tsx");
  const brief = await readRel("app/news/news-brief.tsx");
  const shelf = await readRel("app/public-shelf.tsx");
  const dealers = await readRel("app/dealers/page.tsx");
  const mapPage = await readRel("app/dealer-map/page.tsx");
  const map = await readRel("app/dealer-map/dealer-map.tsx");
  const signIn = await readRel("app/auth/sign-in/route.ts");

  const publicChrome = [layout, landing, chrome, offers, news, brief, shelf, dealers, mapPage, signIn].join("\n");

  assert.match(layout, /Scoop yours\. Build your Stack/);
  assert.match(layout, /Scoop yours\. Build your Stack\. Float it/);
  assert.match(landing, /Scoop yours/);
  assert.match(landing, /Build your Stack/);
  assert.match(landing, /Sealed boxes/);
  assert.match(chrome, /label: "Scoop yours"/);
  assert.match(chrome, /href="\/app\/buy"/);
  assert.match(offers, /Scoop yours/);
  assert.match(news, /Scoop yours/);
  assert.match(brief, /Scoop yours/);

  assert.doesNotMatch(landing, /[Bb]rowse the shelf/);
  assert.doesNotMatch(landing, /[Bb]rowse lots/);
  assert.doesNotMatch(chrome, /label: "Shelf"/);
  assert.doesNotMatch(chrome, /label: "Offers"/);
  assert.doesNotMatch(offers, /Public shelf/);
  assert.doesNotMatch(offers, />Offers</);
  assert.doesNotMatch(news, />Offers</);
  assert.doesNotMatch(news, />Shelf</);
  assert.doesNotMatch(brief, />Offers</);
  assert.doesNotMatch(brief, />Shelf</);
  assert.doesNotMatch(landing, /title: "Lots"/);
  assert.doesNotMatch(landing, /title: "The shelf"/);
  assert.doesNotMatch(landing, /Sealed lots/);
  assert.doesNotMatch(shelf, /<th>Lot<\/th>/);

  assert.doesNotMatch(publicChrome, /[Dd]emo shelf/);
  assert.doesNotMatch(publicChrome, /Public demo/);
  assert.doesNotMatch(publicChrome, /seeded demo/i);
  assert.doesNotMatch(publicChrome, /Seeded demo/);
  assert.doesNotMatch(signIn, /seeded demo/);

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

test("world-wire honesty stays: Tervory is another product, not this feed", async () => {
  const news = await readRel("app/news/page.tsx");
  const feed = await readRel("lib/market-lab-feed.ts");
  const mapPage = await readRel("app/dealer-map/page.tsx");
  const map = await readRel("app/dealer-map/dealer-map.tsx");

  assert.match(news, /world wire lands when Tervory is wired/);
  assert.match(feed, /World wire and plant-level ingest stay in Tervory/);
  assert.match(feed, /Tervory will feed world industry news into this feed/);
  assert.match(mapPage, /Internal closest-dealership/);
  assert.match(mapPage, /Not a dealer or consumer portal/);
  assert.doesNotMatch(mapPage, /live FFL headcount/i);
  assert.match(map, /Back to directory/);
  assert.doesNotMatch(map, /Back to live directory/);
  assert.match(map, /does not publish a live FFL headcount/);
});
