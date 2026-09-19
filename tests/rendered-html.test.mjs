import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("packages the AmmoSync intelligence, commerce, forecast and review experience", async () => {
  const server = await readFile(new URL("dist/server/index.js", root), "utf8");
  const clientAssets = new URL("dist/client/assets/", root);
  const clientFiles = (await readdir(clientAssets)).filter((name) => name.endsWith(".js"));
  const workingModelFile = clientFiles.find((name) => name.startsWith("working-model-"));
  assert.ok(workingModelFile, "working model client bundle was not emitted");
  const workingModel = (await Promise.all(clientFiles.map((name) => readFile(new URL(name, clientAssets), "utf8")))).join("\n");
  const serverAssets = new URL("dist/server/ssr/assets/", root);
  const publicDemoFile = (await readdir(serverAssets))
    .find((name) => name.startsWith("public-demo-experience-") && name.endsWith(".js"));
  assert.ok(publicDemoFile, "public demo server bundle was not emitted");
  const publicDemo = await readFile(new URL(publicDemoFile, serverAssets), "utf8");

  assert.match(server, /AmmoSync \| Buy Ammo Smarter\. Trade It Easier\./i);
  assert.match(
    server,
    /platform being built for fair ammunition pricing, verified supply, Community Buys/i,
  );
  assert.match(workingModel, /Functional test environment/i);
  assert.match(workingModel, /Norma USA pilot/i);
  assert.match(workingModel, /AI is never allowed to invent the evidence/i);
  assert.match(workingModel, /12-MONTH OBSERVATION LEDGER/i);
  assert.match(workingModel, /AmmoSync Market Outlook/i);
  assert.match(workingModel, /TC-E2E-001/i);
  assert.match(workingModel, /TC-E2E-002/i);
  assert.match(workingModel, /The Vault Exchange/i);
  assert.match(workingModel, /Vault Verified/i);
  assert.match(workingModel, /merchandise sale price/i);
  assert.match(workingModel, /Team review/i);
  assert.match(workingModel, /Hot Deals/i);
  assert.match(workingModel, /RangeSync/i);
  assert.match(workingModel, /Group Buy|Community Buy/i);
  assert.match(workingModel, /Bulk Batch/i);
  assert.match(workingModel, /boxes committed/i);
  assert.doesNotMatch(workingModel, /5 fulfilled/i);
  assert.match(workingModel, /AmmoSync Tested/i);
  assert.match(workingModel, /Norma Range & Training/i);
  assert.match(workingModel, /No PAN, CVV, pooled funds or real transaction/i);
  assert.match(workingModel, /owner-controlled operator role/i);
  assert.match(workingModel, /Shadow Market Lab/i);
  assert.match(workingModel, /Distributor API intake/i);
  assert.match(workingModel, /Commercial influence has no input/i);
  assert.match(workingModel, /CUSTOMER RELEASE LOCKED/i);
  assert.doesNotMatch(server, /codex-preview/i);
  assert.match(publicDemo, /var heroImage = \{[\s\S]{0,180}width: ammosync_home_hero_default\.width/);
  const renderedHero = publicDemo.match(/src: heroImage,[\s\S]{0,240}?sizes: "\(max-width: 1040px\) 90vw, 46vw"/)?.[0] ?? "";
  assert.match(renderedHero, /priority: true/);
  assert.doesNotMatch(renderedHero, /fill: true/);

  const reviewAuthorization = await readFile(new URL("lib/review.ts", root), "utf8");
  assert.match(reviewAuthorization, /PERMANENT_OPERATIONS_EMAILS/);
  assert.match(reviewAuthorization, /getOwnerUser/);
  assert.match(reviewAuthorization, /platform_user_id/);
  assert.match(reviewAuthorization, /AUTHENTICATION_REQUIRED/);
  assert.doesNotMatch(reviewAuthorization, /role = excluded\.role|SHARED_DEMO|TEAM_REVIEW_FULL_ACCESS_UNTIL/);

  const pageSource = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.match(pageSource, /getOwnerUser/);
  assert.match(pageSource, /requireOwnerUser/);
  assert.match(pageSource, /isPublicPreviewVisitor/);

  const commerceStore = await readFile(new URL("lib/commerce-store.ts", root), "utf8");
  assert.match(commerceStore, /ELSE 'Verified counterparty'/);
  assert.doesNotMatch(commerceStore, /seller_member_id AS sellerMemberId/);
  assert.doesNotMatch(commerceStore, /payment_reference AS paymentReference/);
  assert.match(commerceStore, /viewer\.account_type = 'CONSUMER'[\s\S]*t\.buyer_member_id = viewer\.member_id/);
  assert.match(commerceStore, /if \(purchasingAccount\.accountType === "CONSUMER"\) await ensureDemoAccount/);
  assert.match(commerceStore, /eligible: runtimeMode === "DEMO"/);

  const eligibility = await readFile(new URL("lib/eligibility.ts", root), "utf8");
  assert.match(eligibility, /HUMAN_LAUNCH_APPROVAL_REQUIRED/);
  assert.match(eligibility, /PROVIDER_LAYER_NOT_READY/);
  assert.match(eligibility, /eligibility_authorizations/);

  const exchangeTradesRoute = await readFile(new URL("app/api/exchange/trades/route.ts", root), "utf8");
  assert.match(exchangeTradesRoute, /c\.submitted_by_member_id = \?/);
  assert.match(exchangeTradesRoute, /assertSimulatedMoneyMovementAllowed/);

  const authorizeRoute = await readFile(new URL("app/api/orders/authorize/route.ts", root), "utf8");
  const captureRoute = await readFile(new URL("app/api/orders/\[orderId\]/capture/route.ts", root), "utf8");
  const cashReleaseRoute = await readFile(new URL("app/api/buybacks/\[buybackId\]/release/route.ts", root), "utf8");
  assert.match(authorizeRoute, /assertSimulatedMoneyMovementAllowed/);
  assert.match(captureRoute, /assertSimulatedMoneyMovementAllowed/);
  assert.match(cashReleaseRoute, /assertSimulatedMoneyMovementAllowed/);

  const readinessRoute = await readFile(new URL("app/api/operations/launch-readiness/route.ts", root), "utf8");
  assert.match(readinessRoute, /14 consecutive clean daily closes/i);
  assert.match(readinessRoute, /PROVIDER_CLOSE_ATTESTATION/);
  assert.match(readinessRoute, /providerAttestedConsecutiveCleanCloseCount/);
  assert.match(readinessRoute, /providerCloseAttestationImplemented/);
  assert.match(readinessRoute, /OUTBOX_PUBLISHER/);
  assert.match(readinessRoute, /integration\.outboxPublisherRegistered/);
  assert.match(readinessRoute, /OUTBOX_LEDGER_INTEGRITY/);
  assert.match(readinessRoute, /outboxPayloadHashMismatchCount/);
  assert.match(readinessRoute, /outboxAttemptChainAnomalyCount/);
  assert.match(readinessRoute, /webhookIntegrityExceptionCount/);
  assert.match(readinessRoute, /externalWritesFailClosed: true/);

  const dailyCloseRoute = await readFile(new URL("app/api/operations/daily-close/route.ts", root), "utf8");
  assert.match(dailyCloseRoute, /workflowHealth\.unresolvedOutboxCount/);
  assert.match(dailyCloseRoute, /workflowHealth\.outboxIntegrityExceptionCount/);
  assert.match(dailyCloseRoute, /workflowHealth\.webhookIntegrityExceptionCount/);

  const socialCard = await stat(new URL("dist/client/og-v2.png", root));
  assert.ok(socialCard.size > 10_000, "social preview card was not packaged");

  const homepageHero = await stat(new URL("dist/client/ammosync-home-hero.png", root));
  assert.ok(homepageHero.size > 10_000, "consumer homepage hero was not packaged");

  const brandMark = await stat(new URL("dist/client/ammosync-mark.svg", root));
  assert.ok(brandMark.size > 300, "the proportion-locked AmmoSync mark was not packaged");
  const brandMarkSvg = await readFile(new URL("dist/client/ammosync-mark.svg", root), "utf8");
  assert.match(brandMarkSvg, /viewBox="-8 -8 316 316"/i);
  assert.match(brandMarkSvg, /complete continuous AmmoSync A-loop/i);
  assert.match(brandMarkSvg, /fill="#E7A700"/i);
  assert.doesNotMatch(brandMarkSvg, /M8\.5 52\.5V27/i);

  const migrations = await readdir(new URL("dist/.openai/drizzle/", root));
  const sqlMigrations = migrations.filter((name) => name.endsWith(".sql"));
  assert.ok(
    sqlMigrations.length >= 5,
    "the complete D1 migration chain was not packaged",
  );
});
