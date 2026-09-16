import { getD1 } from "@/db";
import {
  EXCHANGE_COMMISSION_BPS,
  EXCHANGE_PILOT_STATE_CODE,
  exchangePaymentReference,
  isExchangeStateEnabled,
  isPaymentVaultReference,
  isUuid,
} from "@/lib/commerce";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { businessDateForTimeZone } from "@/lib/reconciliation";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { prepareWorkflowCommand, sha256Hex, workflowEnqueueStatements } from "@/lib/workflow-commands";
import { exchangeTradeForResponse } from "@/lib/exchange-trade-response";
import { getLatestWorkflowStatus } from "@/lib/workflow-status";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { insertDeskTrade } from "@/lib/demo-desk-writes";
import {
  matchesPrivateExchangeQaTarget,
  parsePrivateExchangeQaAuditEvidence,
  PrivateExchangeQaAuditEvidenceError,
  PrivateExchangeQaConfigurationError,
  resolvePrivateExchangeQaConfiguration,
  type PrivateExchangeQaConfiguration,
  type PrivateExchangeQaScenario,
} from "@/lib/private-exchange-qa";
import { quarantinePrivateExchangeQaEscrow } from "@/lib/private-exchange-qa-store";
import {
  exchangeReceiptCode,
  exchangeSandboxEligibilityEvidence,
  exchangeSandboxReference,
  isPrivateExchangeSandboxEnabled,
  isPrivateExchangeSandboxMode,
  PRIVATE_EXCHANGE_SANDBOX_MODE,
  sandboxStageLabel,
  type ExchangeSandboxState,
} from "@/lib/exchange-sandbox";
import {
  finalizePrivateExchangeSandbox,
  recordPrivateExchangeSandboxException,
} from "@/lib/exchange-sandbox-store";
import type { ActiveMember } from "@/lib/review";

type StoredTrade = {
  id: string;
  clientRequestId: string;
  listingId: string;
  stateCode: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  merchandiseSubtotalCents: number;
  commissionCents: number;
  paymentCostCents: number;
  taxCents: number;
  handlingCents: number;
  sellerProceedsCents: number;
  totalCents: number;
  paymentProvider: string | null;
  paymentReference: string | null;
  runtimeMode: "DEMO" | "PILOT" | "PRODUCTION";
  paymentInputRef: string | null;
  sandboxState: ExchangeSandboxState | null;
  sandboxExceptionOpen: number;
  internalQaDetailJson: string | null;
  internalQaMarkerCount: number;
  internalQaValidMarkerCount: number;
  status: string;
  createdAt: string;
};

