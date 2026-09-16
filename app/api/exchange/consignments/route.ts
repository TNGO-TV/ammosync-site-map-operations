import { getD1 } from "@/db";
import {
  EXCHANGE_PILOT_STATE_CODE,
  isExchangeStateEnabled,
  isProductId,
  isUuid,
  WAREHOUSE_CODE,
} from "@/lib/commerce";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { dealerConsignmentForParticipant } from "@/lib/exchange-trade-response";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { insertDeskConsignment } from "@/lib/demo-dealer-writes";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

type StoredConsignment = {
  id: string;
  clientRequestId: string;
  dealerDisplayName: string;
  productId: string;
  quantity: number;
  askUnitPriceCents: number;
  status: string;
  createdAt: string;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "productId", "quantity", "askUnitPriceCents", "stateCode"]);
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (purchasingAccount.accountType !== "DEALER") {
      throw new ReviewHttpError(404, "DEALER_ACCOUNT_REQUIRED", "Dealer consignment is not available to this account.");
    }
    const dealerDisplayName = purchasingAccount.accountDisplayName;
    if (!isProductId(payload.productId)) throw new ReviewHttpError(400, "INVALID_PRODUCT", "Select a valid exact SKU.");
    if (!Number.isInteger(payload.quantity) || Number(payload.quantity) < 1 || Number(payload.quantity) > 100_000) {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "Submit between 1 and 100,000 whole sealed boxes.");
    }
    if (!Number.isInteger(payload.askUnitPriceCents) || Number(payload.askUnitPriceCents) < 100 || Number(payload.askUnitPriceCents) > 1_000_000) {
      throw new ReviewHttpError(400, "INVALID_PRICE", "Enter a valid whole-cent asking price per sealed box.");
    }
    if (!isExchangeStateEnabled(payload.stateCode)) {
      throw new ReviewHttpError(403, "STATE_NOT_ENABLED", `Dealer intake is limited to the ${EXCHANGE_PILOT_STATE_CODE} working-model pilot.`);
    }

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const created = await insertDeskConsignment({
        memberId: member.id,
        dealerDisplayName,
        productId: String(payload.productId),
        quantity: Number(payload.quantity),
        askUnitPriceCents: Number(payload.askUnitPriceCents),
        clientRequestId: String(payload.clientRequestId),
      });
      return jsonResponse({
        consignment: created,
        nextStep: "Four Peaks must receive and inspect the sealed inventory before a Vault Verified listing is created.",
        simulation: true,
      }, { status: 201, headers: { "x-request-id": requestId } });
    }

    const db = getD1();
    const existing = await findConsignment(db, member.id, payload.clientRequestId);
    if (existing) return replayOrConflict(existing, payload, dealerDisplayName, requestId);

    const id = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: ["DEALER_CONSIGNMENT"],
      productId: String(payload.productId),
      entityType: "dealer_consignment",
      entityId: id,
      requestId,
      actionKeyPrefix: `dealer-consignment:${id}:create`,
    });
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO dealer_consignments (
            id, submitted_by_member_id, client_request_id, dealer_display_name,
            product_id, warehouse_code, state_code, quantity, ask_unit_price_cents, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')
        `).bind(
          id,
          member.id,
          payload.clientRequestId,
          dealerDisplayName,
          payload.productId,
          WAREHOUSE_CODE,
          EXCHANGE_PILOT_STATE_CODE,
          Number(payload.quantity),
          Number(payload.askUnitPriceCents),
        ),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, c.submitted_by_member_id, ?, 'CUSTODY',
            c.quantity || ' sealed boxes · dealer intake · ' || p.manufacturer || ' ' || p.mpn,
            'Consignment submitted · inspection required', 'dealer_consignment', c.id
          FROM dealer_consignments c JOIN products p ON p.id = c.product_id WHERE c.id = ?
        `).bind(crypto.randomUUID(), `dealer-consignment:${id}`, id),
      ]);
    } catch (error) {
      const raced = await findConsignment(db, member.id, payload.clientRequestId);
      if (raced) return replayOrConflict(raced, payload, dealerDisplayName, requestId);
      throw error;
    }
    const consignment = await findConsignmentById(db, id, member.id);
    if (!consignment) throw new ReviewHttpError(409, "CONSIGNMENT_NOT_CREATED", "The dealer intake request could not be persisted.");
    return jsonResponse({
      consignment: dealerConsignmentForParticipant(consignment),
      nextStep: "Four Peaks must receive and inspect the sealed inventory before a Vault Verified listing is created.",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findConsignment(db: D1Database, memberId: string, clientRequestId: string) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, dealer_display_name AS dealerDisplayName,
      product_id AS productId, quantity, ask_unit_price_cents AS askUnitPriceCents,
      status, created_at AS createdAt
    FROM dealer_consignments WHERE submitted_by_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(memberId, clientRequestId).first<StoredConsignment>();
}

async function findConsignmentById(db: D1Database, id: string, memberId: string) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, dealer_display_name AS dealerDisplayName,
      product_id AS productId, quantity, ask_unit_price_cents AS askUnitPriceCents,
      status, created_at AS createdAt
    FROM dealer_consignments WHERE id = ? AND submitted_by_member_id = ? LIMIT 1
  `).bind(id, memberId).first<StoredConsignment>();
}

function replayOrConflict(existing: StoredConsignment, payload: Record<string, unknown>, dealerDisplayName: string, requestId: string) {
  if (existing.dealerDisplayName !== dealerDisplayName
    || existing.productId !== payload.productId
    || Number(existing.quantity) !== Number(payload.quantity)
    || Number(existing.askUnitPriceCents) !== Number(payload.askUnitPriceCents)) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different consignment request.");
  }
  return jsonResponse({
    consignment: dealerConsignmentForParticipant(existing),
    nextStep: "Four Peaks must receive and inspect the sealed inventory before a Vault Verified listing is created.",
  }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
