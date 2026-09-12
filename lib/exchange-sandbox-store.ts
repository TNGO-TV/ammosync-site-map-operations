import {
  custodyAccountId,
  custodyAccountStatement,
  prepareLotTransferStatements,
} from "@/lib/custody-ledger";
import {
  exchangeReceiptCode,
  exchangeSandboxActionFingerprint,
  exchangeSandboxExceptionEvidence,
  exchangeSandboxReference,
  sandboxStageLabel,
  type ExchangeSandboxState,
} from "@/lib/exchange-sandbox";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

type SandboxActionType = "AUTOMATED_VERIFY" | "OPERATIONS_REJECT" | "BUYER_CANCEL";

type SandboxTradeContext = {
  tradeId: string;
  listingId: string;
  buyerMemberId: string;
  sellerMemberId: string;
  productId: string;
  warehouseCode: string;
  quantity: number;
  merchandiseSubtotalCents: number;
  commissionCents: number;
  sellerProceedsCents: number;
  totalCents: number;
  tradeStatus: string;
  sandboxState: ExchangeSandboxState;
  sandboxVersion: number;
  paymentHoldReference: string;
  hasEligibilityEvidence: number;
  hasOpenException: number;
};

type StoredSandboxAction = {
  tradeId: string;
  actionType: SandboxActionType;
  payloadSha256: string;
  resultState: "SETTLED" | "FAILED_RELEASED" | "CANCELLED";
};

