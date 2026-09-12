import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { classifyWorkflowStatus } from "../lib/workflow-status.ts";

const pending = {
  commandType: "PAYMENT_AUTHORIZE",
  commandStatus: "PENDING",
  currentState: "PAYMENT_AUTHORIZATION_PENDING",
  lastErrorCode: null,
  updatedAt: 1000,
};

test("workflow presentation never infers completion from an unresolved or mismatched domain row", () => {
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "ORDER",
    domainStatus: "PAYMENT_AUTHORIZATION_PENDING",
    runtimeMode: "PILOT",
    workflow: pending,
  }), { nextAction: "WAIT", terminal: false });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "EXCHANGE_TRADE",
    domainStatus: "ALLOCATED",
    runtimeMode: "PILOT",
    workflow: pending,
  }), { nextAction: "OPERATIONS", terminal: true });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "EXCHANGE_TRADE",
    domainStatus: "PROCESSING",
    runtimeMode: "PILOT",
    workflow: { ...pending, commandStatus: "RECONCILIATION_REQUIRED" },
  }), { nextAction: "OPERATIONS", terminal: true });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "ORDER",
    domainStatus: "AUTHORIZED",
    runtimeMode: "PILOT",
    workflow: {
      ...pending,
      commandStatus: "SUCCEEDED",
      currentState: "AUTHORIZED",
    },
  }), { nextAction: "CAPTURE", terminal: true });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "EXCHANGE_TRADE",
    domainStatus: "ALLOCATED",
    runtimeMode: "PILOT",
    workflow: {
      ...pending,
      commandStatus: "SUCCEEDED",
      currentState: "PAYMENT_AUTHORIZED",
    },
  }), { nextAction: "NONE", terminal: true });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "EXCHANGE_TRADE",
    domainStatus: "ALLOCATED",
    runtimeMode: "PILOT",
    workflow: {
      ...pending,
      commandStatus: "REJECTED",
      currentState: "PAYMENT_AUTHORIZATION_REJECTED",
    },
  }), { nextAction: "OPERATIONS", terminal: true });
  assert.deepEqual(classifyWorkflowStatus({
    workflowType: "ORDER",
    domainStatus: "AUTHORIZED",
    runtimeMode: "PILOT",
    workflow: null,
  }), { nextAction: "OPERATIONS", terminal: true });
});

test("owner status surfaces select by workflow sequence and expose only the safe DTO", () => {
  const helper = readFileSync(new URL("../lib/workflow-status.ts", import.meta.url), "utf8");
  const orderRoute = readFileSync(new URL("../app/api/orders/[orderId]/route.ts", import.meta.url), "utf8");
  const tradeRoute = readFileSync(new URL("../app/api/exchange/trades/[tradeId]/route.ts", import.meta.url), "utf8");
  assert.match(helper, /MAX\(event\.workflow_sequence\)/);
  assert.match(helper, /ORDER BY COALESCE\([\s\S]*workflow_sequence/);
  assert.doesNotMatch(helper, /payload_json|result_json|sensitive_input_ref|lease_token|provider_idempotency_key/);
  assert.match(orderRoute, /getOrderForMember\(orderId, member\.id\)/);
  assert.match(
    tradeRoute,
    /viewer\.account_type = 'CONSUMER'[\s\S]*t\.buyer_member_id = viewer\.member_id/,
  );
  assert.match(orderRoute, /cache-control": "private, no-store"/);
  assert.match(tradeRoute, /cache-control": "private, no-store"/);
});