type ExchangePaymentFacts = {
  authorizationConfirmed: number;
  captureConfirmed: number;
  voidConfirmed: number;
  provider: string | null;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const environment = getServerEnvironment();
    let qaConfiguration: PrivateExchangeQaConfiguration | null;
    try {
      qaConfiguration = resolvePrivateExchangeQaConfiguration(
        environment,
        request.url,
      );
    } catch (error) {
      if (error instanceof PrivateExchangeQaConfigurationError) {
        throw new ReviewHttpError(404, "NOT_FOUND", "The requested resource was not found.");
      }
      throw error;
    }
    const buyer = await requireActiveMember();
    const runtimeMode = resolveRuntimeMode(environment);
    if (runtimeMode === "DEMO") assertSimulatedMoneyMovementAllowed(environment);
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "listingId", "quantity", "stateCode", "paymentInputRef", "sandboxMode"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(buyer, payload.accountId);
    if (purchasingAccount.accountType !== "CONSUMER") {
      throw new ReviewHttpError(404, "CONSUMER_ACCOUNT_REQUIRED", "Private Exchange buying is available only to Consumer accounts.");
    }
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (!isUuid(payload.listingId)) throw new ReviewHttpError(400, "INVALID_LISTING", "Select a valid Vault Verified listing.");
    if (!Number.isInteger(payload.quantity) || Number(payload.quantity) < 1 || Number(payload.quantity) > 25) {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "The working model supports 1–25 whole sealed boxes per trade.");
    }
    if (!isExchangeStateEnabled(payload.stateCode)) {
      throw new ReviewHttpError(403, "STATE_NOT_ENABLED", `The working Exchange is limited to the ${EXCHANGE_PILOT_STATE_CODE} pilot.`);
    }
    if (runtimeMode === "DEMO") {
      const trade = await insertDeskTrade({
        buyerMemberId: buyer.id,
        listingId: String(payload.listingId),
        quantity: Number(payload.quantity),
        clientRequestId: String(payload.clientRequestId),
      });
      return jsonResponse({
        trade,
        simulation: true,
        nextAction: "Payment confirmed. Custody moved seller vault → buyer vault.",
      }, { status: 201, headers: { "x-request-id": requestId } });
    }
    if (payload.sandboxMode !== undefined && !isPrivateExchangeSandboxMode(payload.sandboxMode)) {
      throw new ReviewHttpError(400, "INVALID_SANDBOX_MODE", "Select the supported private transaction sandbox.");
    }
    if (runtimeMode !== "DEMO" && payload.sandboxMode !== undefined) {
      throw new ReviewHttpError(409, "SANDBOX_MODE_MISMATCH", "The private transaction sandbox is available only in the fail-closed Demo runtime.");
    }
    if (qaConfiguration && (
      !isPrivateExchangeSandboxMode(payload.sandboxMode)
      || !matchesPrivateExchangeQaTarget(qaConfiguration, {
        buyerMemberId: buyer.id,
        listingId: String(payload.listingId ?? ""),
        quantity: Number(payload.quantity),
        tradeRequestId: String(payload.clientRequestId ?? ""),
      })
    )) {
      throw new ReviewHttpError(404, "NOT_FOUND", "The requested resource was not found.");
    }
    if (isPrivateExchangeSandboxMode(payload.sandboxMode)
      && !isPrivateExchangeSandboxEnabled(environment)) {
      throw new ReviewHttpError(503, "PRIVATE_SANDBOX_DISABLED", "The private transaction sandbox is not enabled for this deployment.");
    }
    const paymentInputRef = typeof payload.paymentInputRef === "string"
      ? payload.paymentInputRef.trim()
      : "";
    if (
      runtimeMode !== "DEMO"
      && !isPaymentVaultReference(paymentInputRef)
    ) {
      throw new ReviewHttpError(400, "PAYMENT_INPUT_REQUIRED", "Use an opaque payment-vault reference for the Exchange authorization.");
    }

    const db = getD1();
    const existing = await findTrade(db, buyer.id, payload.clientRequestId);
    if (existing) {
      return await replayOrConflict(
        db,
        existing,
        payload,
        requestId,
        runtimeMode,
        paymentInputRef,
        buyer,
        qaConfiguration,
      );
    }

    const listing = await db.prepare(`
      SELECT l.product_id AS productId, l.warehouse_code AS warehouseCode,
        l.seller_kind AS sellerKind, l.seller_member_id AS sellerMemberId,
        l.source_consignment_id AS sourceConsignmentId,
        l.ask_unit_price_cents AS askUnitPriceCents,
        l.quantity_available AS quantityAvailable, l.status,
        c.submitted_by_member_id AS consignmentSubmitterId
      FROM exchange_listings l
      LEFT JOIN dealer_consignments c ON c.id = l.source_consignment_id
      WHERE l.id = ? AND l.state_code = ?
      LIMIT 1
    `).bind(payload.listingId, EXCHANGE_PILOT_STATE_CODE).first<{
      productId: string;
      warehouseCode: string;
      sellerKind: "MEMBER" | "DEALER";
      sellerMemberId: string | null;
      sourceConsignmentId: string | null;
      askUnitPriceCents: number;
      quantityAvailable: number;
      status: string;
      consignmentSubmitterId: string | null;
    }>();
    if (!listing) throw new ReviewHttpError(404, "LISTING_NOT_FOUND", "The Vault Verified listing was not found.");
    if (listing.status !== "ACTIVE" || Number(listing.quantityAvailable) < Number(payload.quantity)) {
      throw new ReviewHttpError(409, "LISTING_UNAVAILABLE", "The listing is no longer active or does not have enough Vault Verified boxes.");
    }
    if (listing.sellerMemberId === buyer.id || listing.consignmentSubmitterId === buyer.id) {
      throw new ReviewHttpError(409, "SELF_TRADE_BLOCKED", "An account cannot buy its own member or dealer consignment listing.");
    }
    if (listing.sellerKind === "DEALER" && !listing.sourceConsignmentId) {
      throw new ReviewHttpError(409, "CONSIGNMENT_CUSTODY_MISSING", "This dealer listing is missing its custody correlation.");
    }
    if (isPrivateExchangeSandboxMode(payload.sandboxMode)
      && (listing.sellerKind !== "MEMBER" || !listing.sellerMemberId)) {
      throw new ReviewHttpError(
        409,
        "PRIVATE_MEMBER_LISTING_REQUIRED",
        "The private counterparty sandbox requires a Vault Verified member listing.",
      );
    }

    const tradeId = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member: buyer,
      capabilities: ["EXCHANGE_BUY"],
      productId: listing.productId,
      entityType: "exchange_trade",
      entityId: tradeId,
      requestId,
      actionKeyPrefix: `exchange-trade:${tradeId}:create`,
    });
    const quantity = Number(payload.quantity);
    if (runtimeMode === "DEMO" && isPrivateExchangeSandboxMode(payload.sandboxMode)) {
      return await beginPrivateSandboxTrade({
        authorization,
        buyer,
        db,
        listing: {
          ...listing,
          sellerMemberId: String(listing.sellerMemberId),
        },
        payload,
        quantity,
        requestId,
        tradeId,
        qaConfiguration,
      });
    }
    if (runtimeMode !== "DEMO") {
      const businessDate = businessDateForTimeZone(
        new Date(),
        typeof environment.AMMOSYNC_BUSINESS_TIME_ZONE === "string"
          ? environment.AMMOSYNC_BUSINESS_TIME_ZONE
          : "America/Phoenix",
      );
      const merchandiseSubtotalCents = Number(listing.askUnitPriceCents) * quantity;
      const commissionCents = Math.floor(
        (merchandiseSubtotalCents * EXCHANGE_COMMISSION_BPS + 5000) / 10000,
      );
      const totalCents = merchandiseSubtotalCents;
      const escrowAccount = {
        id: custodyAccountId.exchangeTradeEscrow(tradeId, listing.warehouseCode),
        accountType: "EXCHANGE_TRADE_ESCROW" as const,
        warehouseCode: listing.warehouseCode,
        entityType: "exchange_trade",
        entityId: tradeId,
      };
      const sourceAccountId = listing.sellerKind === "MEMBER"
        ? custodyAccountId.exchangeReserved(String(payload.listingId), listing.warehouseCode)
        : custodyAccountId.dealerConsignment(String(listing.sourceConsignmentId), listing.warehouseCode);
      const tradeGuard = { table: "exchange_trades" as const, id: tradeId, status: "PROCESSING" };
      const lotTransfer = await prepareLotTransferStatements({
        db,
        fromAccountId: sourceAccountId,
        toAccountId: escrowAccount.id,
        productId: listing.productId,
        quantity,
        receivedCost: "PRESERVE",
        correlationType: "EXCHANGE_TRADE_ESCROW",
        correlationId: tradeId,
        dedupePrefix: `exchange-trade:${tradeId}:escrow`,
        requestId,
        actorMemberId: buyer.id,
        guard: tradeGuard,
      });
      const command = await prepareWorkflowCommand({
        workflowType: "EXCHANGE_TRADE",
        aggregateId: tradeId,
        actorMemberId: buyer.id,
        clientRequestId: String(payload.clientRequestId),
        requestId,
        runtimeMode,
        businessDate,
        dedupeKey: `exchange-trade:${tradeId}:payment-authorize:v1`,
        commandType: "PAYMENT_AUTHORIZE",
        payload: {
          tradeId,
          listingId: String(payload.listingId),
          buyerMemberId: buyer.id,
          quantity,
          amountCents: totalCents,
          currency: "USD",
          purpose: "EXCHANGE_TRADE",
        },
        sensitiveInputRef: paymentInputRef,
        fromState: "NONE",
        expectedState: "PAYMENT_AUTHORIZATION_PENDING",
        successState: "PAYMENT_AUTHORIZED",
        rejectionState: "PAYMENT_AUTHORIZATION_REJECTED",
        amountCents: totalCents,
        currency: "USD",
        requestSource: "MEMBER",
        requestActorMemberId: buyer.id,
        requestReasonCode: "EXCHANGE_TRADE_RESERVED",
        requestDetail: {
          listingId: String(payload.listingId),
          quantity,
          escrowAccountId: escrowAccount.id,
        },
      });
      try {
        await db.batch([
          db.prepare(`
            INSERT INTO exchange_trades (
              id, listing_id, buyer_member_id, client_request_id, product_id,
              warehouse_code, state_code, quantity, unit_price_cents,
              merchandise_subtotal_cents, commission_bps, commission_cents,
              payment_cost_cents, tax_cents, handling_cents, seller_proceeds_cents,
              total_cents, payment_provider, payment_reference, runtime_mode,
              business_date, status
            )
            SELECT ?, l.id, ?, ?, l.product_id, l.warehouse_code, l.state_code,
              ?, l.ask_unit_price_cents, l.ask_unit_price_cents * ?, ?, ?,
              0, 0, 0, (l.ask_unit_price_cents * ?) - ?, l.ask_unit_price_cents * ?,
              NULL, NULL, ?, ?, 'PROCESSING'
            FROM exchange_listings l
            WHERE l.id = ? AND l.status = 'ACTIVE'
              AND l.verification_status = 'VAULT_VERIFIED'
              AND l.state_code = ? AND l.quantity_available >= ?
              AND l.product_id = ? AND l.warehouse_code = ?
              AND l.ask_unit_price_cents = ?
              AND (l.seller_member_id IS NULL OR l.seller_member_id <> ?)
              AND NOT EXISTS (
                SELECT 1 FROM dealer_consignments c
                WHERE c.id = l.source_consignment_id AND c.submitted_by_member_id = ?
              )
          `).bind(
            tradeId,
            buyer.id,
            payload.clientRequestId,
            quantity,
            quantity,
            EXCHANGE_COMMISSION_BPS,
            commissionCents,
            quantity,
            commissionCents,
            quantity,
            runtimeMode,
            businessDate,
            payload.listingId,
            EXCHANGE_PILOT_STATE_CODE,
            quantity,
            listing.productId,
            listing.warehouseCode,
            Number(listing.askUnitPriceCents),
            buyer.id,
            buyer.id,
          ),
          custodyAccountStatement(db, escrowAccount, tradeGuard),
          ...lotTransfer.statements,
          db.prepare(`
            UPDATE exchange_listings
            SET quantity_available = quantity_available - ?,
              status = CASE WHEN quantity_available = ? THEN 'SOLD_OUT' ELSE 'ACTIVE' END,
              updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'ACTIVE' AND quantity_available >= ?
              AND EXISTS (
                SELECT 1 FROM exchange_trades
                WHERE id = ? AND status = 'PROCESSING'
              )
          `).bind(quantity, quantity, payload.listingId, quantity, tradeId),
          ...eligibilityAuthorizationStatements(db, authorization),
          ...workflowEnqueueStatements(db, command),
          db.prepare(`
            INSERT INTO exchange_settlement_states (
              trade_id, state, authorization_command_id, legacy_imported, updated_at
            )
            SELECT id, 'AUTHORIZATION_PENDING', ?, 0, ?
            FROM exchange_trades
            WHERE id = ? AND status = 'PROCESSING'
          `).bind(command.command.id, command.command.createdAt, tradeId),
          db.prepare(`
            INSERT INTO activity_events (
              id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
            )
            SELECT ?, buyer_member_id, ?, 'CUSTODY',
              quantity || ' sealed boxes reserved in exact-lot escrow',
              'Payment authorization pending', 'exchange_trade', id
            FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
          `).bind(crypto.randomUUID(), `exchange-trade-pending:${tradeId}`, tradeId),
          db.prepare(`
            INSERT INTO integration_outbox (
              id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
            )
            SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_PROCESSING', ?
            FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
          `).bind(
            crypto.randomUUID(),
            `exchange-trade:${tradeId}:processing`,
            JSON.stringify({
              tradeId,
              listingId: payload.listingId,
              quantity,
              commissionBps: EXCHANGE_COMMISSION_BPS,
            }),
            tradeId,
          ),
          db.prepare(`
            INSERT INTO audit_events (
              id, request_id, actor_member_id, actor_type, action,
              entity_type, entity_id, outcome, detail_json
            )
            SELECT ?, ?, buyer_member_id, 'MEMBER', 'EXCHANGE_TRADE_PAYMENT_QUEUED',
              'exchange_trade', id, 'SUCCEEDED', ?
            FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
          `).bind(
            crypto.randomUUID(),
            requestId,
            JSON.stringify({ runtimeMode, escrowed: true, stateCode: EXCHANGE_PILOT_STATE_CODE }),
            tradeId,
          ),
        ]);
      } catch (error) {
        const raced = await findTrade(db, buyer.id, payload.clientRequestId);
        if (raced) return await replayOrConflict(db, raced, payload, requestId, runtimeMode, paymentInputRef, buyer);
        throw error;
      }
      const trade = await findTradeById(db, tradeId, buyer.id);
      if (!trade) {
        throw new ReviewHttpError(409, "LISTING_UNAVAILABLE", "The listing or exact-lot custody changed before the trade was reserved.");
      }
      return await replayOrConflict(
        db,
        trade,
        payload,
        requestId,
        runtimeMode,
        paymentInputRef,
        buyer,
        null,
        false,
      );
    }
    const providerReference = exchangePaymentReference(tradeId);
    const buyerAccount = {
      id: custodyAccountId.memberAvailable(buyer.id, listing.warehouseCode),
      accountType: "MEMBER_AVAILABLE" as const,
      warehouseCode: listing.warehouseCode,
      memberId: buyer.id,
    };
    const sourceAccountId = listing.sellerKind === "MEMBER"
      ? custodyAccountId.exchangeReserved(String(payload.listingId), listing.warehouseCode)
      : custodyAccountId.dealerConsignment(String(listing.sourceConsignmentId), listing.warehouseCode);
    const tradeGuard = { table: "exchange_trades" as const, id: tradeId };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: sourceAccountId,
      toAccountId: buyerAccount.id,
      productId: listing.productId,
      quantity,
      receivedCost: Number(listing.askUnitPriceCents) * quantity,
      correlationType: "EXCHANGE_TRADE",
      correlationId: tradeId,
      dedupePrefix: `exchange-trade:${tradeId}:allocate`,
      requestId,
      actorMemberId: buyer.id,
      guard: tradeGuard,
    });
    const releasedCostCents = lotTransfer.allocations.reduce(
      (sum, allocation) => sum + Number(allocation.releasedCostCents),
      0,
    );
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO exchange_trades (
            id, listing_id, buyer_member_id, client_request_id, product_id,
            warehouse_code, state_code, quantity, unit_price_cents,
            merchandise_subtotal_cents, commission_bps, commission_cents,
            payment_cost_cents, tax_cents, handling_cents, seller_proceeds_cents,
            total_cents, payment_provider, payment_reference, status
          )
          SELECT ?, l.id, ?, ?, l.product_id, l.warehouse_code, l.state_code,
            ?, l.ask_unit_price_cents, l.ask_unit_price_cents * ?, ?,
            CAST(((l.ask_unit_price_cents * ?) * ? + 5000) / 10000 AS INTEGER),
            0, 0, 0,
            (l.ask_unit_price_cents * ?) - CAST(((l.ask_unit_price_cents * ?) * ? + 5000) / 10000 AS INTEGER),
            l.ask_unit_price_cents * ?, 'SIMULATION', ?, 'ALLOCATED'
          FROM exchange_listings l
          WHERE l.id = ? AND l.status = 'ACTIVE' AND l.verification_status = 'VAULT_VERIFIED'
            AND l.state_code = ? AND l.quantity_available >= ?
            AND (l.seller_member_id IS NULL OR l.seller_member_id <> ?)
            AND NOT EXISTS (
              SELECT 1 FROM dealer_consignments c
              WHERE c.id = l.source_consignment_id AND c.submitted_by_member_id = ?
            )
            AND (
              l.seller_kind = 'DEALER' OR EXISTS (
                SELECT 1 FROM custody_positions cp
                WHERE cp.member_id = l.seller_member_id AND cp.product_id = l.product_id
                  AND cp.status = 'AVAILABLE' AND cp.sealed_boxes >= ?
              )
            )
        `).bind(
          tradeId,
          buyer.id,
          payload.clientRequestId,
          quantity,
          quantity,
          EXCHANGE_COMMISSION_BPS,
          quantity,
          EXCHANGE_COMMISSION_BPS,
          quantity,
          quantity,
          EXCHANGE_COMMISSION_BPS,
          quantity,
          providerReference,
          payload.listingId,
          EXCHANGE_PILOT_STATE_CODE,
          quantity,
          buyer.id,
          buyer.id,
          quantity,
        ),
        custodyAccountStatement(db, buyerAccount, tradeGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO exchange_custody_movements (
            id, trade_id, member_id, participant_kind, participant_label,
            product_id, warehouse_code, movement_type, quantity_delta
          )
          SELECT ?, t.id, l.seller_member_id, l.seller_kind, l.seller_label,
            t.product_id, t.warehouse_code, 'EXCHANGE_RELEASE', -t.quantity
          FROM exchange_trades t JOIN exchange_listings l ON l.id = t.listing_id
          WHERE t.id = ?
        `).bind(crypto.randomUUID(), tradeId),
        db.prepare(`
          INSERT INTO exchange_custody_movements (
            id, trade_id, member_id, participant_kind, participant_label,
            product_id, warehouse_code, movement_type, quantity_delta
          )
          SELECT ?, t.id, t.buyer_member_id, 'MEMBER', tm.display_name,
            t.product_id, t.warehouse_code, 'EXCHANGE_RECEIPT', t.quantity
          FROM exchange_trades t JOIN team_members tm ON tm.id = t.buyer_member_id
          WHERE t.id = ?
        `).bind(crypto.randomUUID(), tradeId),
        db.prepare(`
          UPDATE custody_positions
          SET total_cost_cents = total_cost_cents - ?,
            sealed_boxes = sealed_boxes - ?,
            status = CASE WHEN sealed_boxes = ? THEN 'CLOSED' ELSE 'AVAILABLE' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE (member_id, product_id) = (
            SELECT l.seller_member_id, t.product_id
            FROM exchange_trades t JOIN exchange_listings l ON l.id = t.listing_id
            WHERE t.id = ? AND l.seller_kind = 'MEMBER'
          ) AND sealed_boxes >= ? AND total_cost_cents >= ?
        `).bind(releasedCostCents, quantity, quantity, tradeId, quantity, releasedCostCents),
        db.prepare(`
          INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at)
          SELECT t.buyer_member_id, t.product_id, t.quantity, t.total_cents, 'AVAILABLE', CURRENT_TIMESTAMP
          FROM exchange_trades t WHERE t.id = ?
          ON CONFLICT(member_id, product_id) DO UPDATE SET
            sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
            total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
            status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
        `).bind(tradeId),
        db.prepare(`
          UPDATE exchange_listings
          SET quantity_available = quantity_available - ?,
            status = CASE WHEN quantity_available = ? THEN 'SOLD_OUT' ELSE 'ACTIVE' END,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND EXISTS (SELECT 1 FROM exchange_trades WHERE id = ?)
        `).bind(quantity, quantity, payload.listingId, tradeId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, t.buyer_member_id, ?, 'CUSTODY',
            t.quantity || ' sealed boxes acquired · ' || p.manufacturer || ' ' || p.mpn,
            'Exchange allocated · simulated settlement', 'exchange_trade', t.id
          FROM exchange_trades t JOIN products p ON p.id = t.product_id WHERE t.id = ?
        `).bind(crypto.randomUUID(), `exchange-trade-buyer:${tradeId}`, tradeId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, l.seller_member_id, ?, 'CUSTODY',
            t.quantity || ' sealed boxes sold · ' || p.manufacturer || ' ' || p.mpn,
            '3% commission recorded · proceeds simulated', 'exchange_trade', t.id
          FROM exchange_trades t
          JOIN exchange_listings l ON l.id = t.listing_id
          JOIN products p ON p.id = t.product_id
          WHERE t.id = ? AND l.seller_member_id IS NOT NULL
        `).bind(crypto.randomUUID(), `exchange-trade-seller:${tradeId}`, tradeId),
        db.prepare(`
          INSERT INTO integration_outbox (
            id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
          )
          SELECT ?, ?, 'exchange_trade', id, 'EXCHANGE_TRADE_ALLOCATED', ?
          FROM exchange_trades WHERE id = ?
        `).bind(
          crypto.randomUUID(),
          `exchange-trade:${tradeId}:allocated`,
          JSON.stringify({ tradeId, listingId: payload.listingId, quantity, commissionBps: EXCHANGE_COMMISSION_BPS }),
          tradeId,
        ),
        db.prepare(`
          INSERT INTO audit_events (
            id, request_id, actor_member_id, actor_type, action,
            entity_type, entity_id, outcome, detail_json
          )
          SELECT ?, ?, buyer_member_id, 'MEMBER', 'EXCHANGE_TRADE_ALLOCATED',
            'exchange_trade', id, 'SUCCEEDED', ?
          FROM exchange_trades WHERE id = ?
        `).bind(
          crypto.randomUUID(),
          requestId,
          JSON.stringify({ stateCode: EXCHANGE_PILOT_STATE_CODE, paymentProvider: "SIMULATION" }),
          tradeId,
        ),
      ]);
    } catch (error) {
      const raced = await findTrade(db, buyer.id, payload.clientRequestId);
      if (raced) return await replayOrConflict(db, raced, payload, requestId, runtimeMode, paymentInputRef, buyer);
      throw error;
    }

    const trade = await findTradeById(db, tradeId, buyer.id);
    if (!trade) {
      throw new ReviewHttpError(409, "LISTING_UNAVAILABLE", "The listing is unavailable, belongs to this account, or no longer has enough Vault Verified boxes.");
    }
    return jsonResponse({
      trade: exchangeTradeForResponse(trade),
      feePolicy: {
        commissionBps: EXCHANGE_COMMISSION_BPS,
        basis: "MERCHANDISE_SUBTOTAL_ONLY",
        otherCostsSeparate: true,
      },
      payment: { provider: "SIMULATION", realFundsMoved: false },
      custody: { state: "ALLOCATED", directHandoff: false },
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function beginPrivateSandboxTrade(input: {
  authorization: Awaited<ReturnType<typeof requireCommerceAuthorization>>;
  buyer: ActiveMember;
  db: D1Database;
  listing: {
    productId: string;
    warehouseCode: string;
    sellerMemberId: string;
    askUnitPriceCents: number;
  };
  payload: Record<string, unknown>;
  quantity: number;
  qaConfiguration: PrivateExchangeQaConfiguration | null;
  requestId: string;
  tradeId: string;
}) {
  const merchandiseSubtotalCents = Number(input.listing.askUnitPriceCents) * input.quantity;
  const commissionCents = Math.floor(
    (merchandiseSubtotalCents * EXCHANGE_COMMISSION_BPS + 5000) / 10000,
  );
  const sellerProceedsCents = merchandiseSubtotalCents - commissionCents;
  const now = Math.floor(Date.now() / 1000);
  const paymentHoldReference = exchangeSandboxReference("hold", input.tradeId);
  const eligibilityEvidenceSha256 = await exchangeSandboxEligibilityEvidence({
    buyerMemberId: input.buyer.id,
    productId: input.listing.productId,
    requestId: input.requestId,
    stateCode: EXCHANGE_PILOT_STATE_CODE,
    tradeId: input.tradeId,
  });
  const buyerHoldReceipt = exchangeReceiptCode("BUYER", "HOLD");
  const sellerHoldReceipt = exchangeReceiptCode("SELLER", "HOLD");
  const escrowAccount = {
    id: custodyAccountId.exchangeTradeEscrow(input.tradeId, input.listing.warehouseCode),
    accountType: "EXCHANGE_TRADE_ESCROW" as const,
    warehouseCode: input.listing.warehouseCode,
    entityType: "exchange_trade",
    entityId: input.tradeId,
  };
  const tradeGuard = {
    table: "exchange_trades" as const,
    id: input.tradeId,
    status: "PROCESSING",
  };
  const lotTransfer = await prepareLotTransferStatements({
    db: input.db,
    fromAccountId: custodyAccountId.exchangeReserved(
      String(input.payload.listingId),
      input.listing.warehouseCode,
    ),
    toAccountId: escrowAccount.id,
    productId: input.listing.productId,
    quantity: input.quantity,
    receivedCost: "PRESERVE",
    correlationType: "ADJUSTMENT",
    correlationId: `exchange-sandbox:${input.tradeId}:escrow`,
    dedupePrefix: `exchange-trade:${input.tradeId}:sandbox-escrow`,
    requestId: input.requestId,
    actorMemberId: input.buyer.id,
    guard: tradeGuard,
    verifiedOnly: true,
  });
  const qaTargetSha256 = input.qaConfiguration
    ? await sha256Hex(JSON.stringify({
        buyerMemberId: input.buyer.id,
        listingId: String(input.payload.listingId),
        quantity: input.quantity,
        tradeRequestId: String(input.payload.clientRequestId),
      }))
    : null;
  const qaAuditStatements = input.qaConfiguration && qaTargetSha256
    ? [input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        VALUES (
          ?, ?, NULL, 'SYSTEM', 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED',
          'exchange_trade', (
            SELECT trade.id
            FROM exchange_trades trade
            JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
            WHERE trade.id = ? AND trade.runtime_mode = 'DEMO'
              AND trade.status = 'PROCESSING'
              AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
              AND CAST(strftime('%s', 'now') AS INTEGER) < ?
          ), 'SUCCEEDED', ?
        )
      `).bind(
        crypto.randomUUID(),
        input.requestId,
        input.tradeId,
        input.qaConfiguration.expiresAt,
        JSON.stringify({
          directiveId: input.qaConfiguration.directiveId,
          expiresAt: input.qaConfiguration.expiresAt,
          externalProviderWrites: false,
          realFundsMoved: false,
          runtimeMode: "DEMO",
          scenario: input.qaConfiguration.scenario,
          targetSha256: qaTargetSha256,
          version: 1,
        }),
      )]
    : [];

  try {
    await input.db.batch([
      input.db.prepare(`
        INSERT INTO exchange_trades (
          id, listing_id, buyer_member_id, client_request_id, product_id,
          warehouse_code, state_code, quantity, unit_price_cents,
          merchandise_subtotal_cents, commission_bps, commission_cents,
          payment_cost_cents, tax_cents, handling_cents, seller_proceeds_cents,
          total_cents, payment_provider, payment_reference, runtime_mode, status
        )
        SELECT ?, listing.id, ?, ?, listing.product_id,
          listing.warehouse_code, listing.state_code, ?, listing.ask_unit_price_cents,
          listing.ask_unit_price_cents * ?, ?, ?, 0, 0, 0, ?,
          listing.ask_unit_price_cents * ?, 'SIMULATION', ?, 'DEMO', 'PROCESSING'
        FROM exchange_listings listing
        WHERE listing.id = ? AND listing.status = 'ACTIVE'
          AND listing.seller_kind = 'MEMBER'
          AND listing.seller_member_id = ?
          AND listing.seller_member_id <> ?
          AND listing.verification_status = 'VAULT_VERIFIED'
          AND listing.state_code = ?
          AND listing.quantity_available >= ?
          AND listing.product_id = ?
          AND listing.warehouse_code = ?
          AND listing.ask_unit_price_cents = ?
      `).bind(
        input.tradeId,
        input.buyer.id,
        input.payload.clientRequestId,
        input.quantity,
        input.quantity,
        EXCHANGE_COMMISSION_BPS,
        commissionCents,
        sellerProceedsCents,
        input.quantity,
        paymentHoldReference,
        input.payload.listingId,
        input.listing.sellerMemberId,
        input.buyer.id,
        EXCHANGE_PILOT_STATE_CODE,
        input.quantity,
        input.listing.productId,
        input.listing.warehouseCode,
        Number(input.listing.askUnitPriceCents),
      ),
      input.db.prepare(`
        INSERT INTO exchange_trade_sandbox_states (
          trade_id, state, payment_hold_reference, eligibility_evidence_sha256,
          verification_outcome, version, created_at, updated_at
        )
        SELECT id, 'FUNDS_HELD_VERIFICATION_PENDING', ?, ?, 'PENDING', 1, ?, ?
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
      `).bind(
        paymentHoldReference,
        eligibilityEvidenceSha256,
        now,
        now,
        input.tradeId,
      ),
      custodyAccountStatement(input.db, escrowAccount, tradeGuard),
      ...lotTransfer.statements,
      input.db.prepare(`
        UPDATE exchange_listings
        SET quantity_available = quantity_available - ?,
          status = CASE WHEN quantity_available = ? THEN 'SOLD_OUT' ELSE 'ACTIVE' END,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'ACTIVE' AND quantity_available >= ?
          AND EXISTS (
            SELECT 1 FROM exchange_trades
            WHERE id = ? AND status = 'PROCESSING'
          )
      `).bind(
        input.quantity,
        input.quantity,
        input.payload.listingId,
        input.quantity,
        input.tradeId,
      ),
      ...eligibilityAuthorizationStatements(input.db, input.authorization),
      input.db.prepare(`
        INSERT INTO exchange_trade_timeline_events (
          id, trade_id, dedupe_key, visibility, event_type, state,
          summary, actor_type, actor_member_id, occurred_at
        )
        SELECT ?, id, ?, 'PARTICIPANTS', 'MATCH_CREATED',
          'FUNDS_HELD_VERIFICATION_PENDING',
          'A private match was created without revealing either counterparty.',
          'MEMBER', buyer_member_id, ?
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${input.tradeId}:sandbox-match`,
        now,
        input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO exchange_trade_timeline_events (
          id, trade_id, dedupe_key, visibility, event_type, state,
          summary, actor_type, actor_member_id, occurred_at
        )
        SELECT ?, id, ?, 'PARTICIPANTS', 'FUNDS_HELD',
          'FUNDS_HELD_VERIFICATION_PENDING',
          'The simulated buyer payment is held while automated custody checks run.',
          'SYSTEM', NULL, ?
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${input.tradeId}:sandbox-hold`,
        now,
        input.tradeId,
      ),
      sandboxReceiptStatement(input.db, {
        audience: "BUYER",
        commissionCents,
        issuedAt: now,
        merchandiseSubtotalCents,
        receiptCode: buyerHoldReceipt,
        receiptType: "PAYMENT_HOLD",
        sellerProceedsCents,
        status: "HELD",
        tradeId: input.tradeId,
      }),
      sandboxReceiptStatement(input.db, {
        audience: "SELLER",
        commissionCents,
        issuedAt: now,
        merchandiseSubtotalCents,
        receiptCode: sellerHoldReceipt,
        receiptType: "PAYMENT_HOLD",
        sellerProceedsCents,
        status: "HELD",
        tradeId: input.tradeId,
      }),
      input.db.prepare(`
        INSERT INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        )
        SELECT ?, buyer_member_id, ?, 'PAYMENT',
          quantity || ' sealed boxes matched with a verified seller',
          'Simulated funds held · automated custody verification pending', 'exchange_trade', id
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${input.tradeId}:sandbox-buyer`,
        input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        )
        SELECT ?, listing.seller_member_id, ?, 'PAYMENT',
          trade.quantity || ' sealed boxes matched with a verified buyer',
          'Simulated funds held · automated custody verification pending', 'exchange_trade', trade.id
        FROM exchange_trades trade
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE trade.id = ? AND trade.status = 'PROCESSING'
          AND listing.seller_member_id IS NOT NULL
      `).bind(
        crypto.randomUUID(),
        `exchange-trade:${input.tradeId}:sandbox-seller`,
        input.tradeId,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT ?, ?, buyer_member_id, 'MEMBER', 'PRIVATE_EXCHANGE_MATCH_CREATED',
          'exchange_trade', id, 'SUCCEEDED', ?
        FROM exchange_trades WHERE id = ? AND status = 'PROCESSING'
      `).bind(
        crypto.randomUUID(),
        input.requestId,
        JSON.stringify({
          exactLotEscrowed: true,
          realFundsMoved: false,
          sandboxMode: PRIVATE_EXCHANGE_SANDBOX_MODE,
        }),
        input.tradeId,
      ),
      ...qaAuditStatements,
    ]);
  } catch (error) {
    const raced = await findTrade(
      input.db,
      input.buyer.id,
      String(input.payload.clientRequestId),
    );
    if (raced) {
      return await replayOrConflict(
        input.db,
        raced,
        input.payload,
        input.requestId,
        "DEMO",
        "",
        input.buyer,
        input.qaConfiguration,
      );
    }
    throw error;
  }

  const securedTrade = await findTradeById(input.db, input.tradeId, input.buyer.id);
  if (!securedTrade?.sandboxState) {
    throw new ReviewHttpError(
      409,
      "PRIVATE_MATCH_RETRY_REQUIRED",
      "Verified inventory changed while the private match was being secured. Retry the same request safely.",
    );
  }

  await applyPrivateVerificationOrQaScenario({
    buyer: input.buyer,
    clientRequestId: String(input.payload.clientRequestId),
    db: input.db,
    requestId: input.requestId,
    trade: securedTrade,
  });
  const trade = await findTradeById(input.db, input.tradeId, input.buyer.id);
  if (!trade?.sandboxState) {
    throw new ReviewHttpError(
      409,
      "LISTING_UNAVAILABLE",
      "The listing or its verified exact-lot custody changed before the private match was secured.",
    );
  }
  return jsonResponse({
    trade: {
      ...exchangeTradeForResponse(trade),
      participantRole: "BUYER",
      counterpartyLabel: "Verified seller",
    },
    sandbox: {
      mode: PRIVATE_EXCHANGE_SANDBOX_MODE,
      state: trade.sandboxState,
      stageLabel: sandboxStageLabel(trade.sandboxState, Number(trade.sandboxExceptionOpen) === 1),
      exceptionOpen: Number(trade.sandboxExceptionOpen) === 1,
      realFundsMoved: false,
      directCounterpartyContact: false,
    },
    feePolicy: {
      commissionBps: EXCHANGE_COMMISSION_BPS,
      basis: "MERCHANDISE_SUBTOTAL_ONLY",
      otherCostsSeparate: true,
    },
    payment: {
      state: trade.sandboxState === "SETTLED" ? "CAPTURED_SIMULATION" : "HELD_SIMULATION",
      realFundsMoved: false,
    },
    custody: {
      state: trade.sandboxState === "SETTLED" ? "ALLOCATED" : "NEUTRAL_ESCROW",
      directHandoff: false,
    },
  }, {
    status: trade.sandboxState === "SETTLED" ? 201 : 202,
    headers: {
      ...(trade.sandboxState === "SETTLED" ? {} : {
        location: `/api/exchange/trades/${input.tradeId}?accountId=${encodeURIComponent(String(input.payload.accountId))}`,
        "retry-after": "3",
      }),
      "x-request-id": input.requestId,
    },
  });
}