export async function recordPrivateExchangeSandboxException(input: {
  db: D1Database;
  failureCode: string;
  requestId: string;
  tradeId: string;
}) {
  const failureCode = /^[A-Z0-9_]{3,80}$/.test(input.failureCode)
    ? input.failureCode
    : "AUTOMATED_VERIFICATION_EXCEPTION";
  const safeSummary = "An automated verification check could not be confirmed. Exact-lot custody remains held for exception handling.";
  const evidenceSha256 = await exchangeSandboxExceptionEvidence({
    failureCode,
    requestId: input.requestId,
    tradeId: input.tradeId,
  });
  const existing = await findOpenException(input.db, input.tradeId);
  if (existing) return await loadSandboxResult(input.db, input.tradeId, true);
  const context = await loadSandboxContext(input.db, input.tradeId);
  if (!context) {
    throw new ReviewHttpError(404, "PRIVATE_TRADE_NOT_FOUND", "The private Exchange transaction was not found.");
  }
  if (context.sandboxState !== "FUNDS_HELD_VERIFICATION_PENDING" || context.tradeStatus !== "PROCESSING") {
    return await loadSandboxResult(input.db, input.tradeId, true);
  }
  const now = Math.floor(Date.now() / 1000);
  try {
    await input.db.batch([
      input.db.prepare(`
        INSERT INTO exchange_trade_sandbox_exceptions (
          id, trade_id, failure_code, evidence_sha256, safe_summary,
          status, detected_at
        )
        SELECT ?, trade.id, ?, ?, ?, 'OPEN', ?
        FROM exchange_trades trade
        JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
        WHERE trade.id = ? AND trade.runtime_mode = 'DEMO'
          AND trade.status = 'PROCESSING'
          AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND NOT EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_actions action
            WHERE action.trade_id = trade.id
          )
      `).bind(
        crypto.randomUUID(), failureCode, evidenceSha256, safeSummary,
        now, input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        )
        SELECT ?, trade.buyer_member_id, ?, 'CUSTODY',
          'Private trade held by the automated safeguard',
          'Automated exception · no ownership transfer', 'exchange_trade', trade.id
        FROM exchange_trades trade
        JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
        WHERE trade.id = ? AND exception.status = 'OPEN'
      `).bind(
        crypto.randomUUID(), `exchange-trade:${input.tradeId}:sandbox-buyer-exception`, input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        )
        SELECT ?, listing.seller_member_id, ?, 'CUSTODY',
          'Private trade held by the automated safeguard',
          'Automated exception · exact inventory remains in neutral custody', 'exchange_trade', trade.id
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
        WHERE trade.id = ? AND exception.status = 'OPEN'
          AND listing.seller_member_id IS NOT NULL
      `).bind(
        crypto.randomUUID(), `exchange-trade:${input.tradeId}:sandbox-seller-exception`, input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT ?, ?, NULL, 'SYSTEM', 'PRIVATE_EXCHANGE_EXCEPTION_RECORDED',
          'exchange_trade', trade_id, 'SUCCEEDED', ?
        FROM exchange_trade_sandbox_exceptions
        WHERE trade_id = ? AND status = 'OPEN'
      `).bind(
        crypto.randomUUID(), input.requestId,
        JSON.stringify({ evidenceSha256, failureCode, realFundsMoved: false }),
        input.tradeId,
      ),
    ]);
  } catch (error) {
    if (!await findOpenException(input.db, input.tradeId)) throw error;
  }
  return await loadSandboxResult(input.db, input.tradeId, false);
}

export async function finalizePrivateExchangeSandbox(input: {
  actionType: SandboxActionType;
  actor: ActiveMember;
  clientRequestId: string;
  db: D1Database;
  note?: string | null;
  requestId: string;
  tradeId: string;
}) {
  const payloadSha256 = await exchangeSandboxActionFingerprint({
    actionType: input.actionType,
    note: input.note,
    tradeId: input.tradeId,
  });
  const existing = await findAction(input.db, input.actor.id, input.clientRequestId);
  if (existing) {
    assertActionReplay(existing, input.tradeId, input.actionType, payloadSha256);
    return await loadSandboxResult(input.db, input.tradeId, true);
  }

  const context = await loadSandboxContext(input.db, input.tradeId);
  if (!context) {
    throw new ReviewHttpError(404, "PRIVATE_TRADE_NOT_FOUND", "The private Exchange transaction was not found.");
  }
  if (context.sandboxState !== "FUNDS_HELD_VERIFICATION_PENDING" || context.tradeStatus !== "PROCESSING") {
    throw new ReviewHttpError(409, "PRIVATE_TRADE_ALREADY_CLOSED", "This private Exchange transaction already has a terminal outcome.");
  }
  if (input.actionType === "AUTOMATED_VERIFY" && Number(context.hasEligibilityEvidence) !== 1) {
    throw new ReviewHttpError(409, "ELIGIBILITY_REVALIDATION_REQUIRED", "The private transaction cannot settle without current server-side eligibility evidence.");
  }
  if (input.actionType === "OPERATIONS_REJECT" && Number(context.hasOpenException) !== 1) {
    throw new ReviewHttpError(409, "SYSTEM_EXCEPTION_REQUIRED", "Operations may resolve only an exception first recorded by the automated verifier.");
  }
  if (input.actionType !== "OPERATIONS_REJECT" && Number(context.hasOpenException) === 1) {
    throw new ReviewHttpError(409, "AUTOMATED_EXCEPTION_OPEN", "The automated verifier recorded an exception; custody remains held for exception handling.");
  }
  if (["AUTOMATED_VERIFY", "BUYER_CANCEL"].includes(input.actionType)
    && context.buyerMemberId !== input.actor.id) {
    throw new ReviewHttpError(404, "PRIVATE_TRADE_NOT_FOUND", "The private Exchange transaction was not found.");
  }
  if (input.actionType === "OPERATIONS_REJECT" && input.actor.role !== "OPERATIONS") {
    throw new ReviewHttpError(403, "OPERATIONS_REQUIRED", "Only AmmoSync Operations may record a custody-verification exception.");
  }

  const actionId = crypto.randomUUID();
  const resultState = input.actionType === "AUTOMATED_VERIFY"
    ? "SETTLED" as const
    : input.actionType === "OPERATIONS_REJECT"
      ? "FAILED_RELEASED" as const
      : "CANCELLED" as const;
  const now = Math.floor(Date.now() / 1000);
  const actionGuard = {
    table: "exchange_trade_sandbox_actions" as const,
    id: actionId,
  };
  const destinationAccount = input.actionType === "AUTOMATED_VERIFY"
    ? {
        id: custodyAccountId.memberAvailable(context.buyerMemberId, context.warehouseCode),
        accountType: "MEMBER_AVAILABLE" as const,
        warehouseCode: context.warehouseCode,
        memberId: context.buyerMemberId,
      }
    : {
        id: custodyAccountId.exchangeReserved(context.listingId, context.warehouseCode),
        accountType: "EXCHANGE_RESERVED" as const,
        warehouseCode: context.warehouseCode,
        memberId: context.sellerMemberId,
        entityType: "exchange_listing",
        entityId: context.listingId,
      };
  const lotTransfer = await prepareLotTransferStatements({
    db: input.db,
    fromAccountId: custodyAccountId.exchangeTradeEscrow(context.tradeId, context.warehouseCode),
    toAccountId: destinationAccount.id,
    productId: context.productId,
    quantity: context.quantity,
    receivedCost: input.actionType === "AUTOMATED_VERIFY" ? context.totalCents : "PRESERVE",
    correlationType: "ADJUSTMENT",
    correlationId: `exchange-sandbox:${context.tradeId}:${input.actionType === "AUTOMATED_VERIFY" ? "settle" : "release"}`,
    dedupePrefix: `exchange-trade:${context.tradeId}:sandbox-${resultState.toLowerCase()}`,
    requestId: input.requestId,
    actorMemberId: input.actor.id,
    guard: actionGuard,
    verifiedOnly: true,
  });
  const releasedCostCents = lotTransfer.allocations.reduce(
    (sum, allocation) => sum + Number(allocation.releasedCostCents),
    0,
  );
  const paymentCaptureReference = input.actionType === "AUTOMATED_VERIFY"
    ? exchangeSandboxReference("capture", context.tradeId)
    : null;
  const paymentReleaseReference = input.actionType === "AUTOMATED_VERIFY"
    ? null
    : exchangeSandboxReference("release", context.tradeId);
  const failureCode = input.actionType === "OPERATIONS_REJECT"
    ? "CUSTODY_VERIFICATION_EXCEPTION"
    : input.actionType === "BUYER_CANCEL"
      ? "BUYER_CANCELLED"
      : null;

  try {
    await input.db.batch([
      input.db.prepare(`
        INSERT INTO exchange_trade_sandbox_actions (
          id, trade_id, actor_member_id, client_request_id, action_type,
          payload_sha256, result_state, created_at
        )
        SELECT ?, trade.id, ?, ?, ?, ?, ?, ?
        FROM exchange_trades trade
        JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
        WHERE trade.id = ? AND trade.status = 'PROCESSING'
          AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND sandbox.version = ?
          AND (? <> 'BUYER_CANCEL' OR trade.buyer_member_id = ?)
      `).bind(
        actionId,
        input.actor.id,
        input.clientRequestId,
        input.actionType,
        payloadSha256,
        resultState,
        now,
        context.tradeId,
        context.sandboxVersion,
        input.actionType,
        input.actor.id,
      ),
      custodyAccountStatement(input.db, destinationAccount, actionGuard),
      ...lotTransfer.statements,
      ...(input.actionType === "AUTOMATED_VERIFY" ? settlementStatements(input.db, {
        actionId,
        buyerMemberId: context.buyerMemberId,
        commissionCents: context.commissionCents,
        issuedAt: now,
        listingId: context.listingId,
        merchandiseSubtotalCents: context.merchandiseSubtotalCents,
        productId: context.productId,
        quantity: context.quantity,
        releasedCostCents,
        requestId: input.requestId,
        sellerMemberId: context.sellerMemberId,
        sellerProceedsCents: context.sellerProceedsCents,
        totalCents: context.totalCents,
        tradeId: context.tradeId,
        warehouseCode: context.warehouseCode,
      }) : releaseStatements(input.db, {
        actionId,
        actionType: input.actionType,
        actorMemberId: input.actor.id,
        buyerMemberId: context.buyerMemberId,
        commissionCents: context.commissionCents,
        issuedAt: now,
        listingId: context.listingId,
        merchandiseSubtotalCents: context.merchandiseSubtotalCents,
        quantity: context.quantity,
        requestId: input.requestId,
        resultState: input.actionType === "OPERATIONS_REJECT" ? "FAILED_RELEASED" : "CANCELLED",
        sellerMemberId: context.sellerMemberId,
        sellerProceedsCents: context.sellerProceedsCents,
        totalCents: context.totalCents,
        tradeId: context.tradeId,
      })),
      input.db.prepare(`
        UPDATE exchange_trades
        SET status = ?, failure_code = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'PROCESSING'
          AND EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_states sandbox
            WHERE sandbox.trade_id = exchange_trades.id
              AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
              AND sandbox.version = ?
          )
          AND EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_actions action
            WHERE action.id = ? AND action.trade_id = exchange_trades.id
              AND action.result_state = ?
          )
      `).bind(
        input.actionType === "AUTOMATED_VERIFY" ? "ALLOCATED" : resultState,
        failureCode,
        context.tradeId,
        context.sandboxVersion,
        actionId,
        resultState,
      ),
      input.db.prepare(`
        UPDATE exchange_trade_sandbox_states
        SET state = ?,
          payment_capture_reference = ?,
          payment_release_reference = ?,
          verification_outcome = ?,
          exception_note = ?,
          resolved_by_member_id = ?,
          failure_code = ?,
          version = version + 1,
          updated_at = ?,
          verified_at = ?,
          settled_at = ?,
          closed_at = ?
        WHERE trade_id = ?
          AND state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND version = ?
          AND EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_actions action
            WHERE action.id = ? AND action.trade_id = exchange_trade_sandbox_states.trade_id
              AND action.result_state = ?
          )
      `).bind(
        resultState,
        paymentCaptureReference,
        paymentReleaseReference,
        input.actionType === "AUTOMATED_VERIFY" ? "PASSED"
          : input.actionType === "OPERATIONS_REJECT" ? "FAILED" : "PENDING",
        input.actionType === "BUYER_CANCEL" ? null : input.note ?? null,
        input.actionType === "OPERATIONS_REJECT" ? input.actor.id : null,
        failureCode,
        now,
        input.actionType === "BUYER_CANCEL" ? null : now,
        input.actionType === "AUTOMATED_VERIFY" ? now : null,
        now,
        context.tradeId,
        context.sandboxVersion,
        actionId,
        resultState,
      ),
    ]);
  } catch (error) {
    const raced = await findAction(input.db, input.actor.id, input.clientRequestId);
    if (raced) {
      assertActionReplay(raced, input.tradeId, input.actionType, payloadSha256);
      return await loadSandboxResult(input.db, input.tradeId, true);
    }
    if (await findTerminalAction(input.db, input.tradeId)) {
      throw new ReviewHttpError(409, "PRIVATE_TRADE_ALREADY_CLOSED", "Another terminal action closed this private Exchange transaction first.");
    }
    throw error;
  }

  const storedAction = await findAction(input.db, input.actor.id, input.clientRequestId);
  if (!storedAction) {
    throw new ReviewHttpError(409, "PRIVATE_TRADE_ALREADY_CLOSED", "Another terminal action closed this private Exchange transaction first.");
  }
  assertActionReplay(storedAction, input.tradeId, input.actionType, payloadSha256);
  return await loadSandboxResult(input.db, input.tradeId, false);
}

function settlementStatements(db: D1Database, input: {
  actionId: string;
  buyerMemberId: string;
  commissionCents: number;
  issuedAt: number;
  listingId: string;
  merchandiseSubtotalCents: number;
  productId: string;
  quantity: number;
  releasedCostCents: number;
  requestId: string;
  sellerMemberId: string;
  sellerProceedsCents: number;
  totalCents: number;
  tradeId: string;
  warehouseCode: string;
}): D1PreparedStatement[] {
  return [
    db.prepare(`
      UPDATE custody_positions
      SET total_cost_cents = total_cost_cents - ?,
        sealed_boxes = sealed_boxes - ?,
        status = CASE WHEN sealed_boxes = ? THEN 'CLOSED' ELSE 'AVAILABLE' END,
        updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ? AND product_id = ?
        AND sealed_boxes >= ? AND total_cost_cents >= ?
        AND EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE id = ?)
    `).bind(
      input.releasedCostCents,
      input.quantity,
      input.quantity,
      input.sellerMemberId,
      input.productId,
      input.quantity,
      input.releasedCostCents,
      input.actionId,
    ),
    db.prepare(`
      INSERT INTO custody_positions (
        member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at
      )
      SELECT ?, ?, ?, ?, 'AVAILABLE', CURRENT_TIMESTAMP
      WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE id = ?)
      ON CONFLICT(member_id, product_id) DO UPDATE SET
        sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
        total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
        status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
    `).bind(
      input.buyerMemberId,
      input.productId,
      input.quantity,
      input.totalCents,
      input.actionId,
    ),
    db.prepare(`
      INSERT INTO exchange_custody_movements (
        id, trade_id, member_id, participant_kind, participant_label,
        product_id, warehouse_code, movement_type, quantity_delta
      ) SELECT ?, ?, ?, 'MEMBER', 'Verified seller', ?, ?, 'EXCHANGE_RELEASE', ?
      WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE id = ?)
    `).bind(
      crypto.randomUUID(),
      input.tradeId,
      input.sellerMemberId,
      input.productId,
      input.warehouseCode,
      -input.quantity,
      input.actionId,
    ),
    db.prepare(`
      INSERT INTO exchange_custody_movements (
        id, trade_id, member_id, participant_kind, participant_label,
        product_id, warehouse_code, movement_type, quantity_delta
      ) SELECT ?, ?, ?, 'MEMBER', 'Verified buyer', ?, ?, 'EXCHANGE_RECEIPT', ?
      WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE id = ?)
    `).bind(
      crypto.randomUUID(),
      input.tradeId,
      input.buyerMemberId,
      input.productId,
      input.warehouseCode,
      input.quantity,
      input.actionId,
    ),
    timelineStatement(db, {
      actorMemberId: null,
      actorType: "SYSTEM",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-verified`,
      eventType: "VERIFICATION_PASSED",
      occurredAt: input.issuedAt,
      state: "SETTLED",
      summary: "Eligibility, exact-lot custody, availability and payment-hold checks passed automatically.",
      tradeId: input.tradeId,
    }),
    timelineStatement(db, {
      actorMemberId: null,
      actorType: "SYSTEM",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-custody`,
      eventType: "CUSTODY_TRANSFERRED",
      occurredAt: input.issuedAt,
      state: "SETTLED",
      summary: "Exact-lot custody transferred to the verified buyer without a direct counterparty handoff.",
      tradeId: input.tradeId,
    }),
    timelineStatement(db, {
      actorMemberId: null,
      actorType: "SYSTEM",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-settlement`,
      eventType: "SETTLEMENT_RECORDED",
      occurredAt: input.issuedAt,
      state: "SETTLED",
      summary: "The simulated payment was captured and both private receipts were issued.",
      tradeId: input.tradeId,
    }),
    receiptStatement(db, {
      audience: "BUYER",
      commissionCents: input.commissionCents,
      issuedAt: input.issuedAt,
      merchandiseSubtotalCents: input.merchandiseSubtotalCents,
      receiptCode: exchangeReceiptCode("BUYER", "SETTLEMENT"),
      receiptType: "SETTLEMENT",
      sellerProceedsCents: input.sellerProceedsCents,
      status: "SETTLED",
      totalCents: input.totalCents,
      tradeId: input.tradeId,
    }),
    receiptStatement(db, {
      audience: "SELLER",
      commissionCents: input.commissionCents,
      issuedAt: input.issuedAt,
      merchandiseSubtotalCents: input.merchandiseSubtotalCents,
      receiptCode: exchangeReceiptCode("SELLER", "SETTLEMENT"),
      receiptType: "SETTLEMENT",
      sellerProceedsCents: input.sellerProceedsCents,
      status: "SETTLED",
      totalCents: input.totalCents,
      tradeId: input.tradeId,
    }),
    activityStatement(db, input.buyerMemberId, input.tradeId,
      `exchange-trade:${input.tradeId}:sandbox-buyer-settled`,
      `${input.quantity} sealed boxes received from a verified seller`,
      "Automated checks passed · custody transferred · simulated settlement recorded"),
    activityStatement(db, input.sellerMemberId, input.tradeId,
      `exchange-trade:${input.tradeId}:sandbox-seller-settled`,
      `${input.quantity} sealed boxes transferred to a verified buyer`,
      "Automated checks passed · 3% commission and simulated proceeds recorded · no funds moved"),
    auditStatement(db, {
      action: "PRIVATE_EXCHANGE_SETTLED",
      actorMemberId: null,
      actorType: "SYSTEM",
      detail: { directHandoff: false, realFundsMoved: false },
      requestId: input.requestId,
      tradeId: input.tradeId,
    }),
  ];
}

