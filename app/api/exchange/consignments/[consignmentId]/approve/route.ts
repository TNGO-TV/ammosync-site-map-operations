import { getD1 } from "@/db";
import { EXCHANGE_COMMISSION_BPS, isUuid } from "@/lib/commerce";
import {
  custodyAccountId,
  ensureDemoDealerConsignmentLot,
  requireLotCoverage,
} from "@/lib/custody-ledger";
import { requireAuthorizedEntityOperation } from "@/lib/eligibility";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import { approveDeskConsignment } from "@/lib/demo-dealer-writes";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ consignmentId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const { consignmentId } = await context.params;
    if (!isUuid(consignmentId)) throw new ReviewHttpError(400, "INVALID_CONSIGNMENT", "Select a valid dealer consignment.");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "inspectionConfirmed", "note"]);
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (payload.inspectionConfirmed !== true) {
      throw new ReviewHttpError(400, "INSPECTION_REQUIRED", "Confirm that Four Peaks received and inspected the factory-sealed inventory.");
    }
    const note = typeof payload.note === "string" ? payload.note.trim().slice(0, 500) : "Factory-sealed inventory received and inspected in the Four Peaks demo workflow.";
    if (note.length < 3) throw new ReviewHttpError(400, "INVALID_NOTE", "Record a short inspection note.");

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const member = await requireActiveMember();
      await requireAudienceAccount(member, payload.accountId, "DEALER");
      const approved = await approveDeskConsignment({
        memberId: member.id,
        consignmentId,
        clientRequestId: String(payload.clientRequestId),
      });
      return jsonResponse({
        listing: approved.listing,
        consignmentStatus: approved.consignmentStatus,
        simulation: true,
        nextAction: "Vault Verified listing is live for Trade.",
      }, {
        status: approved.replayed ? 200 : 201,
        headers: {
          ...(approved.replayed ? { "idempotent-replayed": "true" } : {}),
          "x-request-id": requestId,
        },
      });
    }

    const operator = await requireOperationsMember();
    await requireAudienceAccount(operator, payload.accountId, "DEALER");

    const db = getD1();
    const existingListing = await db.prepare(`
      SELECT id, source_consignment_id AS sourceConsignmentId, status
      FROM exchange_listings WHERE source_consignment_id = ? LIMIT 1
    `).bind(consignmentId).first();
    if (existingListing) {
      if (runtimeMode === "DEMO") await ensureDemoDealerConsignmentLot(consignmentId);
      return jsonResponse({ listing: existingListing }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
    }

    const consignment = await db.prepare(`
      SELECT id, product_id AS productId, warehouse_code AS warehouseCode,
        quantity, status
      FROM dealer_consignments WHERE id = ? LIMIT 1
    `).bind(consignmentId).first<{
      id: string;
      productId: string;
      warehouseCode: string;
      quantity: number;
      status: string;
    }>();
    if (!consignment) throw new ReviewHttpError(404, "CONSIGNMENT_NOT_FOUND", "The dealer consignment was not found.");
    if (consignment.status !== "SUBMITTED") throw new ReviewHttpError(409, "CONSIGNMENT_NOT_REVIEWABLE", "Only a submitted consignment can be approved.");
    await requireAuthorizedEntityOperation({
      entityType: "dealer_consignment",
      entityId: consignmentId,
      capability: "DEALER_CONSIGNMENT",
    });
    if (runtimeMode === "DEMO") await ensureDemoDealerConsignmentLot(consignmentId);
    const consignmentAccountId = custodyAccountId.dealerConsignment(consignmentId, consignment.warehouseCode);
    await requireLotCoverage({
      db,
      accountId: consignmentAccountId,
      productId: consignment.productId,
      quantity: Number(consignment.quantity),
    });

    const listingId = crypto.randomUUID();
    const eligibleLotStatus = runtimeMode === "DEMO"
      ? "IN ('VERIFIED', 'LEGACY_UNVERIFIED')"
      : "= 'VERIFIED'";
    try {
      await db.batch([
        db.prepare(`
          INSERT INTO exchange_listings (
            id, seller_member_id, client_request_id, source_consignment_id,
            seller_kind, seller_label, product_id, warehouse_code, state_code,
            quantity_listed, quantity_available, ask_unit_price_cents,
            commission_bps, verification_status, status
          )
          SELECT ?, NULL, ?, c.id, 'DEALER', c.dealer_display_name, c.product_id,
            c.warehouse_code, c.state_code, c.quantity, c.quantity,
            c.ask_unit_price_cents, ?, 'VAULT_VERIFIED', 'ACTIVE'
          FROM dealer_consignments c
          WHERE c.id = ? AND c.status = 'SUBMITTED'
            AND c.quantity <= COALESCE((
              SELECT SUM(balance.sealed_boxes)
              FROM custody_lot_balances balance
              JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
              WHERE balance.account_id = ? AND lot.product_id = c.product_id
                AND balance.sealed_boxes > 0
                AND COALESCE((
                  SELECT event.verification_status
                  FROM sealed_inventory_lot_events event
                  WHERE event.lot_id = lot.id
                  ORDER BY event.sequence DESC LIMIT 1
                ), lot.verification_status) ${eligibleLotStatus}
            ), 0)
        `).bind(
          listingId,
          payload.clientRequestId,
          EXCHANGE_COMMISSION_BPS,
          consignmentId,
          consignmentAccountId,
        ),
        db.prepare(`
          UPDATE dealer_consignments
          SET status = 'LISTED', reviewed_by_member_id = ?, operations_note = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'SUBMITTED'
            AND EXISTS (SELECT 1 FROM exchange_listings WHERE id = ?)
        `).bind(operator.id, note, consignmentId, listingId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, c.submitted_by_member_id, ?, 'CUSTODY',
            c.quantity || ' sealed boxes · ' || p.manufacturer || ' ' || p.mpn,
            'Vault Verified · dealer listing active', 'dealer_consignment', c.id
          FROM dealer_consignments c JOIN products p ON p.id = c.product_id
          WHERE c.id = ? AND c.status = 'LISTED'
        `).bind(crypto.randomUUID(), `dealer-consignment-listed:${consignmentId}`, consignmentId),
      ]);
    } catch (error) {
      const raced = await db.prepare(`
        SELECT id, source_consignment_id AS sourceConsignmentId, status
        FROM exchange_listings WHERE source_consignment_id = ? LIMIT 1
      `).bind(consignmentId).first();
      if (raced) return jsonResponse({ listing: raced }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
      throw error;
    }
    const listing = await db.prepare(`
      SELECT id, source_consignment_id AS sourceConsignmentId, seller_label AS sellerLabel,
        product_id AS productId, quantity_available AS quantityAvailable,
        ask_unit_price_cents AS askUnitPriceCents, verification_status AS verificationStatus,
        status, created_at AS createdAt
      FROM exchange_listings WHERE id = ? LIMIT 1
    `).bind(listingId).first();
    if (!listing) throw new ReviewHttpError(409, "CONSIGNMENT_ALREADY_REVIEWED", "The consignment state changed before the listing was created.");
    return jsonResponse({ listing, inspectionConfirmed: true }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
