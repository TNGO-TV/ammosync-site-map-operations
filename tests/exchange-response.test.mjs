import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { exchangeTradeForResponse } from "../lib/exchange-trade-response.ts";

test("buyer Exchange responses omit seller money, idempotency and payment-vault references", () => {
  const response = exchangeTradeForResponse({
    id: "trade-public-1",
    clientRequestId: "client-request-private-1",
    paymentInputRef: "vaultref:private-payment-method",
    paymentReference: "provider-reference-private-1",
    sellerProceedsCents: 1455,
    status: "PROCESSING",
  });
  assert.deepEqual(response, { id: "trade-public-1", status: "PROCESSING" });
  assert.doesNotMatch(JSON.stringify(response), /client-request-private|vaultref:private|provider-reference-private|1455/);
});

test("every Exchange trade success and replay branch uses the safe response projection", () => {
  const route = readFileSync(
    new URL("../app/api/exchange/trades/route.ts", import.meta.url),
    "utf8",
  );
  assert.equal(route.match(/exchangeTradeForResponse\(/g)?.length, 4);
  assert.match(route, /return await replayOrConflict\([\s\S]*?false,\s*\);/);
  assert.doesNotMatch(route, /trade:\s*(?:existing|trade)\s*[,}]/);
});