function releaseStatements(db: D1Database, input: {
  actionId: string;
  actionType: "OPERATIONS_REJECT" | "BUYER_CANCEL";
  actorMemberId: string;
  buyerMemberId: string;
  commissionCents: number;
  issuedAt: number;
  listingId: string;
  merchandiseSubtotalCents: number;
  quantity: number;
  requestId: string;
  resultState: "FAILED_RELEASED" | "CANCELLED";
  sellerMemberId: string;
  sellerProceedsCents: number;
  totalCents: number;
  tradeId: string;
}): D1PreparedStatement[] {
  const verificationFailed = input.actionType === "OPERATIONS_REJECT";
  return [
    db.prepare(`
      UPDATE exchange_listings
      SET quantity_available = quantity_available + ?, status = 'ACTIVE',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND quantity_available + ? <= quantity_listed
        AND EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE id = ?)
    `).bind(input.quantity, input.listingId, input.quantity, input.actionId),
    ...(verificationFailed ? [timelineStatement(db, {
      actorMemberId: input.actorMemberId,
      actorType: "OPERATIONS",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-verification-failed`,
      eventType: "VERIFICATION_FAILED",
      occurredAt: input.issuedAt,
      state: input.resultState,
      summary: "Automated custody verification raised an Operations exception; no ownership transfer occurred.",
      tradeId: input.tradeId,
    })] : [timelineStatement(db, {
      actorMemberId: input.actorMemberId,
      actorType: verificationFailed ? "OPERATIONS" : "MEMBER",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-cancelled`,
      eventType: "CANCELLED",
      occurredAt: input.issuedAt,
      state: input.resultState,
      summary: "The verified buyer cancelled before automated custody verification completed.",
      tradeId: input.tradeId,
    })]),
    timelineStatement(db, {
      actorMemberId: null,
      actorType: "SYSTEM",
      dedupeKey: `exchange-trade:${input.tradeId}:sandbox-released`,
      eventType: "HOLD_RELEASED",
      occurredAt: input.issuedAt,
      state: input.resultState,
      summary: "The simulated payment hold was released and exact-lot inventory returned to the listing.",
      tradeId: input.tradeId,
    }),
    receiptStatement(db, {
      audience: "BUYER",
      commissionCents: input.commissionCents,
      issuedAt: input.issuedAt,
      merchandiseSubtotalCents: input.merchandiseSubtotalCents,
      receiptCode: exchangeReceiptCode("BUYER", "RELEASE"),
      receiptType: "HOLD_RELEASE",
      sellerProceedsCents: input.sellerProceedsCents,
      status: "RELEASED",
      totalCents: input.totalCents,
      tradeId: input.tradeId,
    }),
    receiptStatement(db, {
      audience: "SELLER",
      commissionCents: input.commissionCents,
      issuedAt: input.issuedAt,
      merchandiseSubtotalCents: input.merchandiseSubtotalCents,
      receiptCode: exchangeReceiptCode("SELLER", "RELEASE"),
      receiptType: "HOLD_RELEASE",
      sellerProceedsCents: input.sellerProceedsCents,
      status: "RELEASED",
      totalCents: input.totalCents,
      tradeId: input.tradeId,
    }),
    activityStatement(db, input.buyerMemberId, input.tradeId,
      `exchange-trade:${input.tradeId}:sandbox-buyer-released`,
      "Private match closed with no counterparty details disclosed",
      "Simulated hold released · no custody transfer"),
    activityStatement(db, input.sellerMemberId, input.tradeId,
      `exchange-trade:${input.tradeId}:sandbox-seller-released`,
      `${input.quantity} sealed boxes returned to the active listing`,
      "Transaction closed · inventory released"),
    auditStatement(db, {
      action: verificationFailed ? "PRIVATE_EXCHANGE_VERIFICATION_EXCEPTION" : "PRIVATE_EXCHANGE_CANCELLED",
      actorMemberId: input.actorMemberId,
      actorType: "MEMBER",
      detail: {
        actorRole: verificationFailed ? "OPERATIONS" : "CUSTOMER",
        inventoryRestored: true,
        realFundsMoved: false,
      },
      requestId: input.requestId,
      tradeId: input.tradeId,
    }),
    ...(verificationFailed ? [db.prepare(`
      UPDATE exchange_trade_sandbox_exceptions
      SET status = 'RESOLVED', resolved_by_member_id = ?, resolved_at = ?
      WHERE trade_id = ? AND status = 'OPEN'
        AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.id = ? AND action.trade_id = exchange_trade_sandbox_exceptions.trade_id
            AND action.action_type = 'OPERATIONS_REJECT'
            AND action.actor_member_id = ?
        )
    `).bind(
      input.actorMemberId,
      input.issuedAt,
      input.tradeId,
      input.actionId,
      input.actorMemberId,
    )] : []),
  ];
}

