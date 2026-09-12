import {
  prepareWorkflowCommand,
  sha256Hex,
  workflowEnqueueStatementsGuarded,
  workflowOutcomeStatements,
  WorkflowCommandError,
  type DispatchFence,
  type PreparedWorkflowOutcome,
  type WorkflowOutcome,
  type WorkflowOutcomeSource,
} from "./workflow-commands.ts";
import { prepareExchangeSellerLiability, payoutLiabilityInsertStatement } from "./payout-liability.ts";
import { finalizeOrderPhaseOutcome } from "./order-workflow-outcomes.ts";

type FinalizationResult = {
  applied: boolean;
  commandStatus: PreparedWorkflowOutcome["status"];
  aggregateStatus: string;
};

type FinalizerInput = {
  now?: number;
  providerName?: string;
  authorizationExpiresAt?: number;
};

type EscrowTransfer = {
  id: string;
  lotId: string;
  fromAccountId: string;
  toAccountId: string;
  quantity: number;
  releasedCostCents: number;
  receivedCostCents: number;
  reversalId: string | null;
};

type EscrowBalance = {
  lotId: string;
  sealedBoxes: number;
  costBasisCents: number;
};

type ExactVerifiedLot = {
  lotId: string;
  quantity: number;
  verificationEvidenceSha256: string;
};

async function loadExactVerifiedLots(
  db: D1Database,
  accountId: string,
  expectedQuantity: number,
): Promise<ExactVerifiedLot[]> {
  const response = await db.prepare(`
    SELECT balance.lot_id AS lotId, balance.sealed_boxes AS quantity,
      COALESCE((
        SELECT event.verification_status
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) AS verificationStatus,
      COALESCE((
        SELECT event.evidence_sha256
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.evidence_sha256) AS verificationEvidenceSha256
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND balance.sealed_boxes > 0
    ORDER BY balance.lot_id
  `).bind(accountId).all<{
    lotId: string;
    quantity: number;
    verificationStatus: string;
    verificationEvidenceSha256: string | null;
  }>();
  const lots = response.results ?? [];
  if (
    lots.length === 0
    || lots.reduce((sum, lot) => sum + Number(lot.quantity), 0) !== expectedQuantity
    || lots.some((lot) => lot.verificationStatus !== "VERIFIED"
      || !/^[a-f0-9]{64}$/.test(lot.verificationEvidenceSha256 ?? "")
      || !Number.isInteger(Number(lot.quantity))
      || Number(lot.quantity) <= 0)
  ) {
    throw new WorkflowCommandError(
      "EXACT_VERIFIED_LOT_MISMATCH",
      "The workflow is blocked because exact-lot escrow is incomplete or no longer verified.",
    );
  }
  return lots.map((lot) => ({
    lotId: lot.lotId,
    quantity: Number(lot.quantity),
    verificationEvidenceSha256: String(lot.verificationEvidenceSha256),
  }));
}

type OrderAuthorizationContext = {
  commandStatus: string;
  projectionStatus: string | null;
  projectionEvidenceSha256: string | null;
  orderStatus: string;
  orderId: string;
  memberId: string;
  merchantId: string;
  productId: string;
  quantity: number;
  amountCents: number;
  runtimeMode: "PILOT" | "PRODUCTION";
  businessDate: string;
  allocationId: string;
  allocationState: string;
  warehouseCode: string;
  escrowAccountId: string;
  escrowBoxes: number;
  inventoryAvailableBoxes: number;
};

type ExchangeAuthorizationContext = {
  commandStatus: string;
  projectionStatus: string | null;
  projectionEvidenceSha256: string | null;
  tradeStatus: string;
  tradeId: string;
  listingId: string;
  buyerMemberId: string;
  productId: string;
  quantity: number;
  totalCents: number;
  runtimeMode: "PILOT" | "PRODUCTION";
  businessDate: string;
  warehouseCode: string;
  escrowAccountId: string;
  escrowBoxes: number;
  sellerKind: "MEMBER" | "DEALER";
  sellerMemberId: string | null;
  sellerLabel: string;
  listingStatus: "ACTIVE" | "SOLD_OUT" | "PAUSED" | "CANCELLED";
  listingQuantityAvailable: number;
  listingQuantityListed: number;
  sellerPositionBoxes: number | null;
  sellerPositionCostCents: number | null;
};

function assertExternalAuthorizationFence(
  fence: DispatchFence,
  workflowType: "ORDER" | "EXCHANGE_TRADE",
) {
  const expectedSuccess = workflowType === "ORDER" ? "AUTHORIZED" : "PAYMENT_AUTHORIZED";
  const expectedRejection = workflowType === "ORDER" ? "DECLINED" : "PAYMENT_AUTHORIZATION_REJECTED";
  if (
    fence.command.workflowType !== workflowType
    || fence.command.commandType !== "PAYMENT_AUTHORIZE"
    || fence.command.providerKey !== "PAYMENTS"
    || fence.command.runtimeMode === "DEMO"
    || fence.command.expectedState !== "PAYMENT_AUTHORIZATION_PENDING"
    || fence.command.successState !== expectedSuccess
    || fence.command.rejectionState !== expectedRejection
    || fence.command.amountCents === null
    || fence.command.currency !== "USD"
  ) {
    throw new WorkflowCommandError(
      "UNSUPPORTED_DOMAIN_OUTCOME",
      `The ${workflowType.toLowerCase()} authorization fence does not match the canonical non-Demo workflow.`,
    );
  }
}

function normalizeProviderName(value: string | undefined): string {
  const provider = value?.trim() ?? "";
  if (provider.length < 2 || provider.length > 120 || /[\u0000-\u001f\u007f]/.test(provider)) {
    throw new WorkflowCommandError("INVALID_PROVIDER_NAME", "A safe provider name is required for a terminal payment outcome.");
  }
  return provider;
}

function projectionMarkerStatement(
  db: D1Database,
  fence: DispatchFence,
  prepared: PreparedWorkflowOutcome,
  projectionToken: string,
) {
  return db.prepare(`
    INSERT OR IGNORE INTO workflow_domain_projections (
      command_id, workflow_type, aggregate_id, command_status,
      evidence_sha256, projection_token, projected_at
    )
    SELECT id, workflow_type, aggregate_id, status,
      last_attempt_evidence_sha256, ?, ?
    FROM workflow_commands
    WHERE id = ? AND status = ? AND updated_at = ?
      AND last_attempt_evidence_sha256 = ?
  `).bind(
    projectionToken,
    prepared.transitionAt,
    fence.command.id,
    prepared.status,
    prepared.transitionAt,
    prepared.evidenceSha256,
  );
}

function projectionAssertion(
  db: D1Database,
  projectionToken: string,
  predicateSql: string,
  bindings: unknown[] = [],
) {
  return db.prepare(`
    INSERT INTO workflow_domain_projections
    SELECT projection.* FROM workflow_domain_projections projection
    WHERE projection.projection_token = ? AND NOT (${predicateSql})
  `).bind(projectionToken, ...bindings);
}

function projectionGuardSql() {
  return "EXISTS (SELECT 1 FROM workflow_domain_projections projection WHERE projection.projection_token = ?)";
}

function commandStatusMatchesOutcomeSource(status: string, source: WorkflowOutcomeSource): boolean {
  return status === "IN_FLIGHT"
    || (source.sourceType === "WEBHOOK"
      && (status === "WAITING_PROVIDER" || status === "RECONCILIATION_REQUIRED"))
    || (source.sourceType === "PROVIDER" && Boolean(source.providerOutcomeId)
      && (status === "WAITING_PROVIDER" || status === "RECONCILIATION_REQUIRED"));
}

async function reversalEvidence(input: {
  correlationId: string;
  fromAccountId: string;
  lotId: string;
  originalTransferId: string;
  quantity: number;
  receivedCostCents: number;
  releasedCostCents: number;
  requestId: string;
  toAccountId: string;
}) {
  return await sha256Hex(JSON.stringify({
    correlationId: input.correlationId,
    correlationType: "REVERSAL",
    fromAccountId: input.fromAccountId,
    lotId: input.lotId,
    originalTransferId: input.originalTransferId,
    quantity: input.quantity,
    receivedCostCents: input.receivedCostCents,
    releasedCostCents: input.releasedCostCents,
    requestId: input.requestId,
    toAccountId: input.toAccountId,
  }));
}

async function reversalStatements(input: {
  db: D1Database;
  projectionToken: string;
  aggregateId: string;
  requestId: string;
  actorMemberId: string;
  occurredAt: number;
  dedupePrefix: string;
  originals: EscrowTransfer[];
}) {
  return await Promise.all(input.originals.map(async (original) => {
    const fromAccountId = original.toAccountId;
    const toAccountId = original.fromAccountId;
    const releasedCostCents = Number(original.receivedCostCents);
    const receivedCostCents = Number(original.releasedCostCents);
    const evidenceSha256 = await reversalEvidence({
      correlationId: input.aggregateId,
      fromAccountId,
      lotId: original.lotId,
      originalTransferId: original.id,
      quantity: Number(original.quantity),
      receivedCostCents,
      releasedCostCents,
      requestId: input.requestId,
      toAccountId,
    });
    return input.db.prepare(`
      INSERT INTO custody_lot_transfers (
        id, dedupe_key, lot_id, from_account_id, to_account_id,
        quantity, released_cost_cents, received_cost_cents,
        correlation_type, correlation_id, reversal_of_id, request_id,
        actor_member_id, evidence_sha256, occurred_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'REVERSAL', ?, ?, ?, ?, ?, ?
      WHERE ${projectionGuardSql()}
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers reversal
          WHERE reversal.reversal_of_id = ?
        )
    `).bind(
      crypto.randomUUID(),
      `${input.dedupePrefix}:${original.id}`,
      original.lotId,
      fromAccountId,
      toAccountId,
      Number(original.quantity),
      releasedCostCents,
      receivedCostCents,
      input.aggregateId,
      original.id,
      input.requestId,
      input.actorMemberId,
      evidenceSha256,
      input.occurredAt,
      input.projectionToken,
      original.id,
    );
  }));
}

function projectionAlreadyMatches(
  context: { projectionStatus: string | null; projectionEvidenceSha256: string | null },
  prepared: PreparedWorkflowOutcome,
) {
  return context.projectionStatus === prepared.status
    && context.projectionEvidenceSha256 === prepared.evidenceSha256;
}

function assertOriginals(originals: EscrowTransfer[], quantity: number, label: string) {
  if (
    originals.length === 0
    || originals.some((item) => item.reversalId !== null)
    || originals.reduce((sum, item) => sum + Number(item.quantity), 0) !== quantity
  ) {
    throw new WorkflowCommandError(
      "ESCROW_REVERSAL_MISMATCH",
      `${label} escrow cannot be reversed from an incomplete or previously reversed transfer set.`,
    );
  }
}

export async function finalizeOrderAuthorizationOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: FinalizerInput = {},
): Promise<FinalizationResult> {
  assertExternalAuthorizationFence(fence, "ORDER");
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      orders.status AS orderStatus, orders.id AS orderId,
      orders.member_id AS memberId, orders.merchant_id AS merchantId,
      orders.product_id AS productId, orders.quantity,
      orders.amount_cents AS amountCents, orders.runtime_mode AS runtimeMode,
      orders.business_date AS businessDate,
      allocation.id AS allocationId, allocation.state AS allocationState,
      allocation.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      inventory.available_boxes AS inventoryAvailableBoxes
    FROM workflow_commands command
    JOIN commerce_orders orders ON orders.id = command.aggregate_id
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
      AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
      AND escrow.warehouse_code = allocation.warehouse_code
    JOIN inventory_balances inventory ON inventory.product_id = orders.product_id
      AND inventory.merchant_id = orders.merchant_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<OrderAuthorizationContext>();
  if (!context) {
    throw new WorkflowCommandError("ORDER_OUTCOME_CONTEXT_MISSING", "The order authorization context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.orderStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.orderStatus };
  }
  if (
    context.orderId !== fence.command.aggregateId
    || context.memberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.amountCents) !== Number(fence.command.amountCents)
    || context.orderStatus !== "PAYMENT_AUTHORIZATION_PENDING"
    || context.allocationState !== "ESCROWED"
    || Number(context.escrowBoxes) !== Number(context.quantity)
  ) {
    throw new WorkflowCommandError("ORDER_OUTCOME_CONTEXT_MISMATCH", "The order, command, and exact-lot escrow are not in the same authorization state.");
  }

  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.orderStatus,
    };
  }

  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("ORDER_TERMINAL_EVENT_MISSING", "A terminal order outcome must include a state event.");
  }
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];
  const afterTerminalStatements: D1PreparedStatement[] = [];
  const terminalProviderReference = "providerReference" in outcome
    ? outcome.providerReference ?? ""
    : "";

  if (prepared.status === "SUCCEEDED") {
    const providerName = normalizeProviderName(input.providerName);
    const expiresAt = Number(input.authorizationExpiresAt);
    if (!Number.isInteger(expiresAt) || expiresAt <= prepared.transitionAt) {
      throw new WorkflowCommandError("INVALID_AUTHORIZATION_EXPIRY", "A successful authorization requires a future whole-second expiry.");
    }
    const exactLots = await loadExactVerifiedLots(db, context.escrowAccountId, Number(context.quantity));
    const hold = await prepareWorkflowCommand({
      workflowType: "ORDER",
      aggregateId: context.orderId,
      actorMemberId: context.memberId,
      requestId: crypto.randomUUID(),
      runtimeMode: context.runtimeMode,
      businessDate: context.businessDate,
      dedupeKey: `order:${context.orderId}:warehouse-hold:v1`,
      predecessorCommandId: fence.command.id,
      commandType: "WAREHOUSE_HOLD_CREATE",
      payload: {
        authorizationReference: terminalProviderReference,
        escrowAccountId: context.escrowAccountId,
        exactLots,
        orderId: context.orderId,
        productId: context.productId,
        quantity: Number(context.quantity),
        warehouseCode: context.warehouseCode,
      },
      fromState: "AUTHORIZED",
      expectedState: "WAREHOUSE_HOLD_PENDING",
      successState: "WAREHOUSE_HELD",
      rejectionState: "VOID_REQUIRED",
      requestSource: "SYSTEM",
      requestReasonCode: "WAREHOUSE_HOLD_REQUESTED",
      requestDetail: {
        authorizationCommandId: fence.command.id,
        authorizationEvidenceSha256: prepared.evidenceSha256,
        exactLotCount: exactLots.length,
      },
      now: prepared.transitionAt,
    });
    const [holdInsert, holdStateEvent] = workflowEnqueueStatementsGuarded(db, hold, projectionToken);
    if (!holdInsert || !holdStateEvent) {
      throw new WorkflowCommandError("HOLD_COMMAND_NOT_PREPARED", "The warehouse hold command was not prepared completely.");
    }
    statements.push(
      db.prepare(`
        INSERT INTO payment_events (
          id, order_id, member_id, merchant_id, event_type,
          amount_cents, provider, provider_reference
        )
        SELECT ?, orders.id, orders.member_id, orders.merchant_id,
          'AUTHORIZED', orders.amount_cents, ?, command.provider_reference
        FROM commerce_orders orders
        JOIN workflow_commands command ON command.aggregate_id = orders.id
        JOIN workflow_domain_projections projection ON projection.command_id = command.id
        WHERE projection.projection_token = ? AND command.id = ?
          AND command.status = 'SUCCEEDED'
          AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
      `).bind(crypto.randomUUID(), providerName, projectionToken, fence.command.id),
      db.prepare(`
        UPDATE commerce_orders
        SET status = 'AUTHORIZED',
          payment_authorization_ref = (
            SELECT provider_reference FROM workflow_commands WHERE id = ?
          ),
          payment_authorization_expires_at = ?, failure_code = NULL,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PAYMENT_AUTHORIZATION_PENDING'
          AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM payment_events event
            JOIN workflow_commands command ON command.id = ?
            WHERE event.order_id = commerce_orders.id
              AND event.event_type = 'AUTHORIZED'
              AND event.provider_reference = command.provider_reference
              AND event.amount_cents = commerce_orders.amount_cents
          )
      `).bind(
        fence.command.id,
        expiresAt,
        context.orderId,
        projectionToken,
        fence.command.id,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM commerce_orders orders
        JOIN workflow_commands command ON command.id = ?
        WHERE orders.id = ? AND orders.status = 'AUTHORIZED'
          AND orders.payment_authorization_ref = command.provider_reference
          AND orders.payment_authorization_expires_at = ?
      )`, [fence.command.id, context.orderId, expiresAt]),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, member_id, ?, 'PAYMENT', 'Payment authorization confirmed',
          'Authorized · exact-lot escrow retained', 'order', id
        FROM commerce_orders WHERE id = ? AND status = 'AUTHORIZED'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `order-auth-confirmed:${context.orderId}`, context.orderId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'order', id, 'ORDER_AUTHORIZED', ?
        FROM commerce_orders WHERE id = ? AND status = 'AUTHORIZED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `order:${context.orderId}:authorized:external`,
        JSON.stringify({ orderId: context.orderId, runtimeMode: context.runtimeMode }),
        context.orderId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, member_id, 'PROVIDER', 'ORDER_AUTHORIZATION_CONFIRMED',
          'order', id, 'SUCCEEDED', ?
        FROM commerce_orders WHERE id = ? AND status = 'AUTHORIZED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, provider: providerName }),
        context.orderId,
        projectionToken,
      ),
    );
    afterTerminalStatements.push(
      holdInsert,
      holdStateEvent,
      db.prepare(`
        UPDATE commerce_orders
        SET status = 'WAREHOUSE_HOLD_PENDING', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'AUTHORIZED'
          AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM workflow_commands command
            JOIN workflow_state_events event ON event.command_id = command.id
            WHERE command.id = ? AND command.status = 'PENDING'
              AND command.command_type = 'WAREHOUSE_HOLD_CREATE'
              AND command.predecessor_command_id = ?
              AND event.id = ? AND event.event_type = 'COMMAND_REQUESTED'
          )
      `).bind(
        context.orderId,
        projectionToken,
        hold.command.id,
        fence.command.id,
        hold.stateEventId,
      ),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'order', id, 'ORDER_WAREHOUSE_HOLD_REQUESTED', ?
        FROM commerce_orders WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `order:${context.orderId}:warehouse-hold-requested:v18`,
        JSON.stringify({
          authorizationCommandId: fence.command.id,
          exactLotCount: exactLots.length,
          holdCommandId: hold.command.id,
          orderId: context.orderId,
        }),
        context.orderId,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM commerce_orders orders
        JOIN workflow_commands hold
          ON hold.workflow_type = 'ORDER' AND hold.aggregate_id = orders.id
        WHERE orders.id = ? AND orders.status = 'WAREHOUSE_HOLD_PENDING'
          AND hold.id = ? AND hold.command_type = 'WAREHOUSE_HOLD_CREATE'
          AND hold.status = 'PENDING' AND hold.predecessor_command_id = ?
      )`, [context.orderId, hold.command.id, fence.command.id]),
    );
  } else if (prepared.status === "REJECTED") {
    const originals = (await db.prepare(`
      SELECT original.id, original.lot_id AS lotId,
        original.from_account_id AS fromAccountId,
        original.to_account_id AS toAccountId, original.quantity,
        original.released_cost_cents AS releasedCostCents,
        original.received_cost_cents AS receivedCostCents,
        reversal.id AS reversalId
      FROM custody_lot_transfers original
      LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
      WHERE original.correlation_type = 'ORDER_ESCROW'
        AND original.correlation_id = ? AND original.reversal_of_id IS NULL
      ORDER BY original.occurred_at, original.id
    `).bind(context.orderId).all<EscrowTransfer>()).results ?? [];
    assertOriginals(originals, Number(context.quantity), "Order");
    statements.push(
      ...await reversalStatements({
        db,
        projectionToken,
        aggregateId: context.orderId,
        requestId: fence.command.requestId,
        actorMemberId: context.memberId,
        occurredAt: prepared.transitionAt,
        dedupePrefix: `order:${context.orderId}:authorization-rejected:reverse`,
        originals,
      }),
      db.prepare(`
        UPDATE inventory_balances
        SET available_boxes = available_boxes + ?, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ? AND merchant_id = ? AND available_boxes = ?
          AND ${projectionGuardSql()}
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_transfers original
            WHERE original.correlation_type = 'ORDER_ESCROW'
              AND original.correlation_id = ? AND original.reversal_of_id IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM custody_lot_transfers reversal
                WHERE reversal.reversal_of_id = original.id
              )
          )
      `).bind(
        Number(context.quantity),
        context.productId,
        context.merchantId,
        Number(context.inventoryAvailableBoxes),
        projectionToken,
        context.orderId,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM inventory_balances
        WHERE product_id = ? AND merchant_id = ? AND available_boxes = ?
      )`, [
        context.productId,
        context.merchantId,
        Number(context.inventoryAvailableBoxes) + Number(context.quantity),
      ]),
      db.prepare(`
        UPDATE order_allocations SET state = 'RELEASED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'ESCROWED' AND ${projectionGuardSql()}
      `).bind(context.allocationId, projectionToken),
      db.prepare(`
        UPDATE commerce_orders
        SET status = 'DECLINED',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PAYMENT_AUTHORIZATION_PENDING'
          AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM order_allocations
            WHERE id = ? AND state = 'RELEASED'
          )
          AND COALESCE((
            SELECT SUM(balance.sealed_boxes)
            FROM custody_lot_balances balance
            WHERE balance.account_id = ?
          ), 0) = 0
      `).bind(
        fence.command.id,
        context.orderId,
        projectionToken,
        context.allocationId,
        context.escrowAccountId,
      ),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, member_id, ?, 'PAYMENT', 'Payment authorization declined',
          'Declined · exact lots released', 'order', id
        FROM commerce_orders WHERE id = ? AND status = 'DECLINED'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `order-auth-declined:${context.orderId}`, context.orderId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'order', id, 'ORDER_AUTHORIZATION_DECLINED', ?
        FROM commerce_orders WHERE id = ? AND status = 'DECLINED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `order:${context.orderId}:authorization-declined`,
        JSON.stringify({ orderId: context.orderId, inventoryReleased: true }),
        context.orderId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, member_id, 'PROVIDER', 'ORDER_AUTHORIZATION_DECLINED',
          'order', id, 'REJECTED', ?
        FROM commerce_orders WHERE id = ? AND status = 'DECLINED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, escrowReleased: true }),
        context.orderId,
        projectionToken,
      ),
    );
  } else {
    statements.push(
      db.prepare(`
        UPDATE commerce_orders
        SET status = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PAYMENT_AUTHORIZATION_PENDING'
          AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM order_allocations
            WHERE id = ? AND state = 'ESCROWED'
          )
          AND COALESCE((
            SELECT SUM(balance.sealed_boxes)
            FROM custody_lot_balances balance WHERE balance.account_id = ?
          ), 0) = ?
      `).bind(
        fence.command.id,
        context.orderId,
        projectionToken,
        context.allocationId,
        context.escrowAccountId,
        Number(context.quantity),
      ),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, member_id, ?, 'PAYMENT', 'Payment outcome needs reconciliation',
          'Operations review · exact-lot escrow retained', 'order', id
        FROM commerce_orders WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `order-auth-review:${context.orderId}`, context.orderId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'order', id, 'ORDER_RECONCILIATION_REQUIRED', ?
        FROM commerce_orders WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `order:${context.orderId}:reconciliation-required`,
        JSON.stringify({ orderId: context.orderId, custodyHeld: true }),
        context.orderId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, member_id, 'SYSTEM', 'ORDER_RECONCILIATION_REQUIRED',
          'order', id, 'FAILED', ?
        FROM commerce_orders WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, escrowRetained: true }),
        context.orderId,
        projectionToken,
      ),
    );
  }

  statements.push(terminalEvent, ...afterTerminalStatements);
  const results = await db.batch(statements);
  const applied = Number(results[0]?.meta?.changes ?? 0) === 1;
  const projected = await db.prepare(`
    SELECT status FROM commerce_orders WHERE id = ?
  `).bind(context.orderId).first<{ status: string }>();
  return {
    applied,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.orderStatus,
  };
}

function allocateByQuantity(total: number, quantities: number[]) {
  if (quantities.length === 0) return [];
  const quantityTotal = quantities.reduce((sum, value) => sum + value, 0);
  let remaining = total;
  return quantities.map((quantity, index) => {
    if (index === quantities.length - 1) return remaining;
    const value = Math.floor(total * quantity / quantityTotal);
    remaining -= value;
    return value;
  });
}

async function exchangeAllocationTransferStatements(input: {
  db: D1Database;
  projectionToken: string;
  fence: DispatchFence;
  context: ExchangeAuthorizationContext;
  balances: EscrowBalance[];
  buyerAccountId: string;
  occurredAt: number;
}) {
  const receivedCosts = allocateByQuantity(
    Number(input.context.totalCents),
    input.balances.map((balance) => Number(balance.sealedBoxes)),
  );
  return await Promise.all(input.balances.map(async (balance, index) => {
    const evidenceSha256 = await sha256Hex(JSON.stringify({
      correlationId: input.context.tradeId,
      correlationType: "EXCHANGE_TRADE",
      fromAccountId: input.context.escrowAccountId,
      lotId: balance.lotId,
      quantity: Number(balance.sealedBoxes),
      receivedCostCents: receivedCosts[index],
      releasedCostCents: Number(balance.costBasisCents),
      requestId: input.fence.command.requestId,
      toAccountId: input.buyerAccountId,
    }));
    return input.db.prepare(`
      INSERT INTO custody_lot_transfers (
        id, dedupe_key, lot_id, from_account_id, to_account_id,
        quantity, released_cost_cents, received_cost_cents,
        correlation_type, correlation_id, request_id, actor_member_id,
        evidence_sha256, occurred_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'EXCHANGE_TRADE', ?, ?, ?, ?, ?
      WHERE ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      `exchange-trade:${input.context.tradeId}:allocate:${balance.lotId}:${index}`,
      balance.lotId,
      input.context.escrowAccountId,
      input.buyerAccountId,
      Number(balance.sealedBoxes),
      Number(balance.costBasisCents),
      receivedCosts[index],
      input.context.tradeId,
      input.fence.command.requestId,
      input.context.buyerMemberId,
      evidenceSha256,
      input.occurredAt,
      input.projectionToken,
    );
  }));
}