function sandboxReceiptStatement(db: D1Database, input: {
  audience: "BUYER" | "SELLER";
  commissionCents: number;
  issuedAt: number;
  merchandiseSubtotalCents: number;
  receiptCode: string;
  receiptType: "PAYMENT_HOLD" | "SETTLEMENT" | "HOLD_RELEASE";
  sellerProceedsCents: number;
  status: "HELD" | "SETTLED" | "RELEASED";
  tradeId: string;
}) {
  return db.prepare(`
    INSERT INTO exchange_trade_receipts (
      id, trade_id, audience, receipt_type, receipt_code, status,
      merchandise_subtotal_cents, commission_cents,
      seller_proceeds_cents, buyer_total_cents, issued_at
    )
    SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, total_cents, ?
    FROM exchange_trades WHERE id = ?
  `).bind(
    crypto.randomUUID(),
    input.audience,
    input.receiptType,
    input.receiptCode,
    input.status,
    input.merchandiseSubtotalCents,
    input.commissionCents,
    input.sellerProceedsCents,
    input.issuedAt,
    input.tradeId,
  );
}

async function runAutomaticPrivateVerification(input: {
  buyer: ActiveMember;
  clientRequestId: string;
  db: D1Database;
  requestId: string;
  tradeId: string;
}) {
  try {
    await finalizePrivateExchangeSandbox({
      actionType: "AUTOMATED_VERIFY",
      actor: input.buyer,
      clientRequestId: input.clientRequestId,
      db: input.db,
      requestId: input.requestId,
      tradeId: input.tradeId,
    });
  } catch (error) {
    if (error instanceof ReviewHttpError && error.code === "PRIVATE_TRADE_ALREADY_CLOSED") return;
    if (error instanceof ReviewHttpError && [
      "AUTOMATED_EXCEPTION_OPEN",
      "ELIGIBILITY_REVALIDATION_REQUIRED",
      "VERIFIED_LOT_COVERAGE_REQUIRED",
    ].includes(error.code)) {
      await recordPrivateExchangeSandboxException({
        db: input.db,
        failureCode: error.code,
        requestId: input.requestId,
        tradeId: input.tradeId,
      });
      return;
    }
    throw error;
  }
}