function timelineStatement(db: D1Database, input: {
  actorMemberId: string | null;
  actorType: "MEMBER" | "OPERATIONS" | "SYSTEM";
  dedupeKey: string;
  eventType: string;
  occurredAt: number;
  state: string;
  summary: string;
  tradeId: string;
}) {
  return db.prepare(`
    INSERT INTO exchange_trade_timeline_events (
      id, trade_id, dedupe_key, visibility, event_type, state,
      summary, actor_type, actor_member_id, occurred_at
    ) SELECT ?, ?, ?, 'PARTICIPANTS', ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE trade_id = ?)
  `).bind(
    crypto.randomUUID(), input.tradeId, input.dedupeKey, input.eventType,
    input.state, input.summary, input.actorType, input.actorMemberId,
    input.occurredAt, input.tradeId,
  );
}

function receiptStatement(db: D1Database, input: {
  audience: "BUYER" | "SELLER";
  commissionCents: number;
  issuedAt: number;
  merchandiseSubtotalCents: number;
  receiptCode: string;
  receiptType: "SETTLEMENT" | "HOLD_RELEASE";
  sellerProceedsCents: number;
  status: "SETTLED" | "RELEASED";
  totalCents: number;
  tradeId: string;
}) {
  return db.prepare(`
    INSERT INTO exchange_trade_receipts (
      id, trade_id, audience, receipt_type, receipt_code, status,
      merchandise_subtotal_cents, commission_cents,
      seller_proceeds_cents, buyer_total_cents, issued_at
    ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE trade_id = ?)
  `).bind(
    crypto.randomUUID(), input.tradeId, input.audience, input.receiptType,
    input.receiptCode, input.status, input.merchandiseSubtotalCents,
    input.commissionCents, input.sellerProceedsCents, input.totalCents,
    input.issuedAt, input.tradeId,
  );
}

