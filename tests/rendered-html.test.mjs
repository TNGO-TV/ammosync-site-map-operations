import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("packages the AmmoSync intelligence, commerce, forecast and review experience", async () => {
  const server = await readFile(new URL("dist/server/index.js", root), "utf8");
  const clientAssets = new URL("dist/client/assets/", root);
  const clientFiles = (await readdir(clientAssets)).filter((name) => name.endsWith(".js"));
  const serverAssets = new URL("dist/server/ssr/assets/", root);
  const serverFiles = (await readdir(serverAssets)).filter((name) => name.endsWith(".js"));

  for (const desk of ["buy-desk", "customer-dashboard", "trade-desk", "signals-desk"]) {
    assert.ok(clientFiles.some((name) => name.startsWith(`${desk}-`)), `${desk} client bundle was not emitted`);
    assert.ok(serverFiles.some((name) => name.startsWith(`${desk}-`)), `${desk} server bundle was not emitted`);
  }

  assert.match(server, /AmmoSync \| Scoop yours\. Build your Stack\./i);
  assert.match(
    server,
    /Scoop yours\. Build your Stack\. Float it, pick it up, or sell it back\./i,
  );
  assert.match(server, /Release a Flare/);
  assert.match(server, /Build your Stack/);
  assert.match(server, /ammosync-home-hero/);
  assert.doesNotMatch(server, /Buy Ammo Smarter/);
  assert.doesNotMatch(server, /codex-preview/i);
  assert.doesNotMatch(clientFiles.join("\n"), /working-model-/);
  assert.doesNotMatch(serverFiles.join("\n"), /public-demo-experience-/);

  const reviewAuthorization = await readFile(new URL("lib/review.ts", root), "utf8");
  assert.match(reviewAuthorization, /PERMANENT_OPERATIONS_EMAILS/);
  assert.match(reviewAuthorization, /getOwnerUser/);
  assert.match(reviewAuthorization, /platform_user_id/);
  assert.match(reviewAuthorization, /AUTHENTICATION_REQUIRED/);
  assert.doesNotMatch(reviewAuthorization, /role = excluded\.role|SHARED_DEMO|TEAM_REVIEW_FULL_ACCESS_UNTIL/);

  const pageSource = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.match(pageSource, /portalEntryPathForHost/);
  assert.match(pageSource, /MarketingLanding/);
  assert.doesNotMatch(pageSource, /WorkingModel|PublicDemoExperience/);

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

  const homepageHeroWebp = await stat(new URL("dist/client/ammosync-home-hero.webp", root));
  assert.ok(homepageHeroWebp.size > 5_000 && homepageHeroWebp.size < 80_000, "compressed WebP homepage hero was not packaged");
  const homepageHeroJpg = await stat(new URL("dist/client/ammosync-home-hero.jpg", root));
  assert.ok(homepageHeroJpg.size > 10_000 && homepageHeroJpg.size < 160_000, "JPEG homepage hero fallback was not packaged");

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