function privateExchangeQaEvidenceFromTrade(trade: StoredTrade): {
  directiveId: string;
  scenario: PrivateExchangeQaScenario;
  targetSha256: string;
} | null {
  try {
    return parsePrivateExchangeQaAuditEvidence({
      detailJson: trade.internalQaDetailJson,
      markerCount: trade.internalQaMarkerCount,
      validMarkerCount: trade.internalQaValidMarkerCount,
    });
  } catch (error) {
    if (error instanceof PrivateExchangeQaAuditEvidenceError) {
      throw new ReviewHttpError(
        503,
        "PRIVATE_MATCH_RETRY_REQUIRED",
        "The private transaction could not be resumed safely; custody remains held.",
      );
    }
    throw error;
  }
}

async function privateExchangeQaTargetSha256(
  configuration: PrivateExchangeQaConfiguration,
): Promise<string> {
  return await sha256Hex(JSON.stringify({
    buyerMemberId: configuration.target.buyerMemberId,
    listingId: configuration.target.listingId,
    quantity: configuration.target.quantity,
    tradeRequestId: configuration.target.tradeRequestId,
  }));
}

async function applyPrivateVerificationOrQaScenario(input: {
  buyer: ActiveMember;
  clientRequestId: string;
  db: D1Database;
  requestId: string;
  trade: StoredTrade;
}) {
  const evidence = privateExchangeQaEvidenceFromTrade(input.trade);
  if (!evidence) {
    await runAutomaticPrivateVerification({
      buyer: input.buyer,
      clientRequestId: input.clientRequestId,
      db: input.db,
      requestId: input.requestId,
      tradeId: input.trade.id,
    });
    return;
  }
  const expectedTargetSha256 = await sha256Hex(JSON.stringify({
    buyerMemberId: input.buyer.id,
    listingId: input.trade.listingId,
    quantity: Number(input.trade.quantity),
    tradeRequestId: input.trade.clientRequestId,
  }));
  if (evidence.targetSha256 !== expectedTargetSha256) {
    throw new ReviewHttpError(
      503,
      "PRIVATE_MATCH_RETRY_REQUIRED",
      "The private transaction could not be resumed safely; custody remains held.",
    );
  }
  if (evidence.scenario === "PAUSE_BEFORE_AUTOMATED_VERIFICATION") return;
  await recordPrivateExchangeSandboxException({
    db: input.db,
    failureCode: "QA_CONTROLLED_AUTOMATED_EXCEPTION",
    requestId: input.requestId,
    tradeId: input.trade.id,
  });
  if (evidence.scenario === "FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE") {
    await quarantinePrivateExchangeQaEscrow({
      db: input.db,
      directiveId: evidence.directiveId,
      requestId: input.requestId,
      tradeId: input.trade.id,
    });
  }
}

