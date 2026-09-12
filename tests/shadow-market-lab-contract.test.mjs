import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

function source(path) {
  return readFileSync(new URL(path, root), "utf8");
}

test("the Shadow Market Lab is a separate exact-owner section inside the existing Site", () => {
  const workingModel = source("app/working-model.tsx");
  const route = source("app/api/operations/market-lab/route.ts");
  assert.match(workingModel, /marketLab/);
  assert.match(workingModel, /Market Lab/);
  assert.match(
    workingModel,
    /const ownerResearchEnabled = Boolean\(model\?\.operator\?\.enabled\) && isPublicPreviewOwnerEmail\(reviewer\.email\);/,
  );
  assert.match(
    workingModel,
    /ownerResearchEnabled \? \([\s\S]{0,200}<ShadowMarketLab \/>[\s\S]{0,100}\) : null/,
  );
  assert.match(workingModel, /item === "operations" \? Boolean\(model\?\.operator\?\.enabled\) : item === "marketLab" \? ownerResearchEnabled : true/);
  assert.match(workingModel, /const mobileViews/);
  assert.match(workingModel, /ownerResearchEnabled \? \["marketLab" as const\] : \[\]/);
  assert.match(workingModel, /mobileViews\.map/);
  assert.match(workingModel, /gridTemplateColumns: `repeat\(\$\{mobileViews\.length \+ 1\}/);
  assert.match(route, /await requireOwnerResearchMember\(\)/);
  assert.ok(route.indexOf("await requireOwnerResearchMember()") < route.indexOf("const db = getD1()"));
  assert.doesNotMatch(route, /requireOperationsMember/);
  assert.match(route, /customerPublicationEnabled: false/);
  assert.match(route, /quoteInfluenceEnabled: false/);
  assert.match(route, /procurementExecutionEnabled: false/);
  assert.match(route, /commercialRankingInputsAllowed: false/);
});

test("customer intelligence and quote paths remain isolated from shadow features and forecasts", () => {
  const intelligenceStore = source("lib/intelligence-store.ts");
  const quoteRoute = source("app/api/quotes/route.ts");
  const commerceStore = source("lib/commerce-store.ts");
  assert.match(intelligenceStore, /FROM retail_observations\s+WHERE data_mode = 'SEEDED_DEMO'/);
  for (const customerSource of [intelligenceStore, quoteRoute, commerceStore]) {
    assert.doesNotMatch(customerSource, /market_feature_snapshots|market_predictions|market_model_promotion_events/);
  }
  assert.doesNotMatch(quoteRoute, /shadow-market|market-connectors/);
});

test("the live indicator boundary resolves sealed references and comparability proof instead of trusting caller ids", () => {
  const assessor = source("lib/shadow-market.ts");
  const comparability = source("lib/market-comparability.ts");
  assert.match(assessor, /referenceFeatureSnapshotId: string/);
  assert.match(assessor, /feature\.status = 'SEALED'/);
  assert.match(assessor, /feature\.product_id = \?/);
  assert.match(assessor, /resolveShadowComparableApproval/);
  assert.doesNotMatch(assessor, /export function evaluateResolvedShadowMarketOffer/);
  assert.match(comparability, /decision ids are deliberately derived inside one query/i);
});

test("distributor adapters terminate at raw-before-parse ingestion and contain no credentials", () => {
  const connectors = source("lib/market-connectors.ts");
  assert.match(connectors, /fetchAndIngestMarketEvidence/);
  assert.match(connectors, /MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED = false/);
  assert.match(connectors, /REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS = Object\.freeze/);
  assert.doesNotMatch(connectors, /apiKey\s*:|clientSecret\s*:|password\s*:|bearerToken\s*:/i);
  assert.doesNotMatch(connectors, /INSERT INTO retail_observations|INSERT INTO market_normalized_offers/i);
});

test("the private methodology names the before-tax limit and forbids commercial ranking", () => {
  const method = source("docs/market-standard-v0.1.md");
  assert.match(method, /US_AZ_DELIVERED_BEFORE_TAX_V1/);
  assert.match(method, /Tax is not represented/);
  assert.match(method, /Sponsorship, advertising, affiliate revenue, commission/i);
  assert.match(method, /market observation may shape the reference but can never create this call to action/i);
  assert.match(method, /Google Drive folder/);
  assert.match(method, /News articles and industry reports may become attributed contextual signals/i);
  assert.match(method, /Proposed commercial patterns begin as testable hypotheses/i);
  assert.match(method, /cannot place a purchase order/i);
  assert.match(method, /No customer release bridge exists/i);
});
