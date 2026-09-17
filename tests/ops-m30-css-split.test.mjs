import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("root layout no longer ships Working Model globals on every route", async () => {
  const layout = await readRel("app/layout.tsx");
  assert.match(layout, /import "\.\/base\.css"/);
  assert.match(layout, /import "\.\/theme-premium\.css"/);
  assert.doesNotMatch(layout, /import "\.\/globals\.css"/);
});

test("Working Model still receives globals through its static dashboard import", async () => {
  const dashboard = await readRel("app/customer-dashboard.tsx");
  const model = await readRel("app/working-model.tsx");
  assert.match(dashboard, /import "\.\/globals\.css"/);
  assert.match(model, /from "@\/app\/customer-dashboard"/);
});

test("theme-premium keeps the dark ink token", async () => {
  const theme = await readRel("app/theme-premium.css");
  assert.match(theme, /--ink: #07080a/);
  assert.doesNotMatch(theme, /--ink: #f3efe6/);
});

test("path-desk notice is on the dark surface", async () => {
  const desk = await readRel("app/app/path-desk.module.css");
  assert.match(desk, /rgba\(243, 180, 42, 0\.08\)/);
  assert.doesNotMatch(desk, /#fff8e6/);
  assert.doesNotMatch(desk, /#ead8a8/);
});