async function findTrade(db: D1Database, buyerMemberId: string, clientRequestId: string) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, listing_id AS listingId,
      product_id AS productId, state_code AS stateCode, quantity,
      unit_price_cents AS unitPriceCents,
      merchandise_subtotal_cents AS merchandiseSubtotalCents,
      commission_cents AS commissionCents, payment_cost_cents AS paymentCostCents,
      tax_cents AS taxCents, handling_cents AS handlingCents,
      seller_proceeds_cents AS sellerProceedsCents, total_cents AS totalCents,
      payment_provider AS paymentProvider, payment_reference AS paymentReference,
      runtime_mode AS runtimeMode,
      (SELECT command.sensitive_input_ref FROM workflow_commands command
        WHERE command.workflow_type = 'EXCHANGE_TRADE'
          AND command.aggregate_id = exchange_trades.id
          AND command.command_type = 'PAYMENT_AUTHORIZE'
        ORDER BY command.created_at LIMIT 1) AS paymentInputRef,
      (SELECT sandbox.state FROM exchange_trade_sandbox_states sandbox
        WHERE sandbox.trade_id = exchange_trades.id) AS sandboxState,
      CASE WHEN EXISTS (
        SELECT 1 FROM exchange_trade_sandbox_exceptions exception
        WHERE exception.trade_id = exchange_trades.id AND exception.status = 'OPEN'
      ) THEN 1 ELSE 0 END AS sandboxExceptionOpen,
      (SELECT audit.detail_json
        FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
          AND audit.actor_type = 'SYSTEM' AND audit.actor_member_id IS NULL
          AND audit.outcome = 'SUCCEEDED'
        ORDER BY audit.created_at, audit.id LIMIT 1) AS internalQaDetailJson,
      (SELECT COUNT(*) FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
      ) AS internalQaMarkerCount,
      (SELECT COUNT(*) FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
          AND audit.actor_type = 'SYSTEM' AND audit.actor_member_id IS NULL
          AND audit.outcome = 'SUCCEEDED'
      ) AS internalQaValidMarkerCount,
      status, created_at AS createdAt
    FROM exchange_trades WHERE buyer_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(buyerMemberId, clientRequestId).first<StoredTrade>();
}