async function finalizeExchangeAuthorizationOutcomeV17RejectionPath(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> = {},
): Promise<FinalizationResult> {
  assertExternalAuthorizationFence(fence, "EXCHANGE_TRADE");
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.product_id AS productId, trade.quantity,
      trade.total_cents AS totalCents, trade.runtime_mode AS runtimeMode,
      trade.business_date AS businessDate, trade.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      listing.seller_kind AS sellerKind,
      listing.seller_member_id AS sellerMemberId,
      listing.seller_label AS sellerLabel, listing.status AS listingStatus,
      listing.quantity_available AS listingQuantityAvailable,
      listing.quantity_listed AS listingQuantityListed,
      seller_position.sealed_boxes AS sellerPositionBoxes,
      seller_position.total_cost_cents AS sellerPositionCostCents,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN custody_positions seller_position
      ON seller_position.member_id = listing.seller_member_id
      AND seller_position.product_id = trade.product_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeAuthorizationContext & {
    settlementState: string;
    settlementAuthorizationCommandId: string | null;
    settlementAuthorizationReference: string | null;
  }>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_OUTCOME_CONTEXT_MISSING", "The Exchange authorization context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.totalCents) !== Number(fence.command.amountCents)
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "AUTHORIZATION_PENDING"
    || context.settlementAuthorizationCommandId !== fence.command.id
    || context.settlementAuthorizationReference !== null
    || Number(context.escrowBoxes) !== Number(context.quantity)
    || context.listingStatus === "CANCELLED"
  ) {
    throw new WorkflowCommandError("EXCHANGE_OUTCOME_CONTEXT_MISMATCH", "The trade, command, listing, and exact-lot escrow are not in the same authorization state.");
  }

  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.tradeStatus,
    };
  }

  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("EXCHANGE_TERMINAL_EVENT_MISSING", "A terminal Exchange outcome must include a state event.");
  }
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];

  if (prepared.status === "SUCCEEDED") {
    const providerName = normalizeProviderName(input.providerName);
    const balances = (await db.prepare(`
      SELECT balance.lot_id AS lotId, balance.sealed_boxes AS sealedBoxes,
        balance.cost_basis_cents AS costBasisCents
      FROM custody_lot_balances balance
      WHERE balance.account_id = ? AND balance.sealed_boxes > 0
      ORDER BY balance.lot_id
    `).bind(context.escrowAccountId).all<EscrowBalance>()).results ?? [];
    if (balances.reduce((sum, row) => sum + Number(row.sealedBoxes), 0) !== Number(context.quantity)) {
      throw new WorkflowCommandError("EXCHANGE_ESCROW_MISMATCH", "The Exchange escrow does not exactly cover the trade quantity.");
    }
    const releasedCostCents = balances.reduce((sum, row) => sum + Number(row.costBasisCents), 0);
    if (
      context.sellerKind === "MEMBER"
      && (
        context.sellerPositionBoxes === null
        || context.sellerPositionCostCents === null
        || Number(context.sellerPositionBoxes) < Number(context.quantity)
        || Number(context.sellerPositionCostCents) < releasedCostCents
      )
    ) {
      throw new WorkflowCommandError("SELLER_POSITION_MISMATCH", "The member seller projection cannot cover this exact-lot trade.");
    }
    const buyerAccountId = `custody:member:${context.buyerMemberId}:${context.warehouseCode}`;
    statements.push(
      db.prepare(`
        INSERT OR IGNORE INTO custody_accounts (
          id, account_type, warehouse_code, member_id
        ) SELECT ?, 'MEMBER_AVAILABLE', ?, ?
        WHERE ${projectionGuardSql()}
      `).bind(buyerAccountId, context.warehouseCode, context.buyerMemberId, projectionToken),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM custody_accounts
        WHERE id = ? AND account_type = 'MEMBER_AVAILABLE'
          AND warehouse_code = ? AND member_id = ?
      )`, [buyerAccountId, context.warehouseCode, context.buyerMemberId]),
      ...await exchangeAllocationTransferStatements({
        db,
        projectionToken,
        fence,
        context,
        balances,
        buyerAccountId,
        occurredAt: prepared.transitionAt,
      }),
    );
    if (context.sellerKind === "MEMBER") {
      const expectedSellerBoxes = Number(context.sellerPositionBoxes) - Number(context.quantity);
      const expectedSellerCost = Number(context.sellerPositionCostCents) - releasedCostCents;
      statements.push(
        db.prepare(`
          UPDATE custody_positions
          SET sealed_boxes = ?, total_cost_cents = ?,
            status = CASE WHEN ? = 0 THEN 'CLOSED' ELSE 'AVAILABLE' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE member_id = ? AND product_id = ?
            AND sealed_boxes = ? AND total_cost_cents = ?
            AND ${projectionGuardSql()}
        `).bind(
          expectedSellerBoxes,
          expectedSellerCost,
          expectedSellerBoxes,
          context.sellerMemberId,
          context.productId,
          Number(context.sellerPositionBoxes),
          Number(context.sellerPositionCostCents),
          projectionToken,
        ),
        projectionAssertion(db, projectionToken, `EXISTS (
          SELECT 1 FROM custody_positions
          WHERE member_id = ? AND product_id = ?
            AND sealed_boxes = ? AND total_cost_cents = ?
        )`, [context.sellerMemberId, context.productId, expectedSellerBoxes, expectedSellerCost]),
      );
    }
    statements.push(
      db.prepare(`
        INSERT INTO custody_positions (
          member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at
        ) SELECT ?, ?, ?, ?, 'AVAILABLE', CURRENT_TIMESTAMP
        WHERE ${projectionGuardSql()}
        ON CONFLICT(member_id, product_id) DO UPDATE SET
          sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
          total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
          status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
      `).bind(
        context.buyerMemberId,
        context.productId,
        Number(context.quantity),
        Number(context.totalCents),
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO exchange_custody_movements (
          id, trade_id, member_id, participant_kind, participant_label,
          product_id, warehouse_code, movement_type, quantity_delta
        ) SELECT ?, trade.id, listing.seller_member_id, listing.seller_kind,
          listing.seller_label, trade.product_id, trade.warehouse_code,
          'EXCHANGE_RELEASE', -trade.quantity
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE trade.id = ? AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), context.tradeId, projectionToken),
      db.prepare(`
        INSERT INTO exchange_custody_movements (
          id, trade_id, member_id, participant_kind, participant_label,
          product_id, warehouse_code, movement_type, quantity_delta
        ) SELECT ?, trade.id, trade.buyer_member_id, 'MEMBER', member.display_name,
          trade.product_id, trade.warehouse_code, 'EXCHANGE_RECEIPT', trade.quantity
        FROM exchange_trades trade
        JOIN team_members member ON member.id = trade.buyer_member_id
        WHERE trade.id = ? AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), context.tradeId, projectionToken),
      db.prepare(`
        UPDATE exchange_trades
        SET payment_provider = ?,
          payment_reference = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
          failure_code = NULL, status = 'ALLOCATED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(providerName, fence.command.id, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, buyer_member_id, ?, 'CUSTODY',
          quantity || ' sealed boxes acquired in the Vault Exchange',
          'Payment authorized · exact lots allocated', 'exchange_trade', id
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-buyer:${context.tradeId}:external`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, listing.seller_member_id, ?, 'CUSTODY',
          trade.quantity || ' sealed boxes sold in the Vault Exchange',
          '3% commission recorded · payment authorized', 'exchange_trade', trade.id
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE trade.id = ? AND trade.status = 'ALLOCATED'
          AND listing.seller_member_id IS NOT NULL
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-seller:${context.tradeId}:external`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_ALLOCATED', ?
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:allocated:external`,
        JSON.stringify({ tradeId: context.tradeId, listingId: context.listingId, quantity: context.quantity }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_TRADE_ALLOCATED',
          'exchange_trade', id, 'SUCCEEDED', ?
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, provider: providerName, fundsCaptured: false }),
        context.tradeId,
        projectionToken,
      ),
    );
  } else if (prepared.status === "REJECTED") {
    const providerName = normalizeProviderName(input.providerName);
    const originals = (await db.prepare(`
      SELECT original.id, original.lot_id AS lotId,
        original.from_account_id AS fromAccountId,
        original.to_account_id AS toAccountId, original.quantity,
        original.released_cost_cents AS releasedCostCents,
        original.received_cost_cents AS receivedCostCents,
        reversal.id AS reversalId
      FROM custody_lot_transfers original
      LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
      WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
        AND original.correlation_id = ? AND original.reversal_of_id IS NULL
      ORDER BY original.occurred_at, original.id
    `).bind(context.tradeId).all<EscrowTransfer>()).results ?? [];
    assertOriginals(originals, Number(context.quantity), "Exchange");
    const restoredStatus = context.listingStatus === "SOLD_OUT" ? "ACTIVE" : context.listingStatus;
    const restoredQuantity = Number(context.listingQuantityAvailable) + Number(context.quantity);
    if (restoredQuantity > Number(context.listingQuantityListed)) {
      throw new WorkflowCommandError("LISTING_RESTORE_MISMATCH", "The rejected trade would over-restore its listing quantity.");
    }
    statements.push(
      ...await reversalStatements({
        db,
        projectionToken,
        aggregateId: context.tradeId,
        requestId: fence.command.requestId,
        actorMemberId: context.buyerMemberId,
        occurredAt: prepared.transitionAt,
        dedupePrefix: `exchange-trade:${context.tradeId}:authorization-rejected:reverse`,
        originals,
      }),
      db.prepare(`
        UPDATE exchange_listings
        SET quantity_available = ?, status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND quantity_available = ? AND status = ?
          AND ${projectionGuardSql()}
      `).bind(
        restoredQuantity,
        restoredStatus,
        context.listingId,
        Number(context.listingQuantityAvailable),
        context.listingStatus,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM exchange_listings
        WHERE id = ? AND quantity_available = ? AND status = ?
      )`, [context.listingId, restoredQuantity, restoredStatus]),
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'FAILED_RELEASED',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'AUTHORIZATION_PENDING'
          AND authorization_command_id = ? AND ${projectionGuardSql()}
      `).bind(
        fence.command.id,
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        projectionToken,
      ),
      db.prepare(`
        UPDATE exchange_trades
        SET payment_provider = ?,
          payment_reference = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          status = 'FAILED_RELEASED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(providerName, fence.command.id, fence.command.id, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, buyer_member_id, ?, 'PAYMENT', 'Exchange authorization declined',
          'Trade closed · exact lots released', 'exchange_trade', id
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-declined:${context.tradeId}`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_FAILED_RELEASED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:failed-released`,
        JSON.stringify({ tradeId: context.tradeId, listingId: context.listingId, inventoryReleased: true }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_TRADE_DECLINED',
          'exchange_trade', id, 'REJECTED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, escrowReleased: true }),
        context.tradeId,
        projectionToken,
      ),
    );
  } else {
    const outcomeProviderReference = "providerReference" in outcome
      ? outcome.providerReference ?? null
      : null;
    const providerName = outcomeProviderReference ? normalizeProviderName(input.providerName) : null;
    statements.push(
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'MANUAL_REVIEW',
          authorization_reference = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'AUTHORIZATION_PENDING'
          AND authorization_command_id = ? AND ${projectionGuardSql()}
      `).bind(
        fence.command.id,
        fence.command.id,
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        projectionToken,
      ),
      db.prepare(`
        UPDATE exchange_trades
        SET payment_provider = ?,
          payment_reference = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          status = 'MANUAL_REVIEW', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(providerName, fence.command.id, fence.command.id, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, buyer_member_id, ?, 'PAYMENT', 'Exchange outcome needs reconciliation',
          'Operations review · exact-lot escrow retained', 'exchange_trade', id
        FROM exchange_trades WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-review:${context.tradeId}`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_RECONCILIATION_REQUIRED', ?
        FROM exchange_trades WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:reconciliation-required`,
        JSON.stringify({ tradeId: context.tradeId, custodyHeld: true }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'SYSTEM', 'EXCHANGE_TRADE_RECONCILIATION_REQUIRED',
          'exchange_trade', id, 'FAILED', ?
        FROM exchange_trades WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, escrowRetained: true }),
        context.tradeId,
        projectionToken,
      ),
    );
  }

  statements.push(terminalEvent);
  const results = await db.batch(statements);
  const applied = Number(results[0]?.meta?.changes ?? 0) === 1;
  const projected = await db.prepare(`
    SELECT status FROM exchange_trades WHERE id = ?
  `).bind(context.tradeId).first<{ status: string }>();
  return {
    applied,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.tradeStatus,
  };
}

function assertExchangeCaptureFence(fence: DispatchFence) {
  if (
    fence.command.workflowType !== "EXCHANGE_TRADE"
    || fence.command.commandType !== "PAYMENT_CAPTURE"
    || fence.command.providerKey !== "PAYMENTS"
    || fence.command.runtimeMode === "DEMO"
    || fence.command.expectedState !== "PAYMENT_CAPTURE_PENDING"
    || fence.command.successState !== "PAYMENT_CAPTURED"
    || fence.command.rejectionState !== "PAYMENT_CAPTURE_REJECTED"
    || !fence.command.predecessorCommandId
    || fence.command.amountCents === null
    || fence.command.currency !== "USD"
  ) {
    throw new WorkflowCommandError(
      "UNSUPPORTED_DOMAIN_OUTCOME",
      "The Exchange capture fence does not match the canonical V18 workflow.",
    );
  }
}

function assertExchangeVoidFence(fence: DispatchFence) {
  if (
    fence.command.workflowType !== "EXCHANGE_TRADE"
    || fence.command.commandType !== "PAYMENT_VOID"
    || fence.command.providerKey !== "PAYMENTS"
    || fence.command.runtimeMode === "DEMO"
    || fence.command.expectedState !== "PAYMENT_VOID_PENDING"
    || fence.command.successState !== "PAYMENT_VOIDED"
    || fence.command.rejectionState !== "PAYMENT_VOID_REJECTED"
    || !fence.command.predecessorCommandId
    || !fence.command.compensatesCommandId
    || fence.command.amountCents !== null
    || fence.command.currency !== null
  ) {
    throw new WorkflowCommandError(
      "UNSUPPORTED_DOMAIN_OUTCOME",
      "The Exchange void fence does not match the canonical V18 compensation workflow.",
    );
  }
}

function assertExchangeRefundFence(fence: DispatchFence) {
  if (
    fence.command.workflowType !== "EXCHANGE_TRADE"
    || fence.command.commandType !== "PAYMENT_REFUND"
    || fence.command.providerKey !== "PAYMENTS"
    || fence.command.runtimeMode === "DEMO"
    || fence.command.expectedState !== "PAYMENT_REFUND_PENDING"
    || fence.command.successState !== "PAYMENT_REFUNDED"
    || fence.command.rejectionState !== "PAYMENT_REFUND_REJECTED"
    || !fence.command.predecessorCommandId
    || !fence.command.compensatesCommandId
    || fence.command.predecessorCommandId !== fence.command.compensatesCommandId
    || fence.command.amountCents === null
    || fence.command.currency !== "USD"
  ) {
    throw new WorkflowCommandError(
      "UNSUPPORTED_DOMAIN_OUTCOME",
      "The Exchange refund fence does not match the canonical V18 compensation workflow.",
    );
  }
}

type ExchangeV18AuthorizationContext = ExchangeAuthorizationContext & {
  settlementState: string;
  settlementAuthorizationCommandId: string | null;
  settlementAuthorizationReference: string | null;
};

/**
 * V18 authorization never settles an Exchange trade. It records the
 * authorization, retains exact-lot escrow and atomically queues capture.
 */
export async function finalizeExchangeAuthorizationOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> = {},
): Promise<FinalizationResult> {
  if (outcome.kind !== "SUCCEEDED") {
    return await finalizeExchangeAuthorizationOutcomeV17RejectionPath(db, fence, outcome, source, input);
  }
  assertExternalAuthorizationFence(fence, "EXCHANGE_TRADE");
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.product_id AS productId, trade.quantity,
      trade.total_cents AS totalCents, trade.runtime_mode AS runtimeMode,
      trade.business_date AS businessDate, trade.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      listing.seller_kind AS sellerKind,
      listing.seller_member_id AS sellerMemberId,
      listing.seller_label AS sellerLabel, listing.status AS listingStatus,
      listing.quantity_available AS listingQuantityAvailable,
      listing.quantity_listed AS listingQuantityListed,
      seller_position.sealed_boxes AS sellerPositionBoxes,
      seller_position.total_cost_cents AS sellerPositionCostCents,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN custody_positions seller_position
      ON seller_position.member_id = listing.seller_member_id
      AND seller_position.product_id = trade.product_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeV18AuthorizationContext>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_OUTCOME_CONTEXT_MISSING", "The V18 Exchange authorization context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.totalCents) !== Number(fence.command.amountCents)
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "AUTHORIZATION_PENDING"
    || context.settlementAuthorizationCommandId !== fence.command.id
    || context.settlementAuthorizationReference !== null
    || Number(context.escrowBoxes) !== Number(context.quantity)
    || context.listingStatus === "CANCELLED"
  ) {
    throw new WorkflowCommandError("EXCHANGE_OUTCOME_CONTEXT_MISMATCH", "Authorization, settlement state and exact-lot escrow are not aligned.");
  }
  const providerName = normalizeProviderName(input.providerName);
  const authorizationReference = outcome.providerReference ?? null;
  if (!authorizationReference) {
    throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Exchange authorization success requires an opaque provider reference.");
  }
  const capture = await prepareWorkflowCommand({
    workflowType: "EXCHANGE_TRADE",
    aggregateId: context.tradeId,
    actorMemberId: context.buyerMemberId,
    requestId: crypto.randomUUID(),
    runtimeMode: context.runtimeMode,
    businessDate: context.businessDate,
    dedupeKey: `exchange-trade:${context.tradeId}:payment-capture:v1`,
    predecessorCommandId: fence.command.id,
    commandType: "PAYMENT_CAPTURE",
    payload: {
      amountCents: Number(context.totalCents),
      authorizationReference,
      currency: "USD",
      tradeId: context.tradeId,
    },
    fromState: "PAYMENT_AUTHORIZED",
    expectedState: "PAYMENT_CAPTURE_PENDING",
    successState: "PAYMENT_CAPTURED",
    rejectionState: "PAYMENT_CAPTURE_REJECTED",
    amountCents: Number(context.totalCents),
    currency: "USD",
    requestSource: "SYSTEM",
    requestReasonCode: "PAYMENT_CAPTURE_REQUESTED",
    requestDetail: {
      authorizationCommandId: fence.command.id,
      authorizationEvidenceSha256: prepared.evidenceSha256,
      exactLotEscrowRetained: true,
    },
    now: prepared.transitionAt,
  });
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const captureStatements = workflowEnqueueStatementsGuarded(db, capture, projectionToken);
  const captureInsert = captureStatements[0];
  const captureStateEvent = captureStatements[1];
  if (!captureInsert || !captureStateEvent) {
    throw new WorkflowCommandError("CAPTURE_COMMAND_NOT_PREPARED", "The Exchange capture command was not prepared completely.");
  }
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("EXCHANGE_TERMINAL_EVENT_MISSING", "Authorization success requires a terminal state event.");
  }
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
    db.prepare(`
      INSERT INTO exchange_payment_events (
        id, trade_id, command_id, event_type, amount_cents,
        provider, provider_reference, evidence_sha256, occurred_at
      )
      SELECT ?, trade.id, command.id, 'AUTHORIZED', trade.total_cents,
        ?, command.provider_reference, command.result_sha256, ?
      FROM exchange_trades trade
      JOIN workflow_commands command ON command.aggregate_id = trade.id
      WHERE command.id = ? AND command.status = 'SUCCEEDED'
        AND trade.id = ? AND trade.status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      providerName,
      prepared.transitionAt,
      fence.command.id,
      context.tradeId,
      projectionToken,
    ),
    db.prepare(`
      UPDATE exchange_settlement_states
      SET state = 'AUTHORIZED', authorization_reference = ?,
        failure_code = NULL, updated_at = ?
      WHERE trade_id = ? AND state = 'AUTHORIZATION_PENDING'
        AND authorization_command_id = ? AND ${projectionGuardSql()}
        AND EXISTS (
          SELECT 1 FROM exchange_payment_events event
          WHERE event.trade_id = ? AND event.command_id = ?
            AND event.event_type = 'AUTHORIZED'
        )
    `).bind(
      authorizationReference,
      prepared.transitionAt,
      context.tradeId,
      fence.command.id,
      projectionToken,
      context.tradeId,
      fence.command.id,
    ),
    db.prepare(`
      INSERT OR IGNORE INTO activity_events (
        id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
      ) SELECT ?, buyer_member_id, ?, 'PAYMENT',
        'Exchange payment authorization confirmed',
        'Capture queued · exact-lot escrow retained', 'exchange_trade', id
      FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(crypto.randomUUID(), `exchange-trade-authorized:${context.tradeId}:v18`, context.tradeId, projectionToken),
    db.prepare(`
      INSERT OR IGNORE INTO integration_outbox (
        id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
      ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_CAPTURE_REQUESTED', ?
      FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      `exchange-trade:${context.tradeId}:capture-requested:v18`,
      JSON.stringify({
        authorizationCommandId: fence.command.id,
        captureCommandId: capture.command.id,
        exactLotEscrowRetained: true,
        tradeId: context.tradeId,
      }),
      context.tradeId,
      projectionToken,
    ),
    db.prepare(`
      INSERT INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_AUTHORIZATION_CONFIRMED',
        'exchange_trade', id, 'SUCCEEDED', ?
      FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      fence.command.requestId,
      JSON.stringify({
        captureQueued: true,
        commandId: fence.command.id,
        fundsCaptured: false,
        provider: providerName,
      }),
      context.tradeId,
      projectionToken,
    ),
    terminalEvent,
    captureInsert,
    db.prepare(`
      UPDATE exchange_settlement_states
      SET state = 'CAPTURE_PENDING', capture_command_id = ?, updated_at = ?
      WHERE trade_id = ? AND state = 'AUTHORIZED'
        AND authorization_command_id = ? AND authorization_reference = ?
        AND ${projectionGuardSql()}
        AND EXISTS (
          SELECT 1 FROM workflow_commands command
          WHERE command.id = ? AND command.status = 'PENDING'
            AND command.command_type = 'PAYMENT_CAPTURE'
            AND command.predecessor_command_id = ?
        )
    `).bind(
      capture.command.id,
      prepared.transitionAt,
      context.tradeId,
      fence.command.id,
      authorizationReference,
      projectionToken,
      capture.command.id,
      fence.command.id,
    ),
    captureStateEvent,
    projectionAssertion(db, projectionToken, `EXISTS (
      SELECT 1 FROM exchange_settlement_states settlement
      JOIN workflow_commands capture ON capture.id = settlement.capture_command_id
      WHERE settlement.trade_id = ? AND settlement.state = 'CAPTURE_PENDING'
        AND settlement.authorization_reference = ?
        AND capture.command_type = 'PAYMENT_CAPTURE'
        AND capture.status = 'PENDING'
    )`, [context.tradeId, authorizationReference]),
  ];
  const results = await db.batch(statements);
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: context.tradeStatus,
  };
}

type ExchangeCaptureContext = ExchangeAuthorizationContext & {
  merchandiseSubtotalCents: number;
  commissionCents: number;
  paymentCostCents: number;
  taxCents: number;
  handlingCents: number;
  sellerProceedsCents: number;
  sourceConsignmentId: string | null;
  settlementState: string;
  settlementAuthorizationCommandId: string;
  settlementCaptureCommandId: string | null;
  settlementAuthorizationReference: string;
  settlementCaptureReference: string | null;
  authorizationCommandStatus: string;
  authorizationProviderReference: string;
  authorizationEvidenceSha256: string;
  unverifiedLotCount: number;
};

export async function finalizeExchangeCaptureOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> = {},
): Promise<FinalizationResult> {
  assertExchangeCaptureFence(fence);
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.product_id AS productId, trade.quantity,
      trade.merchandise_subtotal_cents AS merchandiseSubtotalCents,
      trade.commission_cents AS commissionCents,
      trade.payment_cost_cents AS paymentCostCents,
      trade.tax_cents AS taxCents, trade.handling_cents AS handlingCents,
      trade.seller_proceeds_cents AS sellerProceedsCents,
      trade.total_cents AS totalCents, trade.runtime_mode AS runtimeMode,
      trade.business_date AS businessDate, trade.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      listing.seller_kind AS sellerKind,
      listing.seller_member_id AS sellerMemberId,
      listing.seller_label AS sellerLabel,
      listing.source_consignment_id AS sourceConsignmentId,
      listing.status AS listingStatus,
      listing.quantity_available AS listingQuantityAvailable,
      listing.quantity_listed AS listingQuantityListed,
      seller_position.sealed_boxes AS sellerPositionBoxes,
      seller_position.total_cost_cents AS sellerPositionCostCents,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.capture_command_id AS settlementCaptureCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference,
      settlement.capture_reference AS settlementCaptureReference,
      authorization.status AS authorizationCommandStatus,
      authorization.provider_reference AS authorizationProviderReference,
      authorization.result_sha256 AS authorizationEvidenceSha256,
      COALESCE((
        SELECT COUNT(*)
        FROM custody_lot_balances balance
        JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
        WHERE balance.account_id = escrow.id AND balance.sealed_boxes > 0
          AND COALESCE((
            SELECT event.verification_status
            FROM sealed_inventory_lot_events event
            WHERE event.lot_id = lot.id
            ORDER BY event.sequence DESC LIMIT 1
          ), lot.verification_status) <> 'VERIFIED'
      ), 0) AS unverifiedLotCount
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN workflow_commands authorization ON authorization.id = command.predecessor_command_id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN custody_positions seller_position
      ON seller_position.member_id = listing.seller_member_id
      AND seller_position.product_id = trade.product_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeCaptureContext>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_CAPTURE_CONTEXT_MISSING", "The V18 Exchange capture context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.totalCents) !== Number(fence.command.amountCents)
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "CAPTURE_PENDING"
    || context.settlementCaptureCommandId !== fence.command.id
    || context.settlementCaptureReference !== null
    || context.authorizationCommandStatus !== "SUCCEEDED"
    || context.settlementAuthorizationCommandId !== fence.command.predecessorCommandId
    || context.settlementAuthorizationReference !== context.authorizationProviderReference
    || Number(context.escrowBoxes) !== Number(context.quantity)
    || context.listingStatus === "CANCELLED"
  ) {
    throw new WorkflowCommandError("EXCHANGE_CAPTURE_CONTEXT_MISMATCH", "Capture, authorization and exact-lot escrow are not aligned.");
  }
  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.tradeStatus,
    };
  }

  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("EXCHANGE_CAPTURE_EVENT_MISSING", "A terminal capture outcome requires a state event.");
  }
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];

  if (prepared.status === "SUCCEEDED") {
    if (Number(context.unverifiedLotCount) !== 0) {
      throw new WorkflowCommandError("UNVERIFIED_EXCHANGE_LOT", "Capture settlement is blocked because escrow contains a non-verified lot.");
    }
    const providerName = normalizeProviderName(input.providerName);
    const captureReference = outcome.kind === "SUCCEEDED" ? outcome.providerReference ?? null : null;
    if (!captureReference) {
      throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Exchange capture success requires an opaque provider reference.");
    }
    const balances = (await db.prepare(`
      SELECT balance.lot_id AS lotId, balance.sealed_boxes AS sealedBoxes,
        balance.cost_basis_cents AS costBasisCents
      FROM custody_lot_balances balance
      WHERE balance.account_id = ? AND balance.sealed_boxes > 0
      ORDER BY balance.lot_id
    `).bind(context.escrowAccountId).all<EscrowBalance>()).results ?? [];
    if (balances.reduce((sum, row) => sum + Number(row.sealedBoxes), 0) !== Number(context.quantity)) {
      throw new WorkflowCommandError("EXCHANGE_ESCROW_MISMATCH", "The Exchange escrow does not exactly cover the captured trade.");
    }
    const releasedCostCents = balances.reduce((sum, row) => sum + Number(row.costBasisCents), 0);
    if (
      context.sellerKind === "MEMBER"
      && (
        context.sellerPositionBoxes === null
        || context.sellerPositionCostCents === null
        || Number(context.sellerPositionBoxes) < Number(context.quantity)
        || Number(context.sellerPositionCostCents) < releasedCostCents
      )
    ) {
      throw new WorkflowCommandError("SELLER_POSITION_MISMATCH", "The member seller projection cannot cover the captured exact-lot trade.");
    }
    const liability = await prepareExchangeSellerLiability({
      tradeId: context.tradeId,
      beneficiaryKind: context.sellerKind,
      beneficiaryMemberId: context.sellerMemberId,
      beneficiaryReference: context.sellerKind === "MEMBER"
        ? String(context.sellerMemberId)
        : `dealer:${context.sourceConsignmentId ?? context.sellerLabel}`,
      merchandiseSubtotalCents: Number(context.merchandiseSubtotalCents),
      commissionCents: Number(context.commissionCents),
      sellerProceedsCents: Number(context.sellerProceedsCents),
      paymentCostCents: Number(context.paymentCostCents),
      taxCents: Number(context.taxCents),
      handlingCents: Number(context.handlingCents),
      buyerTotalCents: Number(context.totalCents),
      runtimeMode: context.runtimeMode,
      captureCommandId: fence.command.id,
      captureEvidenceSha256: prepared.evidenceSha256,
      now: prepared.transitionAt,
    });
    const buyerAccountId = `custody:member:${context.buyerMemberId}:${context.warehouseCode}`;
    statements.push(
      db.prepare(`
        INSERT INTO exchange_payment_events (
          id, trade_id, command_id, event_type, amount_cents,
          provider, provider_reference, evidence_sha256, occurred_at
        )
        SELECT ?, trade.id, command.id, 'CAPTURED', trade.total_cents,
          ?, command.provider_reference, command.result_sha256, ?
        FROM exchange_trades trade
        JOIN workflow_commands command ON command.aggregate_id = trade.id
        WHERE command.id = ? AND command.status = 'SUCCEEDED'
          AND trade.id = ? AND trade.status = 'PROCESSING'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        providerName,
        prepared.transitionAt,
        fence.command.id,
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'CAPTURED', capture_reference = ?, captured_at = ?,
          failure_code = NULL, updated_at = ?
        WHERE trade_id = ? AND state = 'CAPTURE_PENDING'
          AND capture_command_id = ? AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM exchange_payment_events event
            WHERE event.trade_id = ? AND event.command_id = ?
              AND event.event_type = 'CAPTURED'
          )
      `).bind(
        captureReference,
        prepared.transitionAt,
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        projectionToken,
        context.tradeId,
        fence.command.id,
      ),
      db.prepare(`
        INSERT OR IGNORE INTO custody_accounts (
          id, account_type, warehouse_code, member_id
        ) SELECT ?, 'MEMBER_AVAILABLE', ?, ?
        WHERE ${projectionGuardSql()}
      `).bind(buyerAccountId, context.warehouseCode, context.buyerMemberId, projectionToken),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM custody_accounts
        WHERE id = ? AND account_type = 'MEMBER_AVAILABLE'
          AND warehouse_code = ? AND member_id = ?
      )`, [buyerAccountId, context.warehouseCode, context.buyerMemberId]),
      ...await exchangeAllocationTransferStatements({
        db,
        projectionToken,
        fence,
        context,
        balances,
        buyerAccountId,
        occurredAt: prepared.transitionAt,
      }),
    );
    if (context.sellerKind === "MEMBER") {
      const expectedSellerBoxes = Number(context.sellerPositionBoxes) - Number(context.quantity);
      const expectedSellerCost = Number(context.sellerPositionCostCents) - releasedCostCents;
      statements.push(
        db.prepare(`
          UPDATE custody_positions
          SET sealed_boxes = ?, total_cost_cents = ?,
            status = CASE WHEN ? = 0 THEN 'CLOSED' ELSE 'AVAILABLE' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE member_id = ? AND product_id = ?
            AND sealed_boxes = ? AND total_cost_cents = ?
            AND ${projectionGuardSql()}
        `).bind(
          expectedSellerBoxes,
          expectedSellerCost,
          expectedSellerBoxes,
          context.sellerMemberId,
          context.productId,
          Number(context.sellerPositionBoxes),
          Number(context.sellerPositionCostCents),
          projectionToken,
        ),
        projectionAssertion(db, projectionToken, `EXISTS (
          SELECT 1 FROM custody_positions
          WHERE member_id = ? AND product_id = ?
            AND sealed_boxes = ? AND total_cost_cents = ?
        )`, [context.sellerMemberId, context.productId, expectedSellerBoxes, expectedSellerCost]),
      );
    }
    statements.push(
      db.prepare(`
        INSERT INTO custody_positions (
          member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at
        ) SELECT ?, ?, ?, ?, 'AVAILABLE', CURRENT_TIMESTAMP
        WHERE ${projectionGuardSql()}
        ON CONFLICT(member_id, product_id) DO UPDATE SET
          sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
          total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
          status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
      `).bind(
        context.buyerMemberId,
        context.productId,
        Number(context.quantity),
        Number(context.totalCents),
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO exchange_custody_movements (
          id, trade_id, member_id, participant_kind, participant_label,
          product_id, warehouse_code, movement_type, quantity_delta
        ) SELECT ?, trade.id, listing.seller_member_id, listing.seller_kind,
          listing.seller_label, trade.product_id, trade.warehouse_code,
          'EXCHANGE_RELEASE', -trade.quantity
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE trade.id = ? AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), context.tradeId, projectionToken),
      db.prepare(`
        INSERT INTO exchange_custody_movements (
          id, trade_id, member_id, participant_kind, participant_label,
          product_id, warehouse_code, movement_type, quantity_delta
        ) SELECT ?, trade.id, trade.buyer_member_id, 'MEMBER', member.display_name,
          trade.product_id, trade.warehouse_code, 'EXCHANGE_RECEIPT', trade.quantity
        FROM exchange_trades trade
        JOIN team_members member ON member.id = trade.buyer_member_id
        WHERE trade.id = ? AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), context.tradeId, projectionToken),
      payoutLiabilityInsertStatement(db, liability, projectionToken),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM payout_liabilities liability
        WHERE liability.id = ?
          AND liability.source_type = ? AND liability.source_id = ?
          AND liability.beneficiary_kind = ?
          AND liability.beneficiary_member_id IS ?
          AND liability.beneficiary_reference = ?
          AND liability.buyer_amount_cents IS ?
          AND liability.gross_amount_cents = ?
          AND liability.commission_cents = ?
          AND liability.payment_cost_cents = ?
          AND liability.tax_cents = ? AND liability.handling_cents = ?
          AND liability.amount_cents = ? AND liability.currency = ?
          AND liability.runtime_mode = ? AND liability.status = 'RECORDED'
          AND liability.originating_command_id = ?
          AND liability.payout_command_id IS NULL
          AND liability.evidence_sha256 = ?
      )`, [
        liability.id,
        liability.sourceType,
        liability.sourceId,
        liability.beneficiaryKind,
        liability.beneficiaryMemberId,
        liability.beneficiaryReference,
        liability.buyerAmountCents,
        liability.grossAmountCents,
        liability.commissionCents,
        liability.paymentCostCents,
        liability.taxCents,
        liability.handlingCents,
        liability.amountCents,
        liability.currency,
        liability.runtimeMode,
        liability.originatingCommandId,
        liability.evidenceSha256,
      ]),
      db.prepare(`
        UPDATE exchange_trades
        SET payment_provider = ?, payment_reference = ?,
          failure_code = NULL, status = 'ALLOCATED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM payout_liabilities liability
            WHERE liability.source_type = 'EXCHANGE_TRADE'
              AND liability.source_id = exchange_trades.id
              AND liability.originating_command_id = ?
              AND liability.buyer_amount_cents = exchange_trades.total_cents
              AND liability.gross_amount_cents = exchange_trades.merchandise_subtotal_cents
              AND liability.amount_cents = exchange_trades.seller_proceeds_cents
              AND liability.commission_cents = exchange_trades.commission_cents
              AND liability.payment_cost_cents = exchange_trades.payment_cost_cents
              AND liability.tax_cents = exchange_trades.tax_cents
              AND liability.handling_cents = exchange_trades.handling_cents
              AND liability.runtime_mode = exchange_trades.runtime_mode
              AND liability.status = 'RECORDED'
              AND liability.payout_command_id IS NULL
          )
      `).bind(providerName, captureReference, context.tradeId, projectionToken, fence.command.id),
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'SETTLED', settled_at = ?, updated_at = ?
        WHERE trade_id = ? AND state = 'CAPTURED'
          AND capture_command_id = ? AND capture_reference = ?
          AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM exchange_trades trade
            WHERE trade.id = ? AND trade.status = 'ALLOCATED'
              AND trade.payment_reference = ?
          )
      `).bind(
        prepared.transitionAt,
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        captureReference,
        projectionToken,
        context.tradeId,
        captureReference,
      ),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, buyer_member_id, ?, 'CUSTODY',
          quantity || ' sealed boxes acquired in the Vault Exchange',
          'Payment captured · exact lots allocated', 'exchange_trade', id
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-buyer:${context.tradeId}:v18`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        ) SELECT ?, listing.seller_member_id, ?, 'PAYMENT',
          trade.quantity || ' sealed boxes sold in the Vault Exchange',
          '3% commission recorded · seller liability created', 'exchange_trade', trade.id
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE trade.id = ? AND trade.status = 'ALLOCATED'
          AND listing.seller_member_id IS NOT NULL
          AND ${projectionGuardSql()}
      `).bind(crypto.randomUUID(), `exchange-trade-seller:${context.tradeId}:v18`, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_CAPTURED_AND_SETTLED', ?
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:settled:v18`,
        JSON.stringify({
          buyerAmountCents: context.totalCents,
          captureCommandId: fence.command.id,
          commissionCents: context.commissionCents,
          payoutLiabilityId: liability.id,
          sellerProceedsCents: context.sellerProceedsCents,
          tradeId: context.tradeId,
        }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_CAPTURED_AND_SETTLED',
          'exchange_trade', id, 'SUCCEEDED', ?
        FROM exchange_trades WHERE id = ? AND status = 'ALLOCATED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({
          captureCommandId: fence.command.id,
          exactLotsAllocated: true,
          fundsCaptured: true,
          payoutCreated: false,
          payoutLiabilityId: liability.id,
          provider: providerName,
        }),
        context.tradeId,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM exchange_settlement_states settlement
        JOIN exchange_trades trade ON trade.id = settlement.trade_id
        JOIN payout_liabilities liability
          ON liability.source_type = 'EXCHANGE_TRADE'
          AND liability.source_id = trade.id
        WHERE settlement.trade_id = ? AND settlement.state = 'SETTLED'
          AND settlement.capture_command_id = ?
          AND trade.status = 'ALLOCATED'
          AND liability.originating_command_id = ?
          AND liability.payout_command_id IS NULL
      )`, [context.tradeId, fence.command.id, fence.command.id]),
    );
  } else if (prepared.status === "REJECTED") {
    const voidCommand = await prepareWorkflowCommand({
      workflowType: "EXCHANGE_TRADE",
      aggregateId: context.tradeId,
      actorMemberId: context.buyerMemberId,
      requestId: crypto.randomUUID(),
      runtimeMode: context.runtimeMode,
      businessDate: context.businessDate,
      dedupeKey: `exchange-trade:${context.tradeId}:payment-void:v1`,
      predecessorCommandId: fence.command.id,
      compensatesCommandId: context.settlementAuthorizationCommandId,
      commandType: "PAYMENT_VOID",
      payload: {
        authorizationReference: context.settlementAuthorizationReference,
        reasonCode: "CAPTURE_REJECTED",
        tradeId: context.tradeId,
      },
      fromState: "PAYMENT_CAPTURE_REJECTED",
      expectedState: "PAYMENT_VOID_PENDING",
      successState: "PAYMENT_VOIDED",
      rejectionState: "PAYMENT_VOID_REJECTED",
      requestSource: "SYSTEM",
      requestReasonCode: "CAPTURE_REJECTED_VOID_REQUIRED",
      requestDetail: {
        captureCommandId: fence.command.id,
        exactLotEscrowRetained: true,
      },
      now: prepared.transitionAt,
    });
    const voidStatements = workflowEnqueueStatementsGuarded(db, voidCommand, projectionToken);
    if (!voidStatements[0] || !voidStatements[1]) {
      throw new WorkflowCommandError("VOID_COMMAND_NOT_PREPARED", "Capture rejection did not prepare a complete void command.");
    }
    statements.push(
      db.prepare(`
        UPDATE exchange_settlement_states
        SET failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'CAPTURE_PENDING'
          AND capture_command_id = ? AND ${projectionGuardSql()}
      `).bind(fence.command.id, prepared.transitionAt, context.tradeId, fence.command.id, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_CAPTURE_REJECTED_VOID_REQUIRED', ?
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:capture-rejected:v18`,
        JSON.stringify({
          captureCommandId: fence.command.id,
          escrowRetained: true,
          tradeId: context.tradeId,
          voidCommandId: voidCommand.command.id,
        }),
        context.tradeId,
        projectionToken,
      ),
      terminalEvent,
      voidStatements[0],
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'VOID_PENDING', compensation_command_id = ?, updated_at = ?
        WHERE trade_id = ? AND state = 'CAPTURE_PENDING'
          AND capture_command_id = ? AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM workflow_commands command
            WHERE command.id = ? AND command.status = 'PENDING'
              AND command.command_type = 'PAYMENT_VOID'
              AND command.compensates_command_id = ?
          )
      `).bind(
        voidCommand.command.id,
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        projectionToken,
        voidCommand.command.id,
        context.settlementAuthorizationCommandId,
      ),
      voidStatements[1],
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM exchange_settlement_states settlement
        JOIN workflow_commands command ON command.id = settlement.compensation_command_id
        WHERE settlement.trade_id = ? AND settlement.state = 'VOID_PENDING'
          AND command.command_type = 'PAYMENT_VOID' AND command.status = 'PENDING'
      )`, [context.tradeId]),
    );
  } else {
    statements.push(
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'CAPTURE_PENDING'
          AND capture_command_id = ? AND ${projectionGuardSql()}
      `).bind(fence.command.id, prepared.transitionAt, context.tradeId, fence.command.id, projectionToken),
      db.prepare(`
        UPDATE exchange_trades
        SET status = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(fence.command.id, context.tradeId, projectionToken),
      terminalEvent,
    );
  }

  if (prepared.status === "SUCCEEDED") statements.push(terminalEvent);
  const results = await db.batch(statements);
  const projected = await db.prepare("SELECT status FROM exchange_trades WHERE id = ?")
    .bind(context.tradeId).first<{ status: string }>();
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.tradeStatus,
  };
}

