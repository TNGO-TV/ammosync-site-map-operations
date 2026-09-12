import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForOperations,
  getMemberBalances,
} from "@/lib/buyback-store";
import { buybackReference, CASH_PAYOUT_DELAY_DAYS, isUuid, MERCHANT_ID, WAREHOUSE_CODE } from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { requireAuthorizedEntityOperation } from "@/lib/eligibility";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ buybackId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const operator = await requireOperationsMember();
    const { buybackId } = await context.params;
    if (!isUuid(buybackId)) throw new ReviewHttpError(400, "INVALID_BUYBACK", "Select a valid buyback request.");

    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "approved", "note"]);
    await requireAudienceAccount(operator, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (typeof payload.approved !== "boolean") throw new ReviewHttpError(400, "INVALID_INSPECTION", "Inspection approval must be true or false.");
    const note = normalizeNote(payload.note, payload.approved ? "Sealed custody units verified in the test workflow." : "Inspection declined in the test workflow.");
    const fingerprint = JSON.stringify({ action: "INSPECTION", buybackId, approved: payload.approved, note });
    const expected = { buybackId, actionType: "INSPECTION" as const, payloadFingerprint: fingerprint };

    const db = getD1();
    const byRequest = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, requestId);
    }
    const previousInspection = await findActionForBuyback(db, buybackId, "INSPECTION");
    if (previousInspection) {
      assertCompatibleAction(previousInspection, expected);
      return replay(db, buybackId, requestId);
    }

    const buyback = await getBuybackForOperations(db, buybackId);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
    if (buyback.status !== "INSPECTION_PENDING") {
      throw new ReviewHttpError(409, "BUYBACK_NOT_INSPECTABLE", "This buyback is not awaiting inspection approval.");
    }
    if (!buyback.settlementMethod || !buyback.offerTotalCents) {
      throw new ReviewHttpError(409, "BUYBACK_OFFER_INCOMPLETE", "The accepted firm offer is incomplete.");
    }

    if (!payload.approved) {
      return declineInspection(db, {
        buybackId,
        clientRequestId: payload.clientRequestId,
        fingerprint,
        note,
        operatorId: operator.id,
        requestId,
        label: `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
        memberId: buyback.memberId,
        productId: buyback.productId,
        quantity: Number(buyback.quantity),
      });
    }
    await requireAuthorizedEntityOperation({
      entityType: "buyback",
      entityId: buybackId,
      capability: "BUYBACK_SELL",
    });

    const actionId = crypto.randomUUID();
    const settlementId = crypto.randomUUID();
    const receiptId = crypto.randomUUID();
    const movementId = crypto.randomUUID();
    const ledgerId = crypto.randomUUID();
    const scheduledReleaseAt = Math.floor(Date.now() / 1000) + CASH_PAYOUT_DELAY_DAYS * 24 * 60 * 60;
    const providerReference = buybackReference("settlement", buybackId);
    const isCredit = buyback.settlementMethod === "AMMOSYNC_CREDIT";
    const quarantineAccount = {
      id: custodyAccountId.buybackQuarantine(buybackId),
      accountType: "BUYBACK_QUARANTINE" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId: buyback.memberId,
      entityType: "buyback",
      entityId: buybackId,
    };
    const settlementGuard = { table: "buyback_settlements" as const, id: settlementId };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.buybackReserved(buybackId),
      toAccountId: quarantineAccount.id,
      productId: buyback.productId,
      quantity: Number(buyback.quantity),
      receivedCost: Number(buyback.offerTotalCents),
      correlationType: "BUYBACK_QUARANTINE",
      correlationId: buybackId,
      dedupePrefix: `buyback:${buybackId}:quarantine`,
      requestId,
      actorMemberId: operator.id,
      guard: settlementGuard,
      sourceStatusPolicy: "QUARANTINE_DESTINATION",
    });
    const releasedCostCents = lotTransfer.allocations.reduce(
      (sum, allocation) => sum + Number(allocation.releasedCostCents),
      0,
    );

    try {
      await db.batch([
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, b.id, ?, ?, 'INSPECTION', ?
          FROM buyback_requests b
          JOIN custody_positions cp ON cp.member_id = b.member_id AND cp.product_id = b.product_id
          WHERE b.id = ? AND b.status = 'INSPECTION_PENDING'
            AND b.settlement_method IN ('AMMOSYNC_CREDIT', 'CASH_PAYOUT')
            AND b.offer_total_cents > 0 AND cp.status = 'AVAILABLE'
            AND cp.sealed_boxes >= b.quantity AND cp.total_cost_cents >= ?
        `).bind(actionId, operator.id, payload.clientRequestId, fingerprint, buybackId, releasedCostCents),
        db.prepare(`
          INSERT INTO buyback_settlements (
            id, buyback_id, member_id, merchant_id, settlement_method, amount_cents,
            released_cost_cents, cash_delay_days, scheduled_release_at, status,
            provider, provider_reference
          )
          SELECT ?, b.id, b.member_id, ?, b.settlement_method, b.offer_total_cents,
            ?,
            ?, CASE WHEN b.settlement_method = 'CASH_PAYOUT' THEN ? ELSE NULL END,
            CASE WHEN b.settlement_method = 'AMMOSYNC_CREDIT' THEN 'CREDIT_AVAILABLE' ELSE 'CASH_PENDING' END,
            'SIMULATION', ?
          FROM buyback_requests b
          JOIN custody_positions cp ON cp.member_id = b.member_id AND cp.product_id = b.product_id
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          settlementId,
          MERCHANT_ID,
          releasedCostCents,
          CASH_PAYOUT_DELAY_DAYS,
          scheduledReleaseAt,
          providerReference,
          buybackId,
          actionId,
        ),
        custodyAccountStatement(db, quarantineAccount, settlementGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO buyback_receipts (
            id, buyback_id, merchant_id, product_id, quantity, warehouse_code, state
          )
          SELECT ?, b.id, ?, b.product_id, b.quantity, ?, 'QUARANTINE'
          FROM buyback_requests b
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(receiptId, MERCHANT_ID, WAREHOUSE_CODE, buybackId, settlementId),
        db.prepare(`
          INSERT OR IGNORE INTO member_balances (
            member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
          )
          SELECT member_id, 0, 0, 0 FROM buyback_settlements WHERE id = ?
        `).bind(settlementId),
        db.prepare(`
          INSERT INTO value_ledger_entries (
            id, member_id, buyback_id, settlement_id, dedupe_key,
            entry_type, bucket, amount_delta_cents
          )
          SELECT ?, member_id, buyback_id, id, ?,
            CASE WHEN settlement_method = 'AMMOSYNC_CREDIT' THEN 'BUYBACK_CREDIT' ELSE 'CASH_SCHEDULED' END,
            CASE WHEN settlement_method = 'AMMOSYNC_CREDIT' THEN 'STORE_CREDIT_AVAILABLE' ELSE 'CASH_PENDING' END,
            amount_cents
          FROM buyback_settlements WHERE id = ?
        `).bind(ledgerId, `buyback-settlement:${buybackId}`, settlementId),
        db.prepare(`
          UPDATE member_balances
          SET store_credit_available_cents = store_credit_available_cents + ?,
            cash_pending_cents = cash_pending_cents + ?, updated_at = CURRENT_TIMESTAMP
          WHERE member_id = ? AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(isCredit ? Number(buyback.offerTotalCents) : 0, isCredit ? 0 : Number(buyback.offerTotalCents), buyback.memberId, settlementId),
        db.prepare(`
          UPDATE custody_positions
          SET sealed_boxes = sealed_boxes - ?,
            total_cost_cents = total_cost_cents - (SELECT released_cost_cents FROM buyback_settlements WHERE id = ?),
            status = CASE WHEN sealed_boxes = ? THEN 'CLOSED' ELSE 'AVAILABLE' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE member_id = ? AND product_id = ? AND sealed_boxes >= ?
            AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(buyback.quantity, settlementId, buyback.quantity, buyback.memberId, buyback.productId, buyback.quantity, settlementId),
        db.prepare(`
          INSERT INTO custody_movements (
            id, member_id, product_id, order_id, buyback_id, movement_type, quantity_delta, warehouse_code
          )
          SELECT ?, b.member_id, b.product_id, NULL, b.id, 'BUYBACK_RELEASE', -b.quantity, ?
          FROM buyback_requests b
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(movementId, WAREHOUSE_CODE, buybackId, settlementId),
        db.prepare(`
          UPDATE buyback_requests
          SET inspection_note = ?, inspected_by_member_id = ?, inspected_at = CURRENT_TIMESTAMP,
            status = CASE WHEN settlement_method = 'AMMOSYNC_CREDIT' THEN 'SETTLED' ELSE 'PAYOUT_SCHEDULED' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'INSPECTION_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(note, operator.id, buybackId, settlementId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, b.member_id, ?, 'BUYBACK', ?,
            CASE WHEN b.settlement_method = 'AMMOSYNC_CREDIT'
              THEN 'Inspection approved · credit available'
              ELSE 'Inspection approved · cash scheduled (14-day test delay)' END,
            'buyback', b.id
          FROM buyback_requests b
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_settlements WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-inspection:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          buybackId,
          settlementId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, operator.id, payload.clientRequestId) ?? await findActionForBuyback(db, buybackId, "INSPECTION");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "INSPECTION");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, requestId);
      }
      throw new ReviewHttpError(409, "INSPECTION_CHANGED", "Another operation changed this inspection before the decision could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const inspected = await getBuybackForOperations(db, buybackId);
    if (!inspected || !["SETTLED", "PAYOUT_SCHEDULED"].includes(inspected.status)) {
      throw new ReviewHttpError(409, "CUSTODY_CHANGED", "The sealed position changed before inspection approval. No settlement was posted.");
    }
    return jsonResponse({
      buyback: inspected,
      balances: await getMemberBalances(db, inspected.memberId),
      simulation: true,
      custodyReleased: true,
      realFundsMoved: false,
      nextAction: inspected.status === "PAYOUT_SCHEDULED" ? "Simulated cash release" : null,
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function declineInspection(db: D1Database, input: {
  buybackId: string;
  clientRequestId: string;
  fingerprint: string;
  note: string;
  operatorId: string;
  requestId: string;
  label: string;
  memberId: string;
  productId: string;
  quantity: number;
}): Promise<Response> {
  const actionId = crypto.randomUUID();
  const quarantineAccount = {
    id: custodyAccountId.buybackQuarantine(input.buybackId),
    accountType: "BUYBACK_QUARANTINE" as const,
    warehouseCode: WAREHOUSE_CODE,
    memberId: input.memberId,
    entityType: "buyback",
    entityId: input.buybackId,
  };
  const declineGuard = { table: "buyback_action_requests" as const, id: actionId };
  const lotTransfer = await prepareLotTransferStatements({
    db,
    fromAccountId: custodyAccountId.buybackReserved(input.buybackId),
    toAccountId: quarantineAccount.id,
    productId: input.productId,
    quantity: input.quantity,
    receivedCost: "PRESERVE",
    correlationType: "BUYBACK_QUARANTINE",
    correlationId: input.buybackId,
    dedupePrefix: `buyback:${input.buybackId}:inspection-decline-quarantine`,
    requestId: input.requestId,
    actorMemberId: input.operatorId,
    guard: declineGuard,
    sourceStatusPolicy: "QUARANTINE_DESTINATION",
  });
  const releasedCostCents = lotTransfer.allocations.reduce(
    (sum, allocation) => sum + Number(allocation.releasedCostCents),
    0,
  );
  try {
    await db.batch([
      db.prepare(`
        INSERT INTO buyback_action_requests (
          id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
        )
        SELECT ?, b.id, ?, ?, 'INSPECTION', ?
        FROM buyback_requests b
        JOIN custody_positions cp ON cp.member_id = b.member_id AND cp.product_id = b.product_id
        WHERE b.id = ? AND b.status = 'INSPECTION_PENDING'
          AND cp.status = 'AVAILABLE' AND cp.sealed_boxes >= b.quantity
          AND cp.total_cost_cents >= ?
      `).bind(
        actionId,
        input.operatorId,
        input.clientRequestId,
        input.fingerprint,
        input.buybackId,
        releasedCostCents,
      ),
      db.prepare(`
        UPDATE buyback_requests
        SET inspection_note = ?, inspected_by_member_id = ?, inspected_at = CURRENT_TIMESTAMP,
          status = 'DECLINED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'INSPECTION_PENDING'
          AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
      `).bind(input.note, input.operatorId, input.buybackId, actionId),
      custodyAccountStatement(db, quarantineAccount, declineGuard),
      ...lotTransfer.statements,
      db.prepare(`
        INSERT INTO buyback_receipts (
          id, buyback_id, merchant_id, product_id, quantity, warehouse_code, state
        )
        SELECT ?, id, ?, product_id, quantity, ?, 'REJECTED'
        FROM buyback_requests
        WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
      `).bind(crypto.randomUUID(), MERCHANT_ID, WAREHOUSE_CODE, input.buybackId, actionId),
      db.prepare(`
        UPDATE custody_positions
        SET sealed_boxes = sealed_boxes - ?,
          total_cost_cents = total_cost_cents - ?,
          status = CASE WHEN sealed_boxes = ? THEN 'CLOSED' ELSE 'AVAILABLE' END,
          updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND product_id = ? AND sealed_boxes >= ?
          AND total_cost_cents >= ?
          AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
      `).bind(
        input.quantity,
        releasedCostCents,
        input.quantity,
        input.memberId,
        input.productId,
        input.quantity,
        releasedCostCents,
        actionId,
      ),
      db.prepare(`
        INSERT INTO custody_movements (
          id, member_id, product_id, order_id, buyback_id,
          movement_type, quantity_delta, warehouse_code
        )
        SELECT ?, member_id, product_id, NULL, id, 'BUYBACK_RELEASE', -quantity, ?
        FROM buyback_requests
        WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
      `).bind(crypto.randomUUID(), WAREHOUSE_CODE, input.buybackId, actionId),
      db.prepare(`
        INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
        SELECT ?, member_id, ?, 'BUYBACK', ?, 'Inspection declined · inventory quarantined', 'buyback', id
        FROM buyback_requests
        WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
      `).bind(crypto.randomUUID(), `buyback-inspection:${input.buybackId}`, input.label, input.buybackId, actionId),
    ]);
  } catch (error) {
    const raced = await findActionByClientRequest(db, input.operatorId, input.clientRequestId)
      ?? await findActionForBuyback(db, input.buybackId, "INSPECTION");
    if (raced) {
      assertCompatibleAction(raced, {
        buybackId: input.buybackId,
        actionType: "INSPECTION",
        payloadFingerprint: input.fingerprint,
      });
      return replay(db, input.buybackId, input.requestId);
    }
    throw error;
  }

  const expected = {
    buybackId: input.buybackId,
    actionType: "INSPECTION" as const,
    payloadFingerprint: input.fingerprint,
  };
  const recordedAction = await findActionByClientRequest(db, input.operatorId, input.clientRequestId);
  if (!recordedAction) {
    const winner = await findActionForBuyback(db, input.buybackId, "INSPECTION");
    if (winner) {
      assertCompatibleAction(winner, expected);
      return replay(db, input.buybackId, input.requestId);
    }
    throw new ReviewHttpError(409, "INSPECTION_CHANGED", "Another operation changed this inspection before the decision could be recorded.");
  }
  assertCompatibleAction(recordedAction, expected);

  const declined = await getBuybackForOperations(db, input.buybackId);
  if (!declined || declined.status !== "DECLINED") {
    throw new ReviewHttpError(409, "INSPECTION_CHANGED", "The inspection state changed before the decision was saved.");
  }
  return jsonResponse({ buyback: declined, simulation: true, custodyReleased: true, quarantined: true, realFundsMoved: false }, {
    headers: { "x-request-id": input.requestId },
  });
}

function normalizeNote(value: unknown, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") throw new ReviewHttpError(400, "INVALID_NOTE", "The inspection note must be text.");
  const note = value.trim();
  if (note.length < 3 || note.length > 500) throw new ReviewHttpError(400, "INVALID_NOTE", "The inspection note must be 3–500 characters.");
  return note;
}

async function replay(db: D1Database, buybackId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForOperations(db, buybackId);
  const balances = buyback ? await getMemberBalances(db, buyback.memberId) : null;
  return jsonResponse({ buyback, balances, simulation: true, realFundsMoved: false }, {
    headers: { "idempotent-replayed": "true", "x-request-id": requestId },
  });
}
