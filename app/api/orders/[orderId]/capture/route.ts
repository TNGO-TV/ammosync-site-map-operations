import { getD1 } from "@/db";
import { accountCreditReference, isUuid, paymentReference, WAREHOUSE_CODE } from "@/lib/commerce";
import { getOrderForMember } from "@/lib/commerce-store";
import {
  custodyAccountId,
  custodyAccountStatement,
  prepareLotTransferStatements,
  type CustodyAccountSpec,
} from "@/lib/custody-ledger";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode, type RuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";
import { prepareWorkflowCommand, workflowEnqueueStatements } from "@/lib/workflow-commands";
import { getLatestWorkflowStatus } from "@/lib/workflow-status";
import { requirePurchasingAccount } from "@/lib/commerce-audience";

type OrderForCapture = {
  id: string;
  memberId: string;
  purchasingAccountId: string | null;
  audience: "CONSUMER" | "DEALER" | null;
  productId: string;
  merchantId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  amountCents: number;
  paymentMethod: "PAYMENTCO" | "AMMOSYNC_CREDIT";
  runtimeMode: RuntimeMode;
  businessDate: string;
  paymentAuthorizationRef: string | null;
  paymentAuthorizationExpiresAt: number | null;
  status: string;
  manufacturer: string;
  mpn: string;
};