function activityStatement(
  db: D1Database,
  memberId: string,
  tradeId: string,
  dedupeKey: string,
  detail: string,
  state: string,
) {
  return db.prepare(`
    INSERT INTO activity_events (
      id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
    ) SELECT ?, ?, ?, 'CUSTODY', ?, ?, 'exchange_trade', ?
    WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE trade_id = ?)
  `).bind(crypto.randomUUID(), memberId, dedupeKey, detail, state, tradeId, tradeId);
}

function auditStatement(db: D1Database, input: {
  action: string;
  actorMemberId: string | null;
  actorType: "MEMBER" | "OPERATIONS" | "SYSTEM";
  detail: Record<string, unknown>;
  requestId: string;
  tradeId: string;
}) {
  return db.prepare(`
    INSERT INTO audit_events (
      id, request_id, actor_member_id, actor_type, action,
      entity_type, entity_id, outcome, detail_json
    ) SELECT ?, ?, ?, ?, ?, 'exchange_trade', ?, 'SUCCEEDED', ?
    WHERE EXISTS (SELECT 1 FROM exchange_trade_sandbox_actions WHERE trade_id = ?)
  `).bind(
    crypto.randomUUID(), input.requestId, input.actorMemberId,
    input.actorType, input.action,
    input.tradeId, JSON.stringify(input.detail), input.tradeId,
  );
}