async function findTradeById(db: D1Database, tradeId: string, buyerMemberId: string) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, listing_id AS listingId,
      product_id AS productId, state_code AS stateCode, quantity,
      unit_price_cents AS unitPriceCents,
      merchandise_subtotal_cents AS merchandiseSubtotalCents,
      commission_cents AS commissionCents, payment_cost_cents AS paymentCostCents,
      tax_cents AS taxCents, handling_cents AS handlingCents,
      seller_proceeds_cents AS sellerProceedsCents, total_cents AS totalCents,
      payment_provider AS paymentProvider, payment_reference AS paymentReference,
      runtime_mode AS runtimeMode,
      (SELECT command.sensitive_input_ref FROM workflow_commands command
        WHERE command.workflow_type = 'EXCHANGE_TRADE'
          AND command.aggregate_id = exchange_trades.id
          AND command.command_type = 'PAYMENT_AUTHORIZE'
        ORDER BY command.created_at LIMIT 1) AS paymentInputRef,
      (SELECT sandbox.state FROM exchange_trade_sandbox_states sandbox
        WHERE sandbox.trade_id = exchange_trades.id) AS sandboxState,
      CASE WHEN EXISTS (
        SELECT 1 FROM exchange_trade_sandbox_exceptions exception
        WHERE exception.trade_id = exchange_trades.id AND exception.status = 'OPEN'
      ) THEN 1 ELSE 0 END AS sandboxExceptionOpen,
      (SELECT audit.detail_json
        FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
          AND audit.actor_type = 'SYSTEM' AND audit.actor_member_id IS NULL
          AND audit.outcome = 'SUCCEEDED'
        ORDER BY audit.created_at, audit.id LIMIT 1) AS internalQaDetailJson,
      (SELECT COUNT(*) FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
      ) AS internalQaMarkerCount,
      (SELECT COUNT(*) FROM audit_events audit
        WHERE audit.entity_type = 'exchange_trade'
          AND audit.entity_id = exchange_trades.id
          AND audit.action = 'PRIVATE_EXCHANGE_QA_SCENARIO_ARMED'
          AND audit.actor_type = 'SYSTEM' AND audit.actor_member_id IS NULL
          AND audit.outcome = 'SUCCEEDED'
      ) AS internalQaValidMarkerCount,
      status, created_at AS createdAt
    FROM exchange_trades WHERE id = ? AND buyer_member_id = ? LIMIT 1
  `).bind(tradeId, buyerMemberId).first<StoredTrade>();
}

async function loadExchangePaymentFacts(db: D1Database, tradeId: string): Promise<ExchangePaymentFacts> {
  return await db.prepare(`
    SELECT
      COALESCE(MAX(CASE WHEN event_type = 'AUTHORIZED' THEN 1 ELSE 0 END), 0) AS authorizationConfirmed,
      COALESCE(MAX(CASE WHEN event_type = 'CAPTURED' THEN 1 ELSE 0 END), 0) AS captureConfirmed,
      COALESCE(MAX(CASE WHEN event_type = 'VOIDED' THEN 1 ELSE 0 END), 0) AS voidConfirmed,
      (SELECT latest.provider FROM exchange_payment_events latest
        WHERE latest.trade_id = ?
        ORDER BY CASE latest.event_type
          WHEN 'REFUNDED' THEN 4 WHEN 'VOIDED' THEN 3
          WHEN 'CAPTURED' THEN 2 WHEN 'AUTHORIZED' THEN 1 ELSE 0 END DESC,
          latest.occurred_at DESC
        LIMIT 1) AS provider
    FROM exchange_payment_events
    WHERE trade_id = ?
  `).bind(tradeId, tradeId).first<ExchangePaymentFacts>() ?? {
    authorizationConfirmed: 0,
    captureConfirmed: 0,
    voidConfirmed: 0,
    provider: null,
  };
}

async function replayOrConflict(
  db: D1Database,
  existing: StoredTrade,
  payload: Record<string, unknown>,
  requestId: string,
  runtimeMode: "DEMO" | "PILOT" | "PRODUCTION",
  paymentInputRef: string,
  buyer: ActiveMember,
  qaConfiguration: PrivateExchangeQaConfiguration | null = null,
  replayed = true,
) {
  const requestedSandbox = isPrivateExchangeSandboxMode(payload.sandboxMode);
  const storedQaEvidence = privateExchangeQaEvidenceFromTrade(existing);
  const activeQaTargetSha256 = qaConfiguration
    ? await privateExchangeQaTargetSha256(qaConfiguration)
    : null;
  if (
    existing.listingId !== payload.listingId
    || Number(existing.quantity) !== Number(payload.quantity)
    || existing.stateCode !== payload.stateCode
    || existing.runtimeMode !== runtimeMode
    || (runtimeMode !== "DEMO" && existing.paymentInputRef !== paymentInputRef)
    || (runtimeMode === "DEMO" && Boolean(existing.sandboxState) !== requestedSandbox)
    || (qaConfiguration !== null && (
      storedQaEvidence === null
      || storedQaEvidence.directiveId !== qaConfiguration.directiveId
      || storedQaEvidence.scenario !== qaConfiguration.scenario
      || storedQaEvidence.targetSha256 !== activeQaTargetSha256
    ))
  ) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different Exchange trade.");
  }
  let current = existing;
  if (requestedSandbox && current.sandboxState === "FUNDS_HELD_VERIFICATION_PENDING") {
    await applyPrivateVerificationOrQaScenario({
      buyer,
      clientRequestId: current.clientRequestId,
      db,
      requestId,
      trade: current,
    });
    current = await findTradeById(db, current.id, buyer.id) ?? current;
  }
  const workflow = runtimeMode === "DEMO"
    ? null
    : await getLatestWorkflowStatus({
        db,
        workflowType: "EXCHANGE_TRADE",
        aggregateId: current.id,
        domainStatus: current.status,
        runtimeMode,
      });
  const pending = workflow?.nextAction === "WAIT"
    || current.sandboxState === "FUNDS_HELD_VERIFICATION_PENDING";
  const paymentFacts = runtimeMode === "DEMO"
    ? null
    : await loadExchangePaymentFacts(db, current.id);
  const custodyState = current.status === "ALLOCATED"
    ? "ALLOCATED"
    : current.status === "FAILED_RELEASED" || current.status === "CANCELLED"
      ? "RELEASED"
      : current.status === "MANUAL_REVIEW"
        || Number(current.sandboxExceptionOpen) === 1
        ? "ESCROWED_REVIEW"
        : "ESCROWED";
  return jsonResponse({
    trade: current.sandboxState
      ? {
          ...exchangeTradeForResponse(current),
          participantRole: "BUYER",
          counterpartyLabel: "Verified seller",
        }
      : exchangeTradeForResponse(current),
    feePolicy: { commissionBps: EXCHANGE_COMMISSION_BPS, basis: "MERCHANDISE_SUBTOTAL_ONLY", otherCostsSeparate: true },
    workflow,
    payment: {
      provider: paymentFacts?.provider ?? current.paymentProvider,
      authorizationConfirmed: runtimeMode === "DEMO"
        ? Boolean(current.sandboxState) || current.status === "ALLOCATED"
        : Number(paymentFacts?.authorizationConfirmed ?? 0) === 1,
      captureConfirmed: current.sandboxState === "SETTLED"
        || Number(paymentFacts?.captureConfirmed ?? 0) === 1,
      voidConfirmed: Number(paymentFacts?.voidConfirmed ?? 0) === 1,
      realFundsMoved: runtimeMode !== "DEMO"
        && Number(paymentFacts?.captureConfirmed ?? 0) === 1,
    },
    custody: { state: custodyState, directHandoff: false },
    sandbox: current.sandboxState ? {
      mode: PRIVATE_EXCHANGE_SANDBOX_MODE,
      state: current.sandboxState,
      stageLabel: sandboxStageLabel(current.sandboxState, Number(current.sandboxExceptionOpen) === 1),
      exceptionOpen: Number(current.sandboxExceptionOpen) === 1,
      realFundsMoved: false,
      directCounterpartyContact: false,
    } : null,
  }, {
    status: pending ? 202 : 200,
    headers: {
      ...(replayed ? { "idempotent-replayed": "true" } : {}),
      ...(pending ? {
        location: `/api/exchange/trades/${current.id}?accountId=${encodeURIComponent(String(payload.accountId))}`,
        "retry-after": "2",
      } : {}),
      "cache-control": "private, no-store",
      "x-request-id": requestId,
    },
  });
}
