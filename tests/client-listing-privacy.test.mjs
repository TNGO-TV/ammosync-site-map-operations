import test from "node:test";
import assert from "node:assert/strict";
import { toClientExchangeListing } from "../lib/client-exchange-listing.ts";
import { readRel } from "./ops-desk-pages.mjs";

const ALLOWED_KEYS = [
  "askUnitPriceCents",
  "caliber",
  "id",
  "manufacturer",
  "mpn",
  "ownedByMe",
  "productId",
  "productName",
  "quantityAvailable",
  "quantityListed",
  "status",
];

const SELLER_ID = "member-secret-9f3a2c";
const SELLER_LABEL = "Jane Seller";
const SELLER_EMAIL = "seller.secret@example.com";

function sourceRow(sellerMemberId) {
  return {
    id: "listing-1",
    productId: "prod-ae9",
    quantityListed: 4,
    quantityAvailable: 2,
    askUnitPriceCents: 1500,
    status: "ACTIVE",
    manufacturer: "Federal",
    productName: "American Eagle",
    caliber: "9mm",
    mpn: "AE9",
    sellerMemberId,
    sellerLabel: SELLER_LABEL,
    sellerKind: "MEMBER",
    sellerEmail: SELLER_EMAIL,
    displayName: SELLER_LABEL,
    submittedByMemberId: "submitter-secret-44",
  };
}

test("client listing payload keeps ownedByMe and drops seller identity", () => {
  const other = toClientExchangeListing(sourceRow(SELLER_ID), "viewer-1");
  const mine = toClientExchangeListing(sourceRow("viewer-1"), "viewer-1");
  const dealer = toClientExchangeListing(sourceRow(null), "viewer-1");

  assert.equal(other.ownedByMe, false);
  assert.equal(mine.ownedByMe, true);
  assert.equal(dealer.ownedByMe, false);
  assert.deepEqual(Object.keys(other).sort(), ALLOWED_KEYS);
  assert.deepEqual(Object.keys(mine).sort(), ALLOWED_KEYS);

  const payload = JSON.stringify({ listings: [other, mine, dealer] });
  for (const secret of [SELLER_ID, SELLER_LABEL, SELLER_EMAIL, "viewer-1", "submitter-secret-44", "sellerMemberId", "sellerLabel", "sellerKind", "seller_member_id", "seller_label"]) {
    assert.equal(payload.includes(secret), false, secret);
  }
});

test("desk model maps shared listings through the client allowlist", async () => {
  const model = await readRel("lib/desk-model.ts");
  const start = model.indexOf("async function readListings");
  const end = model.indexOf("async function readTrades");
  const listings = model.slice(start, end);
  assert.match(listings, /seller_member_id AS sellerMemberId/);
  assert.match(listings, /return toClientExchangeListing\(/);
  assert.doesNotMatch(listings, /seller_label/);
  assert.doesNotMatch(listings, /sellerLabel/);
  assert.doesNotMatch(listings, /sellerKind/);
  assert.doesNotMatch(listings, /\.\.\.row/);
  assert.doesNotMatch(model, /sellerLabel:/);

  const trade = await readRel("app/app/trade/trade-desk.tsx");
  assert.doesNotMatch(trade, /sellerMemberId/);
  assert.doesNotMatch(trade, /sellerLabel/);
  assert.match(trade, /ownedByMe/);

  const buy = await readRel("app/app/buy/buy-desk.tsx");
  assert.match(buy, /buy-\$\{sku\}/);
  assert.match(buy, /buy-\$\{product\.id\}/);
  assert.doesNotMatch(buy, /scoop-/);
});
