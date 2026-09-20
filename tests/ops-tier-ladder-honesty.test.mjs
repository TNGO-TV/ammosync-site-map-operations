import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("dealer tier ladder does not claim live feeds on Connected/Strategic", async () => {
  const dash = await readFile(new URL("../app/dealer-dashboard.tsx", import.meta.url), "utf8");
  assert.match(dash, /Connected", note: "Future unlock/);
  assert.match(dash, /Strategic", note: "Future unlock/);
  assert.doesNotMatch(
    dash,
    /Connected", note: "Live sales & inventory data/,
  );
  assert.doesNotMatch(
    dash,
    /Strategic", note: "Full live-data participation\. Forecasting programmes\."/,
  );
});