type ExchangeCaptureRecoveryContext = {
  commandStatus: string;
  projectionStatus: string | null;
  projectionEvidenceSha256: string | null;
  tradeStatus: string;
  tradeId: string;
  listingId: string;
  buyerMemberId: string;
  quantity: number;
  totalCents: number;
  runtimeMode: "PILOT" | "PRODUCTION";
  businessDate: string;
  escrowAccountId: string;
  escrowBoxes: number;
  settlementState: string;
  settlementAuthorizationCommandId: string;
  settlementCaptureCommandId: string;
  settlementAuthorizationReference: string;
  settlementCaptureReference: string | null;
  payoutLiabilityCount: number;
  custodyMovementCount: number;
};

/**
 * A provider-confirmed capture is never downgraded to an unknown outcome. If
 * the normal allocation projection cannot complete, this projector records
 * the captured funds, retains exact-lot escrow, and atomically queues a full
 * refund from the same immutable provider outcome.
 */
export async function recoverExchangeCaptureWithRefund(
  db: D1Database,
  fence: DispatchFence,
  outcome: Extract<WorkflowOutcome, { kind: "SUCCEEDED" }>,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> & { failureCode?: string } = {},
): Promise<FinalizationResult> {
  assertExchangeCaptureFence(fence);
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.quantity, trade.total_cents AS totalCents,
      trade.runtime_mode AS runtimeMode, trade.business_date AS businessDate,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.capture_command_id AS settlementCaptureCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference,
      settlement.capture_reference AS settlementCaptureReference,
      (SELECT COUNT(*) FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE'
          AND liability.source_id = trade.id) AS payoutLiabilityCount,
      (SELECT COUNT(*) FROM exchange_custody_movements movement
        WHERE movement.trade_id = trade.id) AS custodyMovementCount
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeCaptureRecoveryContext>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_CAPTURE_RECOVERY_CONTEXT_MISSING", "The captured Exchange recovery context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.totalCents) !== Number(fence.command.amountCents)
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "CAPTURE_PENDING"
    || context.settlementCaptureCommandId !== fence.command.id
    || context.settlementCaptureReference !== null
    || Number(context.escrowBoxes) !== Number(context.quantity)
    || Number(context.payoutLiabilityCount) !== 0
    || Number(context.custodyMovementCount) !== 0
  ) {
    throw new WorkflowCommandError(
      "EXCHANGE_CAPTURE_RECOVERY_CONTEXT_MISMATCH",
      "Captured-funds recovery requires untouched exact-lot escrow and no seller liability or custody allocation.",
    );
  }
  const providerName = normalizeProviderName(input.providerName);
  const captureReference = outcome.providerReference ?? null;
  if (!captureReference) {
    throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Captured-funds recovery requires an opaque capture reference.");
  }
  const failureCode = input.failureCode ?? "CAPTURE_PROJECTION_FAILED";
  if (!/^[A-Z][A-Z0-9_]{2,79}$/.test(failureCode)) {
    throw new WorkflowCommandError("INVALID_RECOVERY_REASON", "The captured-funds recovery reason is invalid.");
  }
  const refund = await prepareWorkflowCommand({
    workflowType: "EXCHANGE_TRADE",
    aggregateId: context.tradeId,
    actorMemberId: context.buyerMemberId,
    requestId: crypto.randomUUID(),
    runtimeMode: context.runtimeMode,
    businessDate: context.businessDate,
    dedupeKey: `exchange-trade:${context.tradeId}:payment-refund:v1`,
    predecessorCommandId: fence.command.id,
    compensatesCommandId: fence.command.id,
    commandType: "PAYMENT_REFUND",
    payload: {
      amountCents: Number(context.totalCents),
      captureReference,
      currency: "USD",
      reasonCode: failureCode,
      tradeId: context.tradeId,
    },
    fromState: "PAYMENT_CAPTURED",
    expectedState: "PAYMENT_REFUND_PENDING",
    successState: "PAYMENT_REFUNDED",
    rejectionState: "PAYMENT_REFUND_REJECTED",
    amountCents: Number(context.totalCents),
    currency: "USD",
    requestSource: "SYSTEM",
    requestReasonCode: "CAPTURED_FUNDS_REFUND_REQUIRED",
    requestDetail: {
      captureCommandId: fence.command.id,
      captureEvidenceSha256: prepared.evidenceSha256,
      exactLotEscrowRetained: true,
      failureCode,
    },
    now: prepared.transitionAt,
  });
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const refundStatements = workflowEnqueueStatementsGuarded(db, refund, projectionToken);
  const terminalEvent = prepared.statements[1];
  if (!refundStatements[0] || !refundStatements[1] || !terminalEvent) {
    throw new WorkflowCommandError("REFUND_COMMAND_NOT_PREPARED", "Captured-funds recovery did not prepare a complete refund command.");
  }
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
    db.prepare(`
      INSERT INTO exchange_payment_events (
        id, trade_id, command_id, event_type, amount_cents,
        provider, provider_reference, evidence_sha256, occurred_at
      )
      SELECT ?, trade.id, command.id, 'CAPTURED', trade.total_cents,
        ?, command.provider_reference, command.result_sha256, ?
      FROM exchange_trades trade
      JOIN workflow_commands command ON command.aggregate_id = trade.id
      WHERE command.id = ? AND command.status = 'SUCCEEDED'
        AND trade.id = ? AND trade.status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      providerName,
      prepared.transitionAt,
      fence.command.id,
      context.tradeId,
      projectionToken,
    ),
    db.prepare(`
      UPDATE exchange_settlement_states
      SET state = 'CAPTURED', capture_reference = ?, captured_at = ?,
        failure_code = NULL, updated_at = ?
      WHERE trade_id = ? AND state = 'CAPTURE_PENDING'
        AND capture_command_id = ? AND ${projectionGuardSql()}
        AND EXISTS (
          SELECT 1 FROM exchange_payment_events payment
          WHERE payment.trade_id = ? AND payment.command_id = ?
            AND payment.event_type = 'CAPTURED'
            AND payment.provider_reference = ?
        )
    `).bind(
      captureReference,
      prepared.transitionAt,
      prepared.transitionAt,
      context.tradeId,
      fence.command.id,
      projectionToken,
      context.tradeId,
      fence.command.id,
      captureReference,
    ),
    db.prepare(`
      UPDATE exchange_trades
      SET payment_provider = ?, payment_reference = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
    `).bind(providerName, captureReference, context.tradeId, projectionToken),
    refundStatements[0],
    db.prepare(`
      UPDATE exchange_settlement_states
      SET state = 'REFUND_PENDING', compensation_command_id = ?,
        failure_code = ?, updated_at = ?
      WHERE trade_id = ? AND state = 'CAPTURED'
        AND capture_command_id = ? AND capture_reference = ?
        AND ${projectionGuardSql()}
        AND EXISTS (
          SELECT 1 FROM workflow_commands command
          WHERE command.id = ? AND command.status = 'PENDING'
            AND command.command_type = 'PAYMENT_REFUND'
            AND command.predecessor_command_id = ?
            AND command.compensates_command_id = ?
        )
    `).bind(
      refund.command.id,
      failureCode,
      prepared.transitionAt,
      context.tradeId,
      fence.command.id,
      captureReference,
      projectionToken,
      refund.command.id,
      fence.command.id,
      fence.command.id,
    ),
    terminalEvent,
    refundStatements[1],
    db.prepare(`
      INSERT OR IGNORE INTO integration_outbox (
        id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
      ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_CAPTURED_REFUND_REQUIRED', ?
      FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      `exchange-trade:${context.tradeId}:captured-refund-required:v18`,
      JSON.stringify({
        captureCommandId: fence.command.id,
        escrowRetained: true,
        failureCode,
        refundCommandId: refund.command.id,
        tradeId: context.tradeId,
      }),
      context.tradeId,
      projectionToken,
    ),
    db.prepare(`
      INSERT INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, buyer_member_id, 'SYSTEM', 'EXCHANGE_CAPTURED_REFUND_REQUIRED',
        'exchange_trade', id, 'SUCCEEDED', ?
      FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
        AND ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      fence.command.requestId,
      JSON.stringify({
        captureCommandId: fence.command.id,
        exactLotEscrowRetained: true,
        failureCode,
        provider: providerName,
        refundCommandId: refund.command.id,
      }),
      context.tradeId,
      projectionToken,
    ),
    projectionAssertion(db, projectionToken, `EXISTS (
      SELECT 1
      FROM exchange_settlement_states settlement
      JOIN workflow_commands refund ON refund.id = settlement.compensation_command_id
      JOIN exchange_payment_events capture ON capture.command_id = settlement.capture_command_id
      WHERE settlement.trade_id = ? AND settlement.state = 'REFUND_PENDING'
        AND settlement.capture_command_id = ? AND settlement.capture_reference = ?
        AND refund.command_type = 'PAYMENT_REFUND' AND refund.status = 'PENDING'
        AND refund.compensates_command_id = settlement.capture_command_id
        AND capture.event_type = 'CAPTURED'
        AND NOT EXISTS (
          SELECT 1 FROM payout_liabilities liability
          WHERE liability.source_type = 'EXCHANGE_TRADE'
            AND liability.source_id = settlement.trade_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM exchange_custody_movements movement
          WHERE movement.trade_id = settlement.trade_id
        )
    )`, [context.tradeId, fence.command.id, captureReference]),
  ];
  const results = await db.batch(statements);
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: context.tradeStatus,
  };
}

type ExchangeVoidContext = ExchangeAuthorizationContext & {
  settlementState: string;
  settlementAuthorizationCommandId: string;
  settlementCaptureCommandId: string;
  settlementCompensationCommandId: string | null;
  settlementAuthorizationReference: string;
};

export async function finalizeExchangeVoidOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> = {},
): Promise<FinalizationResult> {
  assertExchangeVoidFence(fence);
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.product_id AS productId, trade.quantity,
      trade.total_cents AS totalCents, trade.runtime_mode AS runtimeMode,
      trade.business_date AS businessDate, trade.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      listing.seller_kind AS sellerKind,
      listing.seller_member_id AS sellerMemberId,
      listing.seller_label AS sellerLabel, listing.status AS listingStatus,
      listing.quantity_available AS listingQuantityAvailable,
      listing.quantity_listed AS listingQuantityListed,
      seller_position.sealed_boxes AS sellerPositionBoxes,
      seller_position.total_cost_cents AS sellerPositionCostCents,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.capture_command_id AS settlementCaptureCommandId,
      settlement.compensation_command_id AS settlementCompensationCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN custody_positions seller_position
      ON seller_position.member_id = listing.seller_member_id
      AND seller_position.product_id = trade.product_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeVoidContext>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_VOID_CONTEXT_MISSING", "The V18 Exchange void context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "VOID_PENDING"
    || context.settlementCompensationCommandId !== fence.command.id
    || context.settlementAuthorizationCommandId !== fence.command.compensatesCommandId
    || context.settlementCaptureCommandId !== fence.command.predecessorCommandId
    || Number(context.escrowBoxes) !== Number(context.quantity)
  ) {
    throw new WorkflowCommandError("EXCHANGE_VOID_CONTEXT_MISMATCH", "Void compensation and retained exact-lot escrow are not aligned.");
  }
  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.tradeStatus,
    };
  }
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("EXCHANGE_VOID_EVENT_MISSING", "A terminal void outcome requires a state event.");
  }
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];
  if (prepared.status === "SUCCEEDED") {
    const providerName = normalizeProviderName(input.providerName);
    const voidReference = outcome.kind === "SUCCEEDED" ? outcome.providerReference ?? null : null;
    if (!voidReference) {
      throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Void success requires an opaque provider reference.");
    }
    const originals = (await db.prepare(`
      SELECT original.id, original.lot_id AS lotId,
        original.from_account_id AS fromAccountId,
        original.to_account_id AS toAccountId, original.quantity,
        original.released_cost_cents AS releasedCostCents,
        original.received_cost_cents AS receivedCostCents,
        reversal.id AS reversalId
      FROM custody_lot_transfers original
      LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
      WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
        AND original.correlation_id = ? AND original.reversal_of_id IS NULL
      ORDER BY original.occurred_at, original.id
    `).bind(context.tradeId).all<EscrowTransfer>()).results ?? [];
    assertOriginals(originals, Number(context.quantity), "Exchange");
    const restoredStatus = context.listingStatus === "SOLD_OUT" ? "ACTIVE" : context.listingStatus;
    const restoredQuantity = Number(context.listingQuantityAvailable) + Number(context.quantity);
    if (restoredQuantity > Number(context.listingQuantityListed)) {
      throw new WorkflowCommandError("LISTING_RESTORE_MISMATCH", "The voided trade would over-restore listing inventory.");
    }
    statements.push(
      db.prepare(`
        INSERT INTO exchange_payment_events (
          id, trade_id, command_id, event_type, amount_cents,
          provider, provider_reference, evidence_sha256, occurred_at
        )
        SELECT ?, trade.id, command.id, 'VOIDED', trade.total_cents,
          ?, command.provider_reference, command.result_sha256, ?
        FROM exchange_trades trade
        JOIN workflow_commands command ON command.aggregate_id = trade.id
        WHERE command.id = ? AND command.status = 'SUCCEEDED'
          AND trade.id = ? AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        providerName,
        prepared.transitionAt,
        fence.command.id,
        context.tradeId,
        projectionToken,
      ),
      ...await reversalStatements({
        db,
        projectionToken,
        aggregateId: context.tradeId,
        requestId: fence.command.requestId,
        actorMemberId: context.buyerMemberId,
        occurredAt: prepared.transitionAt,
        dedupePrefix: `exchange-trade:${context.tradeId}:voided:reverse`,
        originals,
      }),
      db.prepare(`
        UPDATE exchange_listings
        SET quantity_available = ?, status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND quantity_available = ? AND status = ?
          AND ${projectionGuardSql()}
      `).bind(
        restoredQuantity,
        restoredStatus,
        context.listingId,
        Number(context.listingQuantityAvailable),
        context.listingStatus,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM exchange_listings
        WHERE id = ? AND quantity_available = ? AND status = ?
      )`, [context.listingId, restoredQuantity, restoredStatus]),
      db.prepare(`
        UPDATE exchange_trades
        SET payment_provider = ?, payment_reference = ?,
          failure_code = COALESCE(failure_code, 'CAPTURE_REJECTED'),
          status = 'FAILED_RELEASED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
          AND COALESCE((
            SELECT SUM(balance.sealed_boxes)
            FROM custody_lot_balances balance
            WHERE balance.account_id = ?
          ), 0) = 0
      `).bind(providerName, voidReference, context.tradeId, projectionToken, context.escrowAccountId),
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'FAILED_RELEASED', failure_code = COALESCE(failure_code, 'CAPTURE_REJECTED'),
          updated_at = ?
        WHERE trade_id = ? AND state = 'VOID_PENDING'
          AND compensation_command_id = ? AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM exchange_trades trade
            WHERE trade.id = ? AND trade.status = 'FAILED_RELEASED'
          )
      `).bind(prepared.transitionAt, context.tradeId, fence.command.id, projectionToken, context.tradeId),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_VOIDED_AND_RELEASED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:voided-released:v18`,
        JSON.stringify({ escrowReleased: true, tradeId: context.tradeId, voidCommandId: fence.command.id }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_VOIDED_AND_RELEASED',
          'exchange_trade', id, 'SUCCEEDED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, exactLotEscrowReleased: true, provider: providerName }),
        context.tradeId,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1
        FROM exchange_trades trade
        JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
        JOIN workflow_commands command ON command.id = settlement.compensation_command_id
        JOIN exchange_payment_events payment ON payment.command_id = command.id
        WHERE trade.id = ? AND trade.status = 'FAILED_RELEASED'
          AND settlement.state = 'FAILED_RELEASED'
          AND command.id = ? AND command.command_type = 'PAYMENT_VOID'
          AND command.status = 'SUCCEEDED'
          AND payment.event_type = 'VOIDED'
          AND payment.provider_reference = command.provider_reference
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_balances balance
            WHERE balance.account_id = ? AND balance.sealed_boxes > 0
          )
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_transfers original
            LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
            WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
              AND original.correlation_id = trade.id
              AND original.reversal_of_id IS NULL
              AND reversal.id IS NULL
          )
          AND NOT EXISTS (
            SELECT 1 FROM payout_liabilities liability
            WHERE liability.source_type = 'EXCHANGE_TRADE'
              AND liability.source_id = trade.id
          )
      )`, [context.tradeId, fence.command.id, context.escrowAccountId]),
      terminalEvent,
    );
  } else {
    statements.push(
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'VOID_PENDING'
          AND compensation_command_id = ? AND ${projectionGuardSql()}
      `).bind(fence.command.id, prepared.transitionAt, context.tradeId, fence.command.id, projectionToken),
      db.prepare(`
        UPDATE exchange_trades
        SET status = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(fence.command.id, context.tradeId, projectionToken),
      terminalEvent,
    );
  }
  const results = await db.batch(statements);
  const projected = await db.prepare("SELECT status FROM exchange_trades WHERE id = ?")
    .bind(context.tradeId).first<{ status: string }>();
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.tradeStatus,
  };
}

