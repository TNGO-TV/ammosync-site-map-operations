import { getD1 } from "@/db";
import { accountCreditReference, isPaymentVaultReference, isUuid, normalizePaymentMethod, paymentReference } from "@/lib/commerce";
import { getOrderForMember } from "@/lib/commerce-store";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { businessDateForTimeZone } from "@/lib/reconciliation";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";
import { SignedQuoteError, verifySignedQuote } from "@/lib/signed-quote";
import { prepareWorkflowCommand, workflowEnqueueStatements } from "@/lib/workflow-commands";
import { getLatestWorkflowStatus } from "@/lib/workflow-status";
import { requirePurchasingAccount } from "@/lib/commerce-audience";

type QuoteForAuthorization = {
  id: string;
  memberId: string;
  purchasingAccountId: string | null;
  audience: "CONSUMER" | "DEALER" | null;
  offerId: string | null;
  productId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  subtotalCents: number;
  unitPriceCents: number;
  marketReferenceCents: number;
  merchantId: string;
  warehouseCode: string;
  status: string;
  expiresAt: number;
  manufacturer: string;
  mpn: string;
  runtimeMode: "DEMO" | "PILOT" | "PRODUCTION";
  signedPayloadJson: string | null;
  signedPayloadSha256: string | null;
  signatureSha256: string | null;
  signingKeyId: string | null;
  signedAt: number | null;
  eligibilityEvidenceSha256: string | null;
  groupBuyConversionItemId: string | null;
  groupBuySnapshotId: string | null;
  groupBuyCampaignId: string | null;
  groupBuyCommitmentId: string | null;
  groupBuyAcceptanceId: string | null;
  groupBuyTermsSha256: string | null;
  groupBuyPaymentMethod: string | null;
  groupBuySnapshotStatus: string | null;
  groupBuyItemStatus: string | null;
  legacyUnsignedV17: number;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const environment = getServerEnvironment();
    const runtimeMode = resolveRuntimeMode(environment);
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "quoteId", "paymentMethod", "paymentInputRef"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (!purchasingAccount.accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (!isUuid(payload.clientRequestId) || !isUuid(payload.quoteId)) {
      throw new ReviewHttpError(400, "INVALID_REQUEST", "A valid quote and request ID are required.");
    }
    const paymentMethod = normalizePaymentMethod(payload.paymentMethod);
    if (!paymentMethod) throw new ReviewHttpError(400, "INVALID_PAYMENT_METHOD", "Choose PaymentCo simulation or available AmmoSync Credit.");
    if (purchasingAccount.accountType === "DEALER" && paymentMethod !== "PAYMENTCO") {
      throw new ReviewHttpError(409, "DEALER_CREDIT_NOT_ENABLED", "Dealer orders require the external payment rail while a separate dealer ledger is being integrated.");
    }
    if (runtimeMode === "DEMO" && paymentMethod === "PAYMENTCO") {
      assertSimulatedMoneyMovementAllowed(environment);
    }
    if (runtimeMode !== "DEMO" && paymentMethod !== "PAYMENTCO") {
      throw new ReviewHttpError(409, "CREDIT_RAIL_NOT_ENABLED", "AmmoSync Credit is not enabled for external settlement.");
    }
    const paymentInputRef = typeof payload.paymentInputRef === "string"
      ? payload.paymentInputRef.trim()
      : "";
    if (
      runtimeMode !== "DEMO"
      && !isPaymentVaultReference(paymentInputRef)
    ) {
      throw new ReviewHttpError(400, "PAYMENT_INPUT_REQUIRED", "Use an opaque payment-vault reference for authorization.");
    }

    const db = getD1();
    const existing = await db.prepare(`
      SELECT id, quote_id AS quoteId, payment_method AS paymentMethod,
        runtime_mode AS runtimeMode,
        (SELECT command.sensitive_input_ref FROM workflow_commands command
          WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = commerce_orders.id
            AND command.command_type = 'PAYMENT_AUTHORIZE'
          ORDER BY command.created_at LIMIT 1) AS paymentInputRef
      FROM commerce_orders
      JOIN commerce_quotes quote ON quote.id = commerce_orders.quote_id
      WHERE commerce_orders.member_id = ? AND commerce_orders.client_request_id = ?
        AND ((quote.purchasing_account_id = ? AND quote.audience = ?)
          OR (? = 'CONSUMER' AND quote.purchasing_account_id IS NULL AND quote.audience IS NULL))
      LIMIT 1
    `).bind(
      member.id,
      payload.clientRequestId,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountType,
    ).first<{
      id: string;
      quoteId: string;
      paymentMethod: string;
      runtimeMode: string;
      paymentInputRef: string | null;
    }>();
    if (existing) {
      return await replayOrderAuthorization({
        db,
        existing,
        memberId: member.id,
        purchasingAccountId: purchasingAccount.accountId,
        quoteId: String(payload.quoteId),
        paymentMethod,
        runtimeMode,
        paymentInputRef,
        requestId,
      });
    }

    const quote = await db.prepare(`
      SELECT q.id, q.member_id AS memberId, q.product_id AS productId,
        q.purchasing_account_id AS purchasingAccountId,
        q.audience, q.offer_id AS offerId,
        q.merchant_id AS merchantId, ib.warehouse_code AS warehouseCode,
        q.quantity, q.fulfillment,
        q.unit_price_cents AS unitPriceCents, q.subtotal_cents AS subtotalCents,
        q.market_reference_cents AS marketReferenceCents,
        q.status, q.expires_at AS expiresAt, q.runtime_mode AS runtimeMode,
        q.signed_payload_json AS signedPayloadJson,
        q.signed_payload_sha256 AS signedPayloadSha256,
        q.signature_sha256 AS signatureSha256,
        q.signing_key_id AS signingKeyId, q.signed_at AS signedAt,
        q.eligibility_evidence_sha256 AS eligibilityEvidenceSha256,
        q.group_buy_conversion_item_id AS groupBuyConversionItemId,
        group_item.snapshot_id AS groupBuySnapshotId,
        group_acceptance.campaign_id AS groupBuyCampaignId,
        group_acceptance.commitment_id AS groupBuyCommitmentId,
        group_acceptance.id AS groupBuyAcceptanceId,
        group_snapshot.terms_sha256 AS groupBuyTermsSha256,
        group_acceptance.payment_method AS groupBuyPaymentMethod,
        group_snapshot.status AS groupBuySnapshotStatus,
        group_item.status AS groupBuyItemStatus,
        EXISTS (
          SELECT 1 FROM audit_events marker
          WHERE marker.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
            AND marker.entity_type = 'commerce_quote'
            AND marker.entity_id = q.id
            AND marker.outcome = 'SUCCEEDED'
        ) AS legacyUnsignedV17,
        p.manufacturer, p.mpn
      FROM commerce_quotes q
      JOIN products p ON p.id = q.product_id
      JOIN inventory_balances ib
        ON ib.product_id = q.product_id AND ib.merchant_id = q.merchant_id
      LEFT JOIN group_buy_conversion_items group_item
        ON group_item.id = q.group_buy_conversion_item_id
        AND group_item.quote_id = q.id
      LEFT JOIN group_buy_participant_acceptances group_acceptance
        ON group_acceptance.id = group_item.acceptance_id
      LEFT JOIN group_buy_close_snapshots group_snapshot
        ON group_snapshot.id = group_item.snapshot_id
        AND group_snapshot.id = group_acceptance.snapshot_id
      WHERE q.id = ? AND q.member_id = ?
        AND ((q.purchasing_account_id = ? AND q.audience = ?)
          OR (? = 'CONSUMER' AND q.purchasing_account_id IS NULL AND q.audience IS NULL))
      LIMIT 1
    `).bind(
      payload.quoteId,
      member.id,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountType,
    ).first<QuoteForAuthorization>();
    if (!quote) throw new ReviewHttpError(404, "QUOTE_NOT_FOUND", "The quote was not found.");
    if (purchasingAccount.accountType === "DEALER" && quote.fulfillment === "STORAGE") {
      throw new ReviewHttpError(409, "DEALER_STORAGE_NOT_ENABLED", "Dealer storage requires a separate dealer custody ledger and is not enabled in this build.");
    }
    const now = Math.floor(Date.now() / 1000);
    if (Number(quote.expiresAt) <= now) {
      await db.prepare("UPDATE commerce_quotes SET status = 'EXPIRED' WHERE id = ? AND status = 'ACTIVE'").bind(quote.id).run();
      throw new ReviewHttpError(410, "QUOTE_EXPIRED", "This quote has expired. Request a fresh executable quote.");
    }
    if (quote.status !== "ACTIVE") throw new ReviewHttpError(409, "QUOTE_UNAVAILABLE", "This quote has already been used or cancelled.");
    const scopeFields = [quote.purchasingAccountId, quote.audience, quote.offerId];
    const scopedQuote = scopeFields.every((value) => value !== null);
    if (!scopedQuote && scopeFields.some((value) => value !== null)) {
      throw new ReviewHttpError(409, "QUOTE_SCOPE_INVALID", "The quote has incomplete purchasing-account scope.");
    }
    if (scopedQuote) {
      const activeScope = await db.prepare(`
        SELECT 1 AS active
        FROM purchasing_account_members membership
        JOIN purchasing_accounts account ON account.id = membership.account_id
          AND account.account_type = membership.account_type
        WHERE membership.member_id = ? AND membership.account_id = ?
          AND membership.account_type = ? AND membership.status = 'ACTIVE'
          AND account.status = 'ACTIVE'
        LIMIT 1
      `).bind(member.id, quote.purchasingAccountId, quote.audience).first<{ active: number }>();
      if (!activeScope) {
        throw new ReviewHttpError(409, "PURCHASING_ACCOUNT_UNAVAILABLE", "The purchasing account is no longer active for this quote.");
      }
    }
    const groupBuyQuote = quote.groupBuyConversionItemId !== null;
    if (groupBuyQuote && (
      !quote.groupBuySnapshotId
      || !quote.groupBuyCampaignId
      || !quote.groupBuyCommitmentId
      || !quote.groupBuyAcceptanceId
      || !quote.groupBuyTermsSha256
      || quote.groupBuySnapshotStatus !== "CONVERTED"
      || quote.groupBuyItemStatus !== "QUOTE_CREATED"
    )) {
      throw new ReviewHttpError(409, "GROUP_BUY_QUOTE_UNAVAILABLE", "The Group Buy quote is not ready for checkout.");
    }
    if (groupBuyQuote && (quote.groupBuyPaymentMethod !== "PAYMENTCO" || paymentMethod !== "PAYMENTCO")) {
      throw new ReviewHttpError(409, "GROUP_BUY_PAYMENT_RAIL_REQUIRED", "Group Buy checkout uses the PaymentCo authorization rail selected at acceptance.");
    }
    try {
      const commonSignedPayload = {
        quoteId: quote.id,
        memberId: quote.memberId,
        productId: quote.productId,
        merchantId: quote.merchantId,
        quantity: Number(quote.quantity),
        fulfillment: quote.fulfillment,
        unitPriceCents: Number(quote.unitPriceCents),
        subtotalCents: Number(quote.subtotalCents),
        marketReferenceCents: Number(quote.marketReferenceCents),
        runtimeMode,
        eligibilityEvidenceSha256: quote.eligibilityEvidenceSha256 ?? "",
        expiresAt: Number(quote.expiresAt),
        signedAt: Number(quote.signedAt ?? 0),
      };
      await verifySignedQuote({
        stored: quote,
        expectedPayload: groupBuyQuote ? {
          ...commonSignedPayload,
          purchasingAccountId: String(quote.purchasingAccountId),
          audience: quote.audience as "CONSUMER" | "DEALER",
          offerId: String(quote.offerId),
          groupBuySnapshotId: String(quote.groupBuySnapshotId),
          groupBuyCampaignId: String(quote.groupBuyCampaignId),
          groupBuyCommitmentId: String(quote.groupBuyCommitmentId),
          groupBuyAcceptanceId: String(quote.groupBuyAcceptanceId),
          groupBuyConversionItemId: String(quote.groupBuyConversionItemId),
          groupBuyTermsSha256: String(quote.groupBuyTermsSha256),
          paymentMethod: "PAYMENTCO",
          version: 3,
        } : scopedQuote ? {
          ...commonSignedPayload,
          purchasingAccountId: String(quote.purchasingAccountId),
          audience: quote.audience as "CONSUMER" | "DEALER",
          offerId: String(quote.offerId),
          version: 2,
        } : { ...commonSignedPayload, version: 1 },
        environment,
        now,
      });
    } catch (error) {
      if (error instanceof SignedQuoteError) {
        throw new ReviewHttpError(409, error.code, error.message);
      }
      throw error;
    }

    const orderId = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: quote.fulfillment === "PICKUP" ? ["PURCHASE", "TAKE_POSSESSION"] : ["PURCHASE"],
      productId: quote.productId,
      entityType: "order",
      entityId: orderId,
      requestId,
      actionKeyPrefix: `order:${orderId}:authorize`,
    });
    if (runtimeMode !== "DEMO") {
      const businessDate = businessDateForTimeZone(
        new Date(),
        typeof environment.AMMOSYNC_BUSINESS_TIME_ZONE === "string"
          ? environment.AMMOSYNC_BUSINESS_TIME_ZONE
          : "America/Phoenix",
      );
      const allocationId = crypto.randomUUID();
      const escrowAccount = {
        id: custodyAccountId.orderEscrow(orderId, quote.warehouseCode),
        accountType: "ORDER_ESCROW" as const,
        warehouseCode: quote.warehouseCode,
        entityType: "order",
        entityId: orderId,
      };
      const allocationGuard = { table: "order_allocations" as const, id: allocationId };
      const lotTransfer = await prepareLotTransferStatements({
        db,
        fromAccountId: custodyAccountId.merchantAvailable(quote.merchantId, quote.warehouseCode),
        toAccountId: escrowAccount.id,
        productId: quote.productId,
        quantity: Number(quote.quantity),
        receivedCost: "PRESERVE",
        correlationType: "ORDER_ESCROW",
        correlationId: orderId,
        dedupePrefix: `order:${orderId}:escrow`,
        requestId,
        actorMemberId: member.id,
        guard: allocationGuard,
      });
      const command = await prepareWorkflowCommand({
        workflowType: "ORDER",
        aggregateId: orderId,
        actorMemberId: member.id,
        clientRequestId: String(payload.clientRequestId),
        requestId,
        runtimeMode,
        businessDate,
        dedupeKey: `order:${orderId}:payment-authorize:v1`,
        commandType: "PAYMENT_AUTHORIZE",
        payload: {
          orderId,
          quoteId: quote.id,
          merchantAccountId: quote.merchantId,
          customerReference: member.id,
          amountCents: Number(quote.subtotalCents),
          currency: "USD",
        },
        sensitiveInputRef: paymentInputRef,
        fromState: "NONE",
        expectedState: "PAYMENT_AUTHORIZATION_PENDING",
        successState: "AUTHORIZED",
        rejectionState: "DECLINED",
        amountCents: Number(quote.subtotalCents),
        currency: "USD",
        requestSource: "MEMBER",
        requestActorMemberId: member.id,
        requestReasonCode: "PAYMENT_AUTHORIZATION_REQUESTED",
        requestDetail: {
          quoteId: quote.id,
          escrowAccountId: escrowAccount.id,
          quantity: Number(quote.quantity),
        },
      });
      try {
        await db.batch([
          db.prepare(`
            INSERT INTO commerce_orders (
              id, member_id, quote_id, product_id, merchant_id, client_request_id,
              quantity, fulfillment, amount_cents, payment_method, runtime_mode,
              business_date, status, payment_authorization_ref
            )
            SELECT ?, q.member_id, q.id, q.product_id, q.merchant_id, ?,
              q.quantity, q.fulfillment, q.subtotal_cents, 'PAYMENTCO', ?, ?,
              'PAYMENT_AUTHORIZATION_PENDING', NULL
            FROM commerce_quotes q
            JOIN inventory_balances inventory
              ON inventory.product_id = q.product_id
              AND inventory.merchant_id = q.merchant_id
            WHERE q.id = ? AND q.member_id = ? AND q.status = 'ACTIVE'
              AND q.expires_at > ? AND inventory.available_boxes >= q.quantity
          `).bind(
            orderId,
            payload.clientRequestId,
            runtimeMode,
            businessDate,
            quote.id,
            member.id,
            now,
          ),
          db.prepare(`
            INSERT INTO order_allocations (
              id, order_id, member_id, product_id, quantity,
              allocation_type, warehouse_code, state
            )
            SELECT ?, id, member_id, product_id, quantity, fulfillment, ?, 'ESCROWED'
            FROM commerce_orders
            WHERE id = ? AND status = 'PAYMENT_AUTHORIZATION_PENDING'
          `).bind(allocationId, quote.warehouseCode, orderId),
          custodyAccountStatement(db, escrowAccount, allocationGuard),
          ...lotTransfer.statements,
          db.prepare(`
            UPDATE inventory_balances
            SET available_boxes = available_boxes - ?, updated_at = CURRENT_TIMESTAMP
            WHERE product_id = ? AND merchant_id = ? AND available_boxes >= ?
              AND EXISTS (SELECT 1 FROM order_allocations WHERE id = ? AND state = 'ESCROWED')
          `).bind(
            Number(quote.quantity),
            quote.productId,
            quote.merchantId,
            Number(quote.quantity),
            allocationId,
          ),
          ...eligibilityAuthorizationStatements(db, authorization),
          db.prepare(`
            UPDATE commerce_quotes SET status = 'USED'
            WHERE id = ? AND status = 'ACTIVE'
              AND EXISTS (SELECT 1 FROM commerce_orders WHERE id = ?)
          `).bind(quote.id, orderId),
          db.prepare(`
            UPDATE group_buy_conversion_items
            SET order_id = ?, status = 'ORDER_CREATED', updated_at = ?
            WHERE id = ? AND quote_id = ? AND status = 'QUOTE_CREATED'
              AND EXISTS (SELECT 1 FROM commerce_orders WHERE id = ? AND quote_id = ?)
          `).bind(orderId, now, quote.groupBuyConversionItemId, quote.id, orderId, quote.id),
          ...workflowEnqueueStatements(db, command),
          db.prepare(`
            INSERT INTO activity_events (
              id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
            )
            SELECT ?, member_id, ?, 'PAYMENT', ?,
              'Payment authorization pending', 'order', id
            FROM commerce_orders WHERE id = ?
          `).bind(
            crypto.randomUUID(),
            `order-auth-pending:${orderId}`,
            `${quote.manufacturer} ${quote.mpn} · authorization queued`,
            orderId,
          ),
          db.prepare(`
            INSERT INTO integration_outbox (
              id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
            )
            SELECT ?, ?, 'order', id, 'ORDER_AUTHORIZATION_REQUESTED', ?
            FROM commerce_orders WHERE id = ?
          `).bind(
            crypto.randomUUID(),
            `order:${orderId}:authorization-requested`,
            JSON.stringify({ orderId, amountCents: quote.subtotalCents }),
            orderId,
          ),
          db.prepare(`
            INSERT INTO audit_events (
              id, request_id, actor_member_id, actor_type, action,
              entity_type, entity_id, outcome, detail_json
            )
            SELECT ?, ?, member_id, 'MEMBER', 'ORDER_AUTHORIZATION_QUEUED',
              'order', id, 'SUCCEEDED', ?
            FROM commerce_orders WHERE id = ?
          `).bind(
            crypto.randomUUID(),
            requestId,
            JSON.stringify({ runtimeMode, escrowed: true }),
            orderId,
          ),
        ]);
      } catch (error) {
        const raced = await db.prepare(`
          SELECT id, quote_id AS quoteId, payment_method AS paymentMethod,
            runtime_mode AS runtimeMode,
            (SELECT command.sensitive_input_ref FROM workflow_commands command
              WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = commerce_orders.id
                AND command.command_type = 'PAYMENT_AUTHORIZE'
              ORDER BY command.created_at LIMIT 1) AS paymentInputRef
          FROM commerce_orders
          WHERE member_id = ? AND client_request_id = ? LIMIT 1
        `).bind(member.id, payload.clientRequestId).first<{
          id: string;
          quoteId: string;
          paymentMethod: string;
          runtimeMode: string;
          paymentInputRef: string | null;
        }>();
        if (raced) {
          return await replayOrderAuthorization({
            db,
            existing: raced,
            memberId: member.id,
            purchasingAccountId: purchasingAccount.accountId,
            quoteId: String(payload.quoteId),
            paymentMethod,
            runtimeMode,
            paymentInputRef,
            requestId,
          });
        }
        const orderForQuote = await db.prepare(`
          SELECT id FROM commerce_orders WHERE quote_id = ? LIMIT 1
        `).bind(quote.id).first<{ id: string }>();
        if (orderForQuote) {
          throw new ReviewHttpError(409, "QUOTE_ALREADY_USED", "This quote already belongs to an order.");
        }
        throw error;
      }
      const pendingOrder = await getOrderForMember(orderId, member.id);
      if (!pendingOrder) {
        throw new ReviewHttpError(409, "QUOTE_UNAVAILABLE", "The quote or verified inventory changed before authorization was queued.");
      }
      return await replayOrderAuthorization({
        db,
        existing: {
          id: orderId,
          quoteId: quote.id,
          paymentMethod,
          runtimeMode,
          paymentInputRef,
        },
        memberId: member.id,
        purchasingAccountId: purchasingAccount.accountId,
        quoteId: quote.id,
        paymentMethod,
        runtimeMode,
        paymentInputRef,
        requestId,
        replayed: false,
      });
    }
    const paymentEventId = crypto.randomUUID();
    const authorizationRef = paymentMethod === "AMMOSYNC_CREDIT"
      ? accountCreditReference("auth", orderId)
      : paymentReference("auth", orderId);
    const paymentLabel = paymentMethod === "AMMOSYNC_CREDIT" ? "AmmoSync Credit" : "PaymentCo Merchant 0001";
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO commerce_orders (
            id, member_id, quote_id, product_id, merchant_id, client_request_id,
            quantity, fulfillment, amount_cents, payment_method, status, payment_authorization_ref
          )
          SELECT ?, member_id, id, product_id, ?, ?, quantity, fulfillment,
            subtotal_cents, ?, 'AUTHORIZED', ?
          FROM commerce_quotes
          WHERE id = ? AND member_id = ? AND status = 'ACTIVE' AND expires_at > ?
            AND (
              ? = 'PAYMENTCO'
              OR EXISTS (
                SELECT 1 FROM member_balances mb
                WHERE mb.member_id = commerce_quotes.member_id
                  AND mb.store_credit_available_cents >= commerce_quotes.subtotal_cents
              )
            )
        `).bind(orderId, quote.merchantId, payload.clientRequestId, paymentMethod, authorizationRef, quote.id, member.id, now, paymentMethod),
        db.prepare(`
          UPDATE commerce_quotes SET status = 'USED'
          WHERE id = ? AND EXISTS (SELECT 1 FROM commerce_orders WHERE id = ?)
        `).bind(quote.id, orderId),
        db.prepare(`
          UPDATE group_buy_conversion_items
          SET order_id = ?, status = 'ORDER_CREATED', updated_at = ?
          WHERE id = ? AND quote_id = ? AND status = 'QUOTE_CREATED'
            AND EXISTS (SELECT 1 FROM commerce_orders WHERE id = ? AND quote_id = ?)
        `).bind(orderId, now, quote.groupBuyConversionItemId, quote.id, orderId, quote.id),
        db.prepare(`
          INSERT INTO payment_events (id, order_id, member_id, merchant_id, event_type, amount_cents, provider, provider_reference)
          SELECT ?, id, member_id, merchant_id, 'AUTHORIZED', amount_cents,
            CASE WHEN payment_method = 'AMMOSYNC_CREDIT' THEN 'AMMOSYNC_CREDIT' ELSE 'SIMULATION' END, ?
          FROM commerce_orders WHERE id = ?
        `).bind(paymentEventId, authorizationRef, orderId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, member_id, ?, 'PAYMENT', ?,
            CASE WHEN payment_method = 'AMMOSYNC_CREDIT'
              THEN 'Authorized · AmmoSync Credit checked'
              ELSE 'Authorized · simulation' END,
            'order', id
          FROM commerce_orders WHERE id = ?
        `).bind(crypto.randomUUID(), `order-auth:${orderId}`, `${quote.manufacturer} ${quote.mpn} · ${paymentLabel}`, orderId),
        db.prepare(`
          INSERT INTO integration_outbox (
            id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
          )
          SELECT ?, ?, 'order', id, 'ORDER_AUTHORIZED', ?
          FROM commerce_orders WHERE id = ?
        `).bind(
          crypto.randomUUID(),
          `order:${orderId}:authorized`,
          JSON.stringify({ orderId, amountCents: quote.subtotalCents, paymentMethod }),
          orderId,
        ),
        db.prepare(`
          INSERT INTO audit_events (
            id, request_id, actor_member_id, actor_type, action,
            entity_type, entity_id, outcome, detail_json
          )
          SELECT ?, ?, member_id, 'MEMBER', 'ORDER_AUTHORIZED',
            'order', id, 'SUCCEEDED', ?
          FROM commerce_orders WHERE id = ?
        `).bind(
          crypto.randomUUID(),
          requestId,
          JSON.stringify({ paymentMethod, simulation: paymentMethod === "PAYMENTCO" }),
          orderId,
        ),
      ]);
    } catch (error) {
      const orderForQuote = await db.prepare("SELECT id FROM commerce_orders WHERE quote_id = ? AND member_id = ? LIMIT 1").bind(quote.id, member.id).first<{ id: string }>();
      if (orderForQuote) throw new ReviewHttpError(409, "QUOTE_ALREADY_USED", "This quote already belongs to an order.");
      throw error;
    }

    const order = await getOrderForMember(orderId, member.id);
    if (!order) {
      if (paymentMethod === "AMMOSYNC_CREDIT") {
        throw new ReviewHttpError(409, "INSUFFICIENT_AMMOSYNC_CREDIT", "The available AmmoSync Credit balance is below this order total.");
      }
      throw new ReviewHttpError(409, "QUOTE_UNAVAILABLE", "The quote could not be authorized.");
    }
    return jsonResponse({ order, simulation: true }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function replayOrderAuthorization(input: {
  db: D1Database;
  existing: {
    id: string;
    quoteId: string;
    paymentMethod: string;
    runtimeMode: string;
    paymentInputRef: string | null;
  };
  memberId: string;
  purchasingAccountId: string;
  quoteId: string;
  paymentMethod: "PAYMENTCO" | "AMMOSYNC_CREDIT";
  runtimeMode: "DEMO" | "PILOT" | "PRODUCTION";
  paymentInputRef: string;
  requestId: string;
  replayed?: boolean;
}) {
  if (
    input.existing.quoteId !== input.quoteId
    || input.existing.paymentMethod !== input.paymentMethod
    || input.existing.runtimeMode !== input.runtimeMode
    || (input.runtimeMode !== "DEMO" && input.existing.paymentInputRef !== input.paymentInputRef)
  ) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different order authorization.");
  }
  const order = await getOrderForMember(input.existing.id, input.memberId) as {
    status: string;
    runtimeMode: "DEMO" | "PILOT" | "PRODUCTION";
  } | null;
  if (!order) {
    throw new ReviewHttpError(409, "ORDER_NOT_PERSISTED", "The authorization order could not be read after persistence.");
  }
  const workflow = input.runtimeMode === "DEMO"
    ? null
    : await getLatestWorkflowStatus({
        db: input.db,
        workflowType: "ORDER",
        aggregateId: input.existing.id,
        domainStatus: order.status,
        runtimeMode: order.runtimeMode,
      });
  const pending = workflow?.nextAction === "WAIT";
  const custodyState = ["DECLINED", "CANCELLED"].includes(order.status)
    ? "RELEASED"
    : ["ALLOCATED", "PICKUP_RESERVED"].includes(order.status)
      ? "ALLOCATED"
      : "ESCROWED";
  return jsonResponse({
    order,
    simulation: input.runtimeMode === "DEMO",
    workflow,
    ...(input.runtimeMode === "DEMO" ? {} : { custody: { state: custodyState } }),
  }, {
    status: pending ? 202 : input.replayed === false && input.runtimeMode === "DEMO" ? 201 : 200,
    headers: {
      ...(input.replayed === false ? {} : { "idempotent-replayed": "true" }),
      ...(pending ? {
        location: `/api/orders/${input.existing.id}?accountId=${encodeURIComponent(input.purchasingAccountId)}`,
        "retry-after": "2",
      } : {}),
      "x-request-id": input.requestId,
    },
  });
}
