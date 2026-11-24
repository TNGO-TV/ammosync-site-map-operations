import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("workflow execution has a scheduled surface and no public control API", () => {
  const workerSource = readFileSync(new URL("worker/index.ts", root), "utf8");
  assert.match(workerSource, /scheduled\s*\(/);
  assert.match(workerSource, /ctx\.waitUntil\(/);
  assert.match(workerSource, /runWorkflowMaintenance\(env\.DB,\s*\{[\s\S]*environment:/);
  assert.match(workerSource, /environment:\s*env/);

  const apiEntries = readdirSync(new URL("app/api/", root), {
    recursive: true,
    withFileTypes: true,
  });
  const routeEntries = apiEntries
    .filter((entry) => entry.isFile() && entry.name === "route.ts")
    .map((entry) => `${entry.parentPath}/${entry.name}`);
  const routePaths = routeEntries.map((path) => path.toLowerCase());
  const ownerCaptureBridgeRoutes = [
    "/api/operations/research-captures/bridge/lease/route.ts",
    "/api/operations/research-captures/bridge/ack/route.ts",
    "/api/operations/research-captures/bridge/submissions/[submissionid]/ciphertext/route.ts",
    "/api/dealer-map/claim/route.ts",
    "/api/orders/stripe/complete/route.ts",
  ];
  const forbiddenSegments = /\/(workflow|workflows|workflow-commands|command|commands|worker|workers|claim|complete|dispatch|outcome|result|tick|lease|reap)(\/|$)/;
  assert.equal(
    routePaths
      .filter((path) => !ownerCaptureBridgeRoutes.some((route) => path.endsWith(route)))
      .some((path) => forbiddenSegments.test(path)),
    false,
  );
  const workerControls = /\b(claimWorkflowCommand|renewWorkflowCommandLease|markWorkflowCommandDispatched|releaseUndispatchedClaim|workflowOutcomeStatements|applyWorkflowOutcome|reapExpiredWorkflowLeases)\b/;
  const directCommandMutation = /\b(UPDATE\s+workflow_commands|DELETE\s+FROM\s+workflow_commands)\b/i;
  for (const routePath of routeEntries) {
    const source = readFileSync(routePath, "utf8");
    assert.doesNotMatch(source, /runWorkflowMaintenance/);
    assert.doesNotMatch(source, workerControls);
    assert.doesNotMatch(source, directCommandMutation);
  }
});

test("workflow runtime acknowledges durable webhooks without blocking on projection", () => {
  const route = readFileSync(
    new URL("app/api/integrations/webhooks/[providerKey]/route.ts", root),
    "utf8",
  );
  const runner = readFileSync(new URL("lib/workflow-runner.ts", root), "utf8");
  const registeredBatch = runner.match(/processRegisteredWorkflowBatch\(\{([\s\S]*?)\}\)/);

  assert.match(route, /import \{ waitUntil \} from "cloudflare:workers"/);
  assert.match(route, /const MAX_WEBHOOK_BODY_BYTES = 2 \* 1024 \* 1024/);
  assert.match(route, /waitUntil\(\s*drainVerifiedWebhookDeliveries/);
  assert.doesNotMatch(route, /await\s+request\.arrayBuffer\(\)/);
  assert.doesNotMatch(route, /await\s+drainVerifiedWebhookDeliveries/);
  assert.ok(registeredBatch, "registered workflow batch call must remain present");
  assert.doesNotMatch(registeredBatch[1], /\bnow\b/);
});