type ExchangeRefundContext = ExchangeAuthorizationContext & {
  settlementState: string;
  settlementAuthorizationCommandId: string;
  settlementCaptureCommandId: string;
  settlementCompensationCommandId: string;
  settlementAuthorizationReference: string;
  settlementCaptureReference: string;
  settlementFailureCode: string;
  settlementCapturedAt: number;
  captureCommandStatus: string;
  captureProviderReference: string;
  payoutLiabilityCount: number;
  custodyMovementCount: number;
};

export async function finalizeExchangeRefundOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: Omit<FinalizerInput, "authorizationExpiresAt"> = {},
): Promise<FinalizationResult> {
  assertExchangeRefundFence(fence);
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      trade.status AS tradeStatus, trade.id AS tradeId,
      trade.listing_id AS listingId, trade.buyer_member_id AS buyerMemberId,
      trade.product_id AS productId, trade.quantity,
      trade.total_cents AS totalCents, trade.runtime_mode AS runtimeMode,
      trade.business_date AS businessDate, trade.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      listing.seller_kind AS sellerKind,
      listing.seller_member_id AS sellerMemberId,
      listing.seller_label AS sellerLabel, listing.status AS listingStatus,
      listing.quantity_available AS listingQuantityAvailable,
      listing.quantity_listed AS listingQuantityListed,
      seller_position.sealed_boxes AS sellerPositionBoxes,
      seller_position.total_cost_cents AS sellerPositionCostCents,
      settlement.state AS settlementState,
      settlement.authorization_command_id AS settlementAuthorizationCommandId,
      settlement.capture_command_id AS settlementCaptureCommandId,
      settlement.compensation_command_id AS settlementCompensationCommandId,
      settlement.authorization_reference AS settlementAuthorizationReference,
      settlement.capture_reference AS settlementCaptureReference,
      settlement.failure_code AS settlementFailureCode,
      settlement.captured_at AS settlementCapturedAt,
      capture.status AS captureCommandStatus,
      capture.provider_reference AS captureProviderReference,
      (SELECT COUNT(*) FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE'
          AND liability.source_id = trade.id) AS payoutLiabilityCount,
      (SELECT COUNT(*) FROM exchange_custody_movements movement
        WHERE movement.trade_id = trade.id) AS custodyMovementCount
    FROM workflow_commands command
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN workflow_commands capture ON capture.id = settlement.capture_command_id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    LEFT JOIN custody_positions seller_position
      ON seller_position.member_id = listing.seller_member_id
      AND seller_position.product_id = trade.product_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(fence.command.id).first<ExchangeRefundContext>();
  if (!context) {
    throw new WorkflowCommandError("EXCHANGE_REFUND_CONTEXT_MISSING", "The V18 Exchange refund context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.tradeStatus };
  }
  if (
    context.tradeId !== fence.command.aggregateId
    || context.buyerMemberId !== fence.command.actorMemberId
    || context.runtimeMode !== fence.command.runtimeMode
    || context.businessDate !== fence.command.businessDate
    || Number(context.totalCents) !== Number(fence.command.amountCents)
    || context.tradeStatus !== "PROCESSING"
    || context.settlementState !== "REFUND_PENDING"
    || context.settlementCompensationCommandId !== fence.command.id
    || context.settlementCaptureCommandId !== fence.command.predecessorCommandId
    || context.settlementCaptureCommandId !== fence.command.compensatesCommandId
    || context.captureCommandStatus !== "SUCCEEDED"
    || context.captureProviderReference !== context.settlementCaptureReference
    || !context.settlementCaptureReference
    || !Number.isSafeInteger(Number(context.settlementCapturedAt))
    || Number(context.escrowBoxes) !== Number(context.quantity)
    || Number(context.payoutLiabilityCount) !== 0
    || Number(context.custodyMovementCount) !== 0
  ) {
    throw new WorkflowCommandError(
      "EXCHANGE_REFUND_CONTEXT_MISMATCH",
      "Refund compensation, captured funds and untouched exact-lot escrow are not aligned.",
    );
  }
  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.tradeStatus,
    };
  }
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("EXCHANGE_REFUND_EVENT_MISSING", "A terminal refund outcome requires a state event.");
  }
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];
  if (prepared.status === "SUCCEEDED") {
    const providerName = normalizeProviderName(input.providerName);
    const refundReference = outcome.kind === "SUCCEEDED" ? outcome.providerReference ?? null : null;
    if (!refundReference) {
      throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Refund success requires an opaque provider reference.");
    }
    const originals = (await db.prepare(`
      SELECT original.id, original.lot_id AS lotId,
        original.from_account_id AS fromAccountId,
        original.to_account_id AS toAccountId, original.quantity,
        original.released_cost_cents AS releasedCostCents,
        original.received_cost_cents AS receivedCostCents,
        reversal.id AS reversalId
      FROM custody_lot_transfers original
      LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
      WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
        AND original.correlation_id = ? AND original.reversal_of_id IS NULL
      ORDER BY original.occurred_at, original.id
    `).bind(context.tradeId).all<EscrowTransfer>()).results ?? [];
    assertOriginals(originals, Number(context.quantity), "Exchange");
    const restoredStatus = context.listingStatus === "SOLD_OUT" ? "ACTIVE" : context.listingStatus;
    const restoredQuantity = Number(context.listingQuantityAvailable) + Number(context.quantity);
    if (restoredQuantity > Number(context.listingQuantityListed)) {
      throw new WorkflowCommandError("LISTING_RESTORE_MISMATCH", "The refunded trade would over-restore listing inventory.");
    }
    statements.push(
      db.prepare(`
        INSERT INTO exchange_payment_events (
          id, trade_id, command_id, event_type, amount_cents,
          provider, provider_reference, evidence_sha256, occurred_at
        )
        SELECT ?, trade.id, command.id, 'REFUNDED', trade.total_cents,
          ?, command.provider_reference, command.result_sha256, ?
        FROM exchange_trades trade
        JOIN workflow_commands command ON command.aggregate_id = trade.id
        WHERE command.id = ? AND command.status = 'SUCCEEDED'
          AND trade.id = ? AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        providerName,
        prepared.transitionAt,
        fence.command.id,
        context.tradeId,
        projectionToken,
      ),
      ...await reversalStatements({
        db,
        projectionToken,
        aggregateId: context.tradeId,
        requestId: fence.command.requestId,
        actorMemberId: context.buyerMemberId,
        occurredAt: prepared.transitionAt,
        dedupePrefix: `exchange-trade:${context.tradeId}:refunded:reverse`,
        originals,
      }),
      db.prepare(`
        UPDATE exchange_listings
        SET quantity_available = ?, status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND quantity_available = ? AND status = ?
          AND ${projectionGuardSql()}
      `).bind(
        restoredQuantity,
        restoredStatus,
        context.listingId,
        Number(context.listingQuantityAvailable),
        context.listingStatus,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1 FROM exchange_listings
        WHERE id = ? AND quantity_available = ? AND status = ?
      )`, [context.listingId, restoredQuantity, restoredStatus]),
      db.prepare(`
        UPDATE exchange_trades
        SET failure_code = COALESCE(failure_code, ?),
          status = 'FAILED_RELEASED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING'
          AND payment_reference = ? AND ${projectionGuardSql()}
          AND COALESCE((
            SELECT SUM(balance.sealed_boxes)
            FROM custody_lot_balances balance
            WHERE balance.account_id = ?
          ), 0) = 0
      `).bind(
        context.settlementFailureCode,
        context.tradeId,
        context.settlementCaptureReference,
        projectionToken,
        context.escrowAccountId,
      ),
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'FAILED_RELEASED', updated_at = ?
        WHERE trade_id = ? AND state = 'REFUND_PENDING'
          AND compensation_command_id = ? AND capture_reference = ?
          AND captured_at = ? AND ${projectionGuardSql()}
          AND EXISTS (
            SELECT 1 FROM exchange_trades trade
            WHERE trade.id = ? AND trade.status = 'FAILED_RELEASED'
          )
      `).bind(
        prepared.transitionAt,
        context.tradeId,
        fence.command.id,
        context.settlementCaptureReference,
        context.settlementCapturedAt,
        projectionToken,
        context.tradeId,
      ),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_REFUNDED_AND_RELEASED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:refunded-released:v18`,
        JSON.stringify({
          captureCommandId: context.settlementCaptureCommandId,
          escrowReleased: true,
          refundCommandId: fence.command.id,
          tradeId: context.tradeId,
        }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_REFUNDED_AND_RELEASED',
          'exchange_trade', id, 'SUCCEEDED', ?
        FROM exchange_trades WHERE id = ? AND status = 'FAILED_RELEASED'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, exactLotEscrowReleased: true, provider: providerName }),
        context.tradeId,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1
        FROM exchange_trades trade
        JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
        JOIN workflow_commands command ON command.id = settlement.compensation_command_id
        JOIN exchange_payment_events refund ON refund.command_id = command.id
        JOIN exchange_payment_events capture ON capture.command_id = settlement.capture_command_id
        WHERE trade.id = ? AND trade.status = 'FAILED_RELEASED'
          AND settlement.state = 'FAILED_RELEASED'
          AND settlement.capture_reference = capture.provider_reference
          AND settlement.captured_at IS NOT NULL AND settlement.settled_at IS NULL
          AND command.id = ? AND command.command_type = 'PAYMENT_REFUND'
          AND command.compensates_command_id = settlement.capture_command_id
          AND command.status = 'SUCCEEDED'
          AND refund.event_type = 'REFUNDED'
          AND refund.provider_reference = command.provider_reference
          AND capture.event_type = 'CAPTURED'
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_balances balance
            WHERE balance.account_id = ? AND balance.sealed_boxes > 0
          )
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_transfers original
            LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
            WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
              AND original.correlation_id = trade.id
              AND original.reversal_of_id IS NULL AND reversal.id IS NULL
          )
          AND NOT EXISTS (
            SELECT 1 FROM payout_liabilities liability
            WHERE liability.source_type = 'EXCHANGE_TRADE'
              AND liability.source_id = trade.id
          )
      )`, [context.tradeId, fence.command.id, context.escrowAccountId]),
      terminalEvent,
    );
  } else {
    statements.push(
      db.prepare(`
        UPDATE exchange_settlement_states
        SET state = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = ?
        WHERE trade_id = ? AND state = 'REFUND_PENDING'
          AND compensation_command_id = ? AND ${projectionGuardSql()}
      `).bind(fence.command.id, prepared.transitionAt, context.tradeId, fence.command.id, projectionToken),
      db.prepare(`
        UPDATE exchange_trades
        SET status = 'MANUAL_REVIEW',
          failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING' AND ${projectionGuardSql()}
      `).bind(fence.command.id, context.tradeId, projectionToken),
      db.prepare(`
        INSERT OR IGNORE INTO integration_outbox (
          id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
        ) SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_REFUND_REJECTED_REVIEW_REQUIRED', ?
        FROM exchange_trades WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${context.tradeId}:refund-rejected:v18`,
        JSON.stringify({
          captureCommandId: context.settlementCaptureCommandId,
          escrowRetained: true,
          refundCommandId: fence.command.id,
          tradeId: context.tradeId,
        }),
        context.tradeId,
        projectionToken,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, buyer_member_id, 'PROVIDER', 'EXCHANGE_REFUND_REJECTED',
          'exchange_trade', id, 'FAILED', ?
        FROM exchange_trades WHERE id = ? AND status = 'MANUAL_REVIEW'
          AND ${projectionGuardSql()}
      `).bind(
        crypto.randomUUID(),
        fence.command.requestId,
        JSON.stringify({ commandId: fence.command.id, exactLotEscrowRetained: true }),
        context.tradeId,
        projectionToken,
      ),
      projectionAssertion(db, projectionToken, `EXISTS (
        SELECT 1
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
        JOIN workflow_commands refund ON refund.id = settlement.compensation_command_id
        JOIN exchange_payment_events capture ON capture.command_id = settlement.capture_command_id
        WHERE trade.id = ? AND trade.status = 'MANUAL_REVIEW'
          AND settlement.state = 'MANUAL_REVIEW'
          AND refund.id = ? AND refund.status IN ('REJECTED', 'DEAD_LETTER', 'RECONCILIATION_REQUIRED')
          AND settlement.failure_code = refund.last_error_code
          AND capture.event_type = 'CAPTURED'
          AND capture.provider_reference = settlement.capture_reference
          AND listing.status = ? AND listing.quantity_available = ?
          AND COALESCE((
            SELECT SUM(balance.sealed_boxes)
            FROM custody_lot_balances balance
            WHERE balance.account_id = ?
          ), 0) = ?
          AND NOT EXISTS (
            SELECT 1 FROM payout_liabilities liability
            WHERE liability.source_type = 'EXCHANGE_TRADE'
              AND liability.source_id = trade.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM exchange_custody_movements movement
            WHERE movement.trade_id = trade.id
          )
      )`, [
        context.tradeId,
        fence.command.id,
        context.listingStatus,
        Number(context.listingQuantityAvailable),
        context.escrowAccountId,
        Number(context.quantity),
      ]),
      terminalEvent,
    );
  }
  const results = await db.batch(statements);
  const projected = await db.prepare("SELECT status FROM exchange_trades WHERE id = ?")
    .bind(context.tradeId).first<{ status: string }>();
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.tradeStatus,
  };
}