async function loadSandboxContext(db: D1Database, tradeId: string) {
  return await db.prepare(`
    SELECT trade.id AS tradeId, trade.listing_id AS listingId,
      trade.buyer_member_id AS buyerMemberId,
      listing.seller_member_id AS sellerMemberId,
      trade.product_id AS productId, trade.warehouse_code AS warehouseCode,
      trade.quantity, trade.merchandise_subtotal_cents AS merchandiseSubtotalCents,
      trade.commission_cents AS commissionCents,
      trade.seller_proceeds_cents AS sellerProceedsCents,
      trade.total_cents AS totalCents, trade.status AS tradeStatus,
      sandbox.state AS sandboxState, sandbox.version AS sandboxVersion,
      sandbox.payment_hold_reference AS paymentHoldReference,
      CASE
        WHEN length(sandbox.eligibility_evidence_sha256) = 64
          AND sandbox.eligibility_evidence_sha256 NOT GLOB '*[^0-9a-f]*'
        THEN 1 ELSE 0
      END AS hasEligibilityEvidence,
      CASE WHEN EXISTS (
        SELECT 1 FROM exchange_trade_sandbox_exceptions exception
        WHERE exception.trade_id = trade.id AND exception.status = 'OPEN'
      ) THEN 1 ELSE 0 END AS hasOpenException
    FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    WHERE trade.id = ? AND trade.runtime_mode = 'DEMO'
      AND listing.seller_kind = 'MEMBER'
      AND listing.seller_member_id IS NOT NULL
    LIMIT 1
  `).bind(tradeId).first<SandboxTradeContext>();
}