export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { orderId } = await context.params;
    if (!isUuid(orderId)) throw new ReviewHttpError(400, "INVALID_ORDER", "Select a valid order.");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (!purchasingAccount.accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");

    const environment = getServerEnvironment();
    const runtimeMode = resolveRuntimeMode(environment);
    const db = getD1();
    const order = await db.prepare(`
      SELECT o.id, o.member_id AS memberId, q.purchasing_account_id AS purchasingAccountId,
        q.audience, o.product_id AS productId, o.merchant_id AS merchantId,
        o.quantity, o.fulfillment, o.amount_cents AS amountCents,
        o.payment_method AS paymentMethod, o.runtime_mode AS runtimeMode,
        o.business_date AS businessDate,
        o.payment_authorization_ref AS paymentAuthorizationRef,
        o.payment_authorization_expires_at AS paymentAuthorizationExpiresAt,
        o.status,
        p.manufacturer, p.mpn
      FROM commerce_orders o
      JOIN commerce_quotes q ON q.id = o.quote_id
      JOIN products p ON p.id = o.product_id
      WHERE o.id = ? AND o.member_id = ?
        AND ((q.purchasing_account_id = ? AND q.audience = ?)
          OR (? = 'CONSUMER' AND q.purchasing_account_id IS NULL AND q.audience IS NULL))
      LIMIT 1
    `).bind(
      orderId,
      member.id,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountType,
    ).first<OrderForCapture>();
    if (!order) throw new ReviewHttpError(404, "ORDER_NOT_FOUND", "The order was not found.");
    if (purchasingAccount.accountType === "DEALER" && order.fulfillment === "STORAGE") {
      throw new ReviewHttpError(409, "DEALER_STORAGE_NOT_ENABLED", "Dealer storage requires a separate dealer custody ledger and is not enabled in this build.");
    }
    if (purchasingAccount.accountType === "DEALER" && order.paymentMethod !== "PAYMENTCO") {
      throw new ReviewHttpError(409, "DEALER_CREDIT_NOT_ENABLED", "Dealer orders require the external payment rail while a separate dealer ledger is being integrated.");
    }
    if (order.runtimeMode !== runtimeMode) {
      throw new ReviewHttpError(409, "RUNTIME_MODE_MISMATCH", "This order belongs to a different runtime mode and cannot be advanced here.");
    }
    if (order.runtimeMode === "DEMO" && order.paymentMethod === "PAYMENTCO") {
      assertSimulatedMoneyMovementAllowed(environment);
    }
    if (order.status === "ALLOCATED" || order.status === "PICKUP_RESERVED") {
      return jsonResponse({ order: await getOrderForMember(order.id, member.id), simulation: order.runtimeMode === "DEMO" }, {
        headers: { "idempotent-replayed": "true", "x-request-id": requestId },
      });
    }
    if (
      order.status !== "AUTHORIZED"
      && !(order.runtimeMode !== "DEMO" && order.status === "WAREHOUSE_HOLD_PENDING")
    ) {
      throw new ReviewHttpError(409, "ORDER_NOT_CAPTURABLE", "This order cannot be captured in its current state.");
    }

    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: order.fulfillment === "PICKUP" ? ["PURCHASE", "TAKE_POSSESSION"] : ["PURCHASE"],
      productId: order.productId,
      entityType: "order",
      entityId: order.id,
      requestId,
      actionKeyPrefix: `order:${order.id}:capture`,
    });

    if (order.runtimeMode !== "DEMO") {
      return await enqueueWarehouseHold({
        db,
        order,
        memberId: member.id,
        purchasingAccountId: purchasingAccount.accountId,
        clientRequestId: String(payload.clientRequestId),
        requestId,
        authorizationStatements: eligibilityAuthorizationStatements(db, authorization),
      });
    }

    const allocationId = crypto.randomUUID();
    const movementId = crypto.randomUUID();
    const captureEventId = crypto.randomUUID();
    const captureRef = order.paymentMethod === "AMMOSYNC_CREDIT"
      ? accountCreditReference("cap", order.id)
      : paymentReference("cap", order.id);
    const finalStatus = order.fulfillment === "STORAGE" ? "ALLOCATED" : "PICKUP_RESERVED";
    const allocationState = order.fulfillment === "STORAGE" ? "ALLOCATED" : "RESERVED";
    const category = order.fulfillment === "STORAGE" ? "CUSTODY" : "PICKUP";
    const detail = `${order.quantity} sealed boxes · ${order.manufacturer} ${order.mpn}`;
    const destinationAccount: CustodyAccountSpec = order.fulfillment === "STORAGE"
      ? {
          id: custodyAccountId.memberAvailable(member.id),
          accountType: "MEMBER_AVAILABLE",
          warehouseCode: WAREHOUSE_CODE,
          memberId: member.id,
        }
      : {
          id: custodyAccountId.pickupReserved(order.id),
          accountType: "PICKUP_RESERVED",
          warehouseCode: WAREHOUSE_CODE,
          memberId: member.id,
          entityType: "order",
          entityId: order.id,
        };
    const allocationGuard = { table: "order_allocations" as const, id: allocationId };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.merchantAvailable(order.merchantId),
      toAccountId: destinationAccount.id,
      productId: order.productId,
      quantity: Number(order.quantity),
      receivedCost: Number(order.amountCents),
      correlationType: order.fulfillment === "STORAGE" ? "ORDER_STORAGE" : "ORDER_PICKUP",
      correlationId: order.id,
      dedupePrefix: `order:${order.id}:lot-allocation`,
      requestId,
      actorMemberId: member.id,
      guard: allocationGuard,
      verifiedOnly: order.fulfillment === "STORAGE",
    });

    const statements: D1PreparedStatement[] = [
      ...eligibilityAuthorizationStatements(db, authorization),
      db.prepare(`
        INSERT INTO order_allocations (id, order_id, member_id, product_id, quantity, allocation_type, warehouse_code, state)
        SELECT ?, o.id, o.member_id, o.product_id, o.quantity, o.fulfillment, ?, ?
        FROM commerce_orders o
        JOIN inventory_balances ib ON ib.product_id = o.product_id AND ib.merchant_id = o.merchant_id
        WHERE o.id = ? AND o.member_id = ? AND o.status = 'AUTHORIZED' AND ib.available_boxes >= o.quantity
          AND (
            o.payment_method = 'PAYMENTCO'
            OR EXISTS (
              SELECT 1 FROM member_balances mb
              WHERE mb.member_id = o.member_id
                AND mb.store_credit_available_cents >= o.amount_cents
            )
        )
      `).bind(allocationId, WAREHOUSE_CODE, allocationState, order.id, member.id),
      custodyAccountStatement(db, destinationAccount, allocationGuard),
      ...lotTransfer.statements,
      db.prepare(`
        UPDATE inventory_balances
        SET available_boxes = available_boxes - ?, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ? AND merchant_id = ?
          AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(Number(order.quantity), order.productId, order.merchantId, allocationId),
    ];

    if (order.fulfillment === "STORAGE") {
      statements.push(
        db.prepare(`
          INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at)
          SELECT ?, ?, ?, ?, 'AVAILABLE', CURRENT_TIMESTAMP
          WHERE EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
          ON CONFLICT(member_id, product_id) DO UPDATE SET
            sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
            total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
            status = 'AVAILABLE',
            updated_at = CURRENT_TIMESTAMP
        `).bind(member.id, order.productId, Number(order.quantity), Number(order.amountCents), allocationId),
        db.prepare(`
          INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
          SELECT ?, ?, ?, ?, 'PURCHASE_ALLOCATION', ?, ?
          WHERE EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
        `).bind(movementId, member.id, order.productId, order.id, Number(order.quantity), WAREHOUSE_CODE, allocationId),
      );
    }

    statements.push(
      db.prepare(`
        INSERT INTO value_ledger_entries (
          id, member_id, buyback_id, settlement_id, order_id, dedupe_key,
          entry_type, bucket, amount_delta_cents
        )
        SELECT ?, member_id, NULL, NULL, id, ?, 'PURCHASE_DEBIT',
          'STORE_CREDIT_AVAILABLE', -amount_cents
        FROM commerce_orders
        WHERE id = ? AND payment_method = 'AMMOSYNC_CREDIT'
          AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(crypto.randomUUID(), `order-credit-debit:${order.id}`, order.id, allocationId),
      db.prepare(`
        UPDATE member_balances
        SET store_credit_available_cents = store_credit_available_cents - ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND store_credit_available_cents >= ?
          AND EXISTS (
            SELECT 1 FROM commerce_orders
            WHERE id = ? AND payment_method = 'AMMOSYNC_CREDIT'
          )
          AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(Number(order.amountCents), member.id, Number(order.amountCents), order.id, allocationId),
      db.prepare(`
        INSERT INTO payment_events (id, order_id, member_id, merchant_id, event_type, amount_cents, provider, provider_reference)
        SELECT ?, id, member_id, merchant_id, 'CAPTURED', amount_cents,
          CASE WHEN payment_method = 'AMMOSYNC_CREDIT' THEN 'AMMOSYNC_CREDIT' ELSE 'SIMULATION' END, ?
        FROM commerce_orders
        WHERE id = ? AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(captureEventId, captureRef, order.id, allocationId),
      db.prepare(`
        UPDATE commerce_orders
        SET status = ?, payment_capture_ref = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'AUTHORIZED'
          AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(finalStatus, captureRef, order.id, allocationId),
      db.prepare(`
        INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
        SELECT ?, member_id, ?, ?, ?, ?, 'order', id
        FROM commerce_orders
        WHERE id = ? AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(crypto.randomUUID(), `order-capture:${order.id}`, category, detail, finalStatus === "ALLOCATED" ? "Captured · allocated" : "Captured · reserved", order.id, allocationId),
      db.prepare(`
        INSERT INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        )
        SELECT ?, ?, 'order', id, 'ORDER_CAPTURED', ?
        FROM commerce_orders
        WHERE id = ? AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(
        crypto.randomUUID(),
        `order:${order.id}:captured`,
        JSON.stringify({ orderId: order.id, amountCents: order.amountCents, fulfillment: order.fulfillment }),
        order.id,
        allocationId,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT ?, ?, member_id, 'MEMBER', 'ORDER_CAPTURED',
          'order', id, 'SUCCEEDED', ?
        FROM commerce_orders
        WHERE id = ? AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ?)
      `).bind(
        crypto.randomUUID(),
        requestId,
        JSON.stringify({ allocationState, warehouseCode: WAREHOUSE_CODE }),
        order.id,
        allocationId,
      ),
    );

    await db.batch(statements);
    const captured = await getOrderForMember(order.id, member.id) as { status?: string } | null;
    if (!captured || captured.status === "AUTHORIZED") {
      if (order.paymentMethod === "AMMOSYNC_CREDIT") {
        const balance = await db.prepare(`
          SELECT store_credit_available_cents AS availableCents
          FROM member_balances WHERE member_id = ? LIMIT 1
        `).bind(member.id).first<{ availableCents: number }>();
        if (Number(balance?.availableCents ?? 0) < Number(order.amountCents)) {
          throw new ReviewHttpError(409, "INSUFFICIENT_AMMOSYNC_CREDIT", "Available AmmoSync Credit changed before capture. No inventory or wallet value moved.");
        }
      }
      throw new ReviewHttpError(409, "INVENTORY_CHANGED", "Inventory changed before capture. No payment or allocation was completed.");
    }
    return jsonResponse({ order: captured, simulation: true }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function enqueueWarehouseHold(input: {
  db: D1Database;
  order: OrderForCapture;
  memberId: string;
  purchasingAccountId: string;
  clientRequestId: string;
  requestId: string;
  authorizationStatements: D1PreparedStatement[];
}) {
  if (input.order.paymentMethod !== "PAYMENTCO") {
    throw new ReviewHttpError(409, "PAYMENT_RAIL_MISMATCH", "External orders must use the configured payment rail.");
  }
  const existingRequest = await input.db.prepare(`
    SELECT id, aggregate_id AS aggregateId, command_type AS commandType,
      runtime_mode AS runtimeMode
    FROM workflow_commands
    WHERE actor_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{
    id: string;
    aggregateId: string;
    commandType: string;
    runtimeMode: RuntimeMode;
  }>();
  if (existingRequest) {
    if (
      existingRequest.aggregateId !== input.order.id
      || existingRequest.commandType !== "WAREHOUSE_HOLD_CREATE"
      || existingRequest.runtimeMode !== input.order.runtimeMode
    ) {
      throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID already belongs to another workflow action.");
    }
    return await warehouseHoldResponse({ ...input, replayed: true });
  }
  const existingHold = await input.db.prepare(`
    SELECT id FROM workflow_commands
    WHERE workflow_type = 'ORDER' AND aggregate_id = ?
      AND actor_member_id = ? AND command_type = 'WAREHOUSE_HOLD_CREATE'
      AND dedupe_key = ? AND runtime_mode = ?
    LIMIT 1
  `).bind(
    input.order.id,
    input.memberId,
    `order:${input.order.id}:warehouse-hold:v1`,
    input.order.runtimeMode,
  ).first<{ id: string }>();
  if (existingHold) {
    return await warehouseHoldResponse({ ...input, replayed: true });
  }
  if (input.order.status !== "AUTHORIZED") {
    throw new ReviewHttpError(409, "ORDER_NOT_CAPTURABLE", "This order cannot request a warehouse hold in its current state.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (
    !input.order.paymentAuthorizationRef
    || !Number.isInteger(input.order.paymentAuthorizationExpiresAt)
    || Number(input.order.paymentAuthorizationExpiresAt) <= now
  ) {
    throw new ReviewHttpError(409, "AUTHORIZATION_EXPIRED", "The payment authorization is missing or expired. The order remains in exact-lot escrow.");
  }
  const context = await input.db.prepare(`
    SELECT allocation.id AS allocationId, allocation.state AS allocationState,
      allocation.warehouse_code AS warehouseCode, escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      authorization.id AS authorizationCommandId,
      authorization.provider_reference AS authorizationReference,
      (SELECT event.to_state FROM workflow_state_events event
        WHERE event.workflow_type = 'ORDER' AND event.aggregate_id = orders.id
        ORDER BY event.workflow_sequence DESC LIMIT 1) AS currentWorkflowState
    FROM commerce_orders orders
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
      AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
      AND escrow.warehouse_code = allocation.warehouse_code
    JOIN workflow_commands authorization
      ON authorization.workflow_type = 'ORDER'
      AND authorization.aggregate_id = orders.id
      AND authorization.command_type = 'PAYMENT_AUTHORIZE'
      AND authorization.status = 'SUCCEEDED'
    WHERE orders.id = ?
    ORDER BY authorization.completed_at DESC LIMIT 1
  `).bind(input.order.id).first<{
    allocationId: string;
    allocationState: string;
    warehouseCode: string;
    escrowAccountId: string;
    escrowBoxes: number;
    authorizationCommandId: string;
    authorizationReference: string;
    currentWorkflowState: string;
  }>();
  if (
    !context
    || context.allocationState !== "ESCROWED"
    || Number(context.escrowBoxes) !== Number(input.order.quantity)
    || context.authorizationReference !== input.order.paymentAuthorizationRef
    || context.currentWorkflowState !== "AUTHORIZED"
  ) {
    throw new ReviewHttpError(409, "ORDER_WORKFLOW_MISMATCH", "Authorization, workflow, and exact-lot escrow evidence do not agree.");
  }
  const command = await prepareWorkflowCommand({
    workflowType: "ORDER",
    aggregateId: input.order.id,
    actorMemberId: input.memberId,
    clientRequestId: input.clientRequestId,
    requestId: input.requestId,
    runtimeMode: input.order.runtimeMode,
    businessDate: input.order.businessDate,
    dedupeKey: `order:${input.order.id}:warehouse-hold:v1`,
    predecessorCommandId: context.authorizationCommandId,
    commandType: "WAREHOUSE_HOLD_CREATE",
    payload: {
      orderId: input.order.id,
      productId: input.order.productId,
      warehouseCode: context.warehouseCode,
      escrowAccountId: context.escrowAccountId,
      quantity: Number(input.order.quantity),
    },
    fromState: "AUTHORIZED",
    expectedState: "WAREHOUSE_HOLD_PENDING",
    successState: "WAREHOUSE_HELD",
    rejectionState: "VOID_REQUIRED",
    requestSource: "MEMBER",
    requestActorMemberId: input.memberId,
    requestReasonCode: "WAREHOUSE_HOLD_REQUESTED",
    requestDetail: {
      allocationId: context.allocationId,
      warehouseCode: context.warehouseCode,
    },
  });
  try {
    await input.db.batch([
      ...input.authorizationStatements,
      ...workflowEnqueueStatements(input.db, command),
      input.db.prepare(`
        UPDATE commerce_orders
        SET status = 'WAREHOUSE_HOLD_PENDING', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'AUTHORIZED'
          AND EXISTS (
            SELECT 1 FROM workflow_commands queued
            JOIN workflow_state_events event ON event.command_id = queued.id
              AND event.event_type = 'COMMAND_REQUESTED'
            WHERE queued.id = ? AND queued.status = 'PENDING'
              AND event.id = ?
          )
      `).bind(input.order.id, command.command.id, command.stateEventId),
      input.db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, member_id, ?, 'CUSTODY', 'Warehouse hold requested',
          'Hold pending · exact-lot escrow retained', 'order', id
        FROM commerce_orders WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
          AND EXISTS (SELECT 1 FROM workflow_commands WHERE id = ?)
      `).bind(crypto.randomUUID(), `order-hold-pending:${input.order.id}`, input.order.id, command.command.id),
      input.db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'order', id, 'WAREHOUSE_HOLD_REQUESTED', ?
        FROM commerce_orders WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
          AND EXISTS (SELECT 1 FROM workflow_commands WHERE id = ?)
      `).bind(
        crypto.randomUUID(),
        `order:${input.order.id}:warehouse-hold-requested`,
        JSON.stringify({ orderId: input.order.id, warehouseCode: context.warehouseCode }),
        input.order.id,
        command.command.id,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, member_id, 'MEMBER', 'WAREHOUSE_HOLD_QUEUED',
          'order', id, 'SUCCEEDED', ?
        FROM commerce_orders WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
          AND EXISTS (SELECT 1 FROM workflow_commands WHERE id = ?)
      `).bind(
        crypto.randomUUID(),
        input.requestId,
        JSON.stringify({ commandId: command.command.id, escrowRetained: true }),
        input.order.id,
        command.command.id,
      ),
      input.db.prepare(`
        INSERT INTO products
        SELECT product.* FROM products product
        WHERE product.id = ? AND NOT EXISTS (
          SELECT 1
          FROM workflow_commands queued
          JOIN workflow_state_events event ON event.command_id = queued.id
            AND event.event_type = 'COMMAND_REQUESTED'
          JOIN commerce_orders orders ON orders.id = queued.aggregate_id
          JOIN order_allocations allocation ON allocation.order_id = orders.id
          JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
            AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
            AND escrow.warehouse_code = allocation.warehouse_code
          WHERE queued.id = ? AND queued.status = 'PENDING'
            AND queued.workflow_type = 'ORDER'
            AND queued.command_type = 'WAREHOUSE_HOLD_CREATE'
            AND queued.predecessor_command_id = ?
            AND queued.actor_member_id = ?
            AND queued.client_request_id = ?
            AND queued.runtime_mode = ?
            AND queued.business_date = ?
            AND event.id = ?
            AND orders.member_id = ?
            AND orders.status = 'WAREHOUSE_HOLD_PENDING'
            AND orders.payment_authorization_expires_at > queued.created_at
            AND allocation.state = 'ESCROWED'
            AND COALESCE((
              SELECT SUM(balance.sealed_boxes)
              FROM custody_lot_balances balance
              WHERE balance.account_id = escrow.id
            ), 0) = orders.quantity
        )
      `).bind(
        input.order.productId,
        command.command.id,
        context.authorizationCommandId,
        input.memberId,
        input.clientRequestId,
        input.order.runtimeMode,
        input.order.businessDate,
        command.stateEventId,
        input.memberId,
      ),
    ]);
  } catch (error) {
    const raced = await input.db.prepare(`
      SELECT aggregate_id AS aggregateId, command_type AS commandType,
        runtime_mode AS runtimeMode
      FROM workflow_commands
      WHERE actor_member_id = ?
        AND (client_request_id = ? OR dedupe_key = ?)
      ORDER BY CASE WHEN client_request_id = ? THEN 0 ELSE 1 END
      LIMIT 1
    `).bind(
      input.memberId,
      input.clientRequestId,
      `order:${input.order.id}:warehouse-hold:v1`,
      input.clientRequestId,
    ).first<{
      aggregateId: string;
      commandType: string;
      runtimeMode: RuntimeMode;
    }>();
    if (
      raced
      && raced.aggregateId === input.order.id
      && raced.commandType === "WAREHOUSE_HOLD_CREATE"
      && raced.runtimeMode === input.order.runtimeMode
    ) {
      return await warehouseHoldResponse({ ...input, replayed: true });
    }
    throw error;
  }
  return await warehouseHoldResponse({ ...input, replayed: false });
}