export async function finalizeWorkflowTerminalOutcome(input: {
  db: D1Database;
  fence: DispatchFence;
  outcome: Extract<WorkflowOutcome, { kind: "SUCCEEDED" | "REJECTED" }>;
  source: WorkflowOutcomeSource;
  now: number;
}): Promise<{ applied: boolean }> {
  const providerName = typeof input.outcome.result.provider === "string"
    ? input.outcome.result.provider
    : "Configured provider";
  if (input.fence.command.workflowType === "ORDER"
    && input.fence.command.commandType === "PAYMENT_AUTHORIZE") {
    const authorizationExpiresAt = typeof input.outcome.result.authorizationExpiresAt === "number"
      ? input.outcome.result.authorizationExpiresAt
      : undefined;
    return await finalizeOrderAuthorizationOutcome(
      input.db,
      input.fence,
      input.outcome,
      input.source,
      { now: input.now, providerName, authorizationExpiresAt },
    );
  }
  if (input.fence.command.workflowType === "ORDER") {
    return await finalizeOrderPhaseOutcome(
      input.db,
      input.fence,
      input.outcome,
      input.source,
      { now: input.now, providerName },
    );
  }
  if (input.fence.command.workflowType === "EXCHANGE_TRADE") {
    if (input.fence.command.commandType === "PAYMENT_AUTHORIZE") {
      return await finalizeExchangeAuthorizationOutcome(
        input.db,
        input.fence,
        input.outcome,
        input.source,
        { now: input.now, providerName },
      );
    }
    if (input.fence.command.commandType === "PAYMENT_CAPTURE") {
      try {
        return await finalizeExchangeCaptureOutcome(
          input.db,
          input.fence,
          input.outcome,
          input.source,
          { now: input.now, providerName },
        );
      } catch (error) {
        if (input.outcome.kind === "SUCCEEDED") {
          const recovered = await recoverExchangeCaptureWithRefund(
            input.db,
            input.fence,
            input.outcome,
            input.source,
            { now: input.now, providerName, failureCode: "CAPTURE_PROJECTION_FAILED" },
          );
          if (recovered.applied) return recovered;
        }
        throw error;
      }
    }
    if (input.fence.command.commandType === "PAYMENT_VOID") {
      return await finalizeExchangeVoidOutcome(
        input.db,
        input.fence,
        input.outcome,
        input.source,
        { now: input.now, providerName },
      );
    }
    if (input.fence.command.commandType === "PAYMENT_REFUND") {
      return await finalizeExchangeRefundOutcome(
        input.db,
        input.fence,
        input.outcome,
        input.source,
        { now: input.now, providerName },
      );
    }
  }
  throw new WorkflowCommandError(
    "DOMAIN_FINALIZER_NOT_IMPLEMENTED",
    `No authoritative terminal projector is registered for ${input.fence.command.workflowType}/${input.fence.command.commandType}.`,
  );
}