async function findAction(db: D1Database, actorMemberId: string, clientRequestId: string) {
  return await db.prepare(`
    SELECT trade_id AS tradeId, action_type AS actionType,
      payload_sha256 AS payloadSha256, result_state AS resultState
    FROM exchange_trade_sandbox_actions
    WHERE actor_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(actorMemberId, clientRequestId).first<StoredSandboxAction>();
}

async function findTerminalAction(db: D1Database, tradeId: string) {
  return await db.prepare(`
    SELECT trade_id AS tradeId, action_type AS actionType,
      payload_sha256 AS payloadSha256, result_state AS resultState
    FROM exchange_trade_sandbox_actions
    WHERE trade_id = ? LIMIT 1
  `).bind(tradeId).first<StoredSandboxAction>();
}

async function findOpenException(db: D1Database, tradeId: string) {
  return await db.prepare(`
    SELECT id FROM exchange_trade_sandbox_exceptions
    WHERE trade_id = ? AND status = 'OPEN' LIMIT 1
  `).bind(tradeId).first<{ id: string }>();
}

function assertActionReplay(
  action: StoredSandboxAction,
  tradeId: string,
  actionType: SandboxActionType,
  payloadSha256: string,
) {
  if (action.tradeId !== tradeId
    || action.actionType !== actionType
    || action.payloadSha256 !== payloadSha256) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different private Exchange action.");
  }
}

export async function loadSandboxResult(db: D1Database, tradeId: string, replayed: boolean) {
  const result = await db.prepare(`
    SELECT trade.id, trade.status,
      sandbox.state, sandbox.verification_outcome AS verificationOutcome,
      sandbox.failure_code AS failureCode, sandbox.updated_at AS updatedAt,
      CASE WHEN exception.status = 'OPEN' THEN 1 ELSE 0 END AS hasOpenException,
      trade.quantity
    FROM exchange_trades trade
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    LEFT JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
    WHERE trade.id = ? LIMIT 1
  `).bind(tradeId).first<{
    id: string;
    status: string;
    state: ExchangeSandboxState;
    verificationOutcome: string;
    failureCode: string | null;
    hasOpenException: number;
    updatedAt: number;
    quantity: number;
  }>();
  if (!result) throw new ReviewHttpError(404, "PRIVATE_TRADE_NOT_FOUND", "The private Exchange transaction was not found.");
  return {
    replayed,
    sandbox: {
      ...result,
      stageLabel: sandboxStageLabel(result.state, Number(result.hasOpenException) === 1),
      directCounterpartyContact: false,
      realFundsMoved: false,
    },
  };
}
