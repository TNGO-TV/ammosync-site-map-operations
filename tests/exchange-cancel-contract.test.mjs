import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("listing cancellation is guarded against pending trades and false activity", () => {
  const source = readFileSync(
    new URL("../app/api/exchange/listings/[listingId]/cancel/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /LISTING_TRADE_PROCESSING/);
  assert.match(source, /UPDATE exchange_listings[\s\S]*NOT EXISTS \([\s\S]*trade\.status = 'PROCESSING'/);
  assert.match(source, /INSERT OR IGNORE INTO activity_events[\s\S]*FROM exchange_listings[\s\S]*status = 'CANCELLED'/);
  assert.match(source, /updated\?\.status !== "CANCELLED"/);
  assert.match(source, /LISTING_CHANGED/);
});
