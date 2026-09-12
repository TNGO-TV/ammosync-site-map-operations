import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);

function source(path) {
  return readFileSync(new URL(path, root), "utf8");
}

function filesRecursively(path) {
  const output = [];
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const resolved = join(path, entry.name);
    if (entry.isDirectory()) output.push(...filesRecursively(resolved));
    else output.push(resolved);
  }
  return output;
}

test("owner capture authenticates before parsing and stores ciphertext only", () => {
  const route = source("app/api/operations/research-captures/route.ts");
  assert.ok(route.indexOf("await requireOwnerResearchMember()") < route.indexOf("request.formData()"));
  assert.ok(route.indexOf("requireSameOriginMultipart") < route.indexOf("request.formData()"));
  const review = source("lib/review.ts");
  assert.match(review, /CONTENT_LENGTH_REQUIRED/);
  assert.ok(review.indexOf("CONTENT_LENGTH_REQUIRED") < route.indexOf("request.formData()") || route.includes("requireSameOriginMultipart"));
  assert.match(route, /ciphertext\.fill\(0\)/);
  assert.doesNotMatch(route, /title|originalName|sourceHandle|analysisLane/);
  assert.ok(route.indexOf("resolveOwnerCaptureEvidenceStore") < route.indexOf("request.formData()"));

  const store = source("lib/owner-research-capture-store.ts");
  assert.match(store, /research\/console\/ciphertext\/sha256/);
  assert.match(store, /OWNER_RESEARCH_CAPTURE_CIPHERTEXT/);
  assert.doesNotMatch(store, /\.delete\s*\(/);
  assert.doesNotMatch(store, /originalName|mediaType|canonicalUri|manufacturer|sku/i);
});

test("capture storage uses only the Sites-managed native R2 binding", () => {
  const adapter = source("lib/owner-research-capture-evidence-store.ts");
  const configRoute = source("app/api/operations/research-captures/config/route.ts");
  const runtimeTypes = source("types/cloudflare-runtime.d.ts");
  const environment = source(".env.example");
  const hosting = JSON.parse(source(".openai/hosting.json"));

  assert.match(adapter, /RESEARCH_EVIDENCE/);
  assert.match(adapter, /research\/console\/ciphertext\/sha256/);
  assert.match(adapter, /putCreateOnly/);
  assert.match(adapter, /getBounded/);
  assert.match(adapter, /etagDoesNotMatch:\s*"\*"/);
  assert.match(adapter, /etagMatches/);
  assert.match(adapter, /sha256:\s*digest/);
  assert.match(adapter, /#bucket\.put/);
  assert.match(adapter, /#bucket\.head/);
  assert.match(adapter, /#bucket\.get/);
  assert.doesNotMatch(adapter, /aws4fetch|AwsClient|cloudflarestorage\.com|\.delete\s*\(|\.list\s*\(|presign|R2_ENDPOINT|R2_BUCKET|R2_ACCOUNT_ID/i);
  assert.match(configRoute, /resolveOwnerCaptureEvidenceStore\(environment\)/);
  assert.match(runtimeTypes, /RESEARCH_EVIDENCE\?:\s*R2Bucket/);
  assert.doesNotMatch(environment, /OWNER_RESEARCH_CAPTURE_R2_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY)\s*=/);
  assert.equal(hosting.r2, "RESEARCH_EVIDENCE");
});

test("the browser envelope grants no rights, publication, commerce or procurement authority", () => {
  const cryptoSource = source("lib/owner-research-capture-crypto.ts");
  for (const authority of [
    "grantsRights",
    "authorizesModelUse",
    "authorizesCustomerPublication",
    "authorizesCommerceWrites",
    "authorizesProcurement",
  ]) {
    assert.match(cryptoSource, new RegExp(`${authority}: false`));
  }
  assert.match(cryptoSource, /analysisLane === "STRUCTURED_PRICE" \|\| analysisLane === "CONTEXTUAL_NEWS"/);
  assert.match(cryptoSource, /\["RETAIN_RAW"\]/);
  assert.doesNotMatch(cryptoSource, /PRIVATE_KEY|privateJwk|decrypt/);
});

test("capture APIs have no customer, money, inventory or execution dependency", () => {
  const apiRoot = fileURLToPath(new URL("app/api/operations/research-captures/", root));
  const captureFiles = filesRecursively(apiRoot).filter((path) => path.endsWith(".ts"));
  const combined = captureFiles.map((path) => readFileSync(path, "utf8")).join("\n");
  assert.doesNotMatch(combined, /commerce-store|commerce_orders|commerce_quotes|member_balances|inventory_balances|procurement|WorkingModel/);
  assert.match(combined, /verifyCaptureBridgeRequest/);
  assert.match(combined, /requireOwnerResearchMember/);
});

test("bridge requests are HMAC bound, replay-ledgered and dispatcher bypass values stay out of source", () => {
  const auth = source("lib/owner-research-capture-bridge-auth.ts");
  assert.match(auth, /ammosync-owner-capture-bridge-request-v1/);
  assert.match(auth, /market_research_capture_bridge_nonces/);
  assert.match(auth, /BRIDGE_REQUEST_REPLAYED/);
  assert.match(auth, /constantTimeEqual/);
  const trackedSurface = [
    auth,
    source(".env.example"),
    source("lib/owner-research-capture-config.ts"),
  ].join("\n");
  assert.doesNotMatch(trackedSurface, /OAI-Sites-Authorization\s*:\s*Bearer\s+[A-Za-z0-9_-]{12,}/);
  assert.doesNotMatch(trackedSurface, /BEGIN (RSA )?PRIVATE KEY/);
});

test("owner capture mutations stay paused until the cloud engine is explicitly enabled", () => {
  const worker = source("worker/index.ts");
  const environment = source(".env.example");
  assert.match(worker, /AMMOSYNC_OWNER_CAPTURE_CLOUD_ENGINE_ENABLED/);
  assert.match(worker, /OWNER_CAPTURE_CLOUD_ENGINE_REQUIRED/);
  assert.match(worker, /ownerCaptureBridgeRequest\s*\|\|\s*ownerCaptureSubmission/);
  assert.match(environment, /AMMOSYNC_OWNER_CAPTURE_CLOUD_ENGINE_ENABLED=/);
  assert.doesNotMatch(environment, /AMMOSYNC_OWNER_CAPTURE_CLOUD_ENGINE_ENABLED=ENABLED/);
});

test("browser retries retain one sealed submission until a strict receipt is verified", () => {
  const component = source("app/quick-research-capture.tsx");
  const client = source("lib/owner-research-capture-client.ts");
  const contract = source("lib/owner-research-capture-contract.ts");
  assert.match(component, /pendingCapture/);
  assert.match(component, /pending\.draftIdentity !== draftIdentity/);
  const postIndex = component.indexOf("postEncryptedOwnerCapture(sealed)");
  assert.ok(postIndex >= 0 && postIndex < component.indexOf("pendingCapture.current = null", postIndex));
  assert.match(client, /parseOwnerCaptureReceipt\(value, sealed\.manifest\.submissionId\)/);
  assert.match(contract, /receipt\.schema !== OWNER_CAPTURE_RECEIPT_SCHEMA/);
  assert.match(contract, /receipt\.submissionId !== expectedSubmissionId/);
  assert.match(contract, /OWNER_CAPTURE_HEX_64/);
});

test("receipt rotations and authenticated bridge business errors remain fail closed", () => {
  const store = source("lib/owner-research-capture-store.ts");
  const bridgeStore = source("lib/owner-research-capture-bridge-store.ts");
  const auth = source("lib/owner-research-capture-bridge-auth.ts");
  const routes = filesRecursively(fileURLToPath(new URL("app/api/operations/research-captures/bridge/", root)))
    .filter((path) => path.endsWith("route.ts"))
    .map((path) => readFileSync(path, "utf8"));
  assert.match(store, /queueReceiptKeyId: input\.queueReceiptKeyId/);
  assert.match(bridgeStore, /bridgeReceiptHmacSecrets\.get\(row\.queueReceiptKeyId\)/);
  assert.match(bridgeStore, /BRIDGE_QUEUE_RECEIPT_KEY_UNKNOWN/);
  assert.match(auth, /ammosync-owner-capture-bridge-error-v1/);
  for (const route of routes) assert.match(route, /signedCaptureBridgeError/);
});

test("owner inbox refreshes visibly and keeps failures separate from owner review", () => {
  const component = source("app/quick-research-capture.tsx");
  const store = source("lib/owner-research-capture-store.ts");
  assert.match(component, /setInterval/);
  assert.match(component, /document\.visibilityState === "visible"/);
  assert.match(component, /queue\.counts\.issue/);
  assert.match(component, /queue\.counts\.needsYou/);
  assert.match(component, /run processing again from the owner computer/);
  assert.match(store, /OWNER_CAPTURE_LEASE_SECONDS = 300/);
  assert.match(store, /else if \(status === "NEEDS_YOU"\) counts\.needsYou/);
  assert.match(store, /else counts\.issue/);
});

test("Market Lab UI and API require the exact owner while the machine bridge stays narrowly routed", () => {
  const marketLabRoute = source("app/api/operations/market-lab/route.ts");
  const workingModel = source("app/working-model.tsx");
  const worker = source("worker/index.ts");
  const bridgeStore = source("lib/owner-research-capture-bridge-store.ts");

  assert.match(marketLabRoute, /requireOwnerResearchMember/);
  assert.doesNotMatch(marketLabRoute, /requireOperationsMember/);
  assert.match(workingModel, /isPublicPreviewOwnerEmail\(reviewer\.email\)/);
  assert.match(
    workingModel,
    /ownerResearchEnabled \? \([\s\S]{0,200}<ShadowMarketLab \/>[\s\S]{0,100}\) : null/,
  );
  assert.match(worker, /publicPreviewRestriction && !ownerCaptureBridgeRequest/);
  assert.match(bridgeStore, /readStoredAcknowledgement/);
  const acknowledgementSource = bridgeStore.slice(
    bridgeStore.indexOf("export async function acknowledgeOwnerCapture"),
    bridgeStore.indexOf("export async function readLeasedOwnerCaptureCiphertext"),
  );
  assert.doesNotMatch(acknowledgementSource, /event\.occurred_at > \? -/);
});