async function warehouseHoldResponse(input: {
  db: D1Database;
  order: OrderForCapture;
  memberId: string;
  purchasingAccountId: string;
  requestId: string;
  replayed: boolean;
}) {
  const current = await getOrderForMember(input.order.id, input.memberId) as {
    status: string;
    runtimeMode: RuntimeMode;
  } | null;
  if (!current) {
    throw new ReviewHttpError(404, "ORDER_NOT_FOUND", "The order was not found.");
  }
  const workflow = await getLatestWorkflowStatus({
    db: input.db,
    workflowType: "ORDER",
    aggregateId: input.order.id,
    domainStatus: current.status,
    runtimeMode: current.runtimeMode,
  });
  if (!workflow) {
    throw new ReviewHttpError(409, "WAREHOUSE_HOLD_NOT_QUEUED", "The warehouse-hold workflow could not be verified.");
  }
  const pending = workflow.nextAction === "WAIT";
  return jsonResponse({
    order: current,
    simulation: false,
    workflow,
    custody: { state: "ESCROWED" },
  }, {
    status: pending ? 202 : 200,
    headers: {
      ...(input.replayed ? { "idempotent-replayed": "true" } : {}),
      ...(pending ? {
        location: `/api/orders/${input.order.id}?accountId=${encodeURIComponent(input.purchasingAccountId)}`,
        "retry-after": "2",
      } : {}),
      "x-request-id": input.requestId,
    },
  });
}
