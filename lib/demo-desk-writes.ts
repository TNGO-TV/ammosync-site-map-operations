import { getD1 } from "@/db";
import { WAREHOUSE_CODE } from "@/lib/commerce";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { ReviewHttpError } from "@/lib/review";

async function ensureDeskWriteSchema() {
  const db = getD1();
  for (const sql of [
    "ALTER TABLE buyback_requests ADD COLUMN settlement_method TEXT",
    "ALTER TABLE buyback_requests ADD COLUMN accepted_at TEXT",
    "ALTER TABLE exchange_trades ADD COLUMN seller_member_id TEXT",
    `CREATE TABLE IF NOT EXISTS exchange_trades (
      id TEXT PRIMARY KEY NOT NULL,
      listing_id TEXT NOT NULL,
      buyer_member_id TEXT NOT NULL,
      seller_member_id TEXT,
      client_request_id TEXT NOT NULL DEFAULT '',
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL DEFAULT 'FP-AZ-01',
      state_code TEXT NOT NULL DEFAULT 'AZ',
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL DEFAULT 0,
      merchandise_subtotal_cents INTEGER NOT NULL DEFAULT 0,
      commission_bps INTEGER NOT NULL DEFAULT 300,
      commission_cents INTEGER NOT NULL DEFAULT 0,
      payment_cost_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      handling_cents INTEGER NOT NULL DEFAULT 0,
      seller_proceeds_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL DEFAULT 0,
      runtime_mode TEXT NOT NULL DEFAULT 'DEMO',
      business_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'ALLOCATED',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS member_balances (
      member_id TEXT PRIMARY KEY NOT NULL,
      store_credit_available_cents INTEGER NOT NULL DEFAULT 0,
      cash_pending_cents INTEGER NOT NULL DEFAULT 0,
      cash_available_cents INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
  ]) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Column already exists on this locker.
    }
  }
}

async function purchasedBoxes(db: D1Database, memberId: string, productId: string) {
  const row = await db.prepare(`
    SELECT
      MAX(0,
        COALESCE(cp.sealed_boxes, 0) - COALESCE((
          SELECT SUM(movement.quantity_delta)
          FROM custody_movements movement
          WHERE movement.member_id = cp.member_id
            AND movement.product_id = cp.product_id
            AND movement.movement_type = 'OPENING_BALANCE'
        ), 0)
      ) AS purchasedBoxes,
      COALESCE((
        SELECT SUM(active.quantity) FROM buyback_requests active
        WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
          AND active.status IN ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING')
      ), 0) AS buybackReserved,
      COALESCE((
        SELECT SUM(listing.quantity_available) FROM exchange_listings listing
        WHERE listing.seller_member_id = cp.member_id AND listing.product_id = cp.product_id
          AND listing.status = 'ACTIVE'
      ), 0) AS exchangeReserved
    FROM custody_positions cp
    WHERE cp.member_id = ? AND cp.product_id = ? AND cp.status = 'AVAILABLE'
    LIMIT 1
  `).bind(memberId, productId).first<{
    purchasedBoxes: number;
    buybackReserved: number;
    exchangeReserved: number;
  }>();
  if (!row) throw new ReviewHttpError(404, "POSITION_NOT_FOUND", "The stored position was not found.");
  return {
    purchasedBoxes: Number(row.purchasedBoxes),
    freeBoxes: Number(row.purchasedBoxes) - Number(row.buybackReserved) - Number(row.exchangeReserved),
  };
}

async function getDeskBuyback(db: D1Database, buybackId: string, memberId: string) {
  return await db.prepare(`
    SELECT id, member_id AS memberId, product_id AS productId, quantity, status,
      indicative_unit_price_cents AS indicativeUnitPriceCents,
      indicative_total_cents AS indicativeTotalCents,
      offer_expires_at AS offerExpiresAt,
      client_request_id AS clientRequestId,
      created_at AS createdAt
    FROM buyback_requests
    WHERE id = ? AND member_id = ?
    LIMIT 1
  `).bind(buybackId, memberId).first<{
    id: string;
    memberId: string;
    productId: string;
    quantity: number;
    status: string;
    indicativeUnitPriceCents: number;
    indicativeTotalCents: number;
    offerExpiresAt: number | null;
    clientRequestId: string;
    createdAt: string;
  }>();
}

type DeskOrder = {
  id: string;
  memberId: string;
  productId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  amountCents: number;
  status: string;
  warehouseHoldRef: string | null;
  clientRequestId: string;
};

async function getDeskOrder(db: D1Database, orderId: string, memberId: string) {
  return await db.prepare(`
    SELECT id, member_id AS memberId, product_id AS productId, quantity,
      fulfillment, amount_cents AS amountCents, status,
      warehouse_hold_ref AS warehouseHoldRef,
      client_request_id AS clientRequestId
    FROM commerce_orders
    WHERE id = ? AND member_id = ?
    LIMIT 1
  `).bind(orderId, memberId).first<DeskOrder>();
}

export async function insertDeskBuyback(input: {
  memberId: string;
  productId: string;
  quantity: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, product_id AS productId, quantity, status,
      indicative_unit_price_cents AS indicativeUnitPriceCents,
      indicative_total_cents AS indicativeTotalCents,
      client_request_id AS clientRequestId, created_at AS createdAt
    FROM buyback_requests
    WHERE member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{
    id: string;
    productId: string;
    quantity: number;
    status: string;
    indicativeUnitPriceCents: number;
    indicativeTotalCents: number;
    clientRequestId: string;
    createdAt: string;
  }>();
  if (existing) {
    if (existing.productId !== input.productId || Number(existing.quantity) !== input.quantity) {
      throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different buyback request.");
    }
    return existing;
  }

  const position = await purchasedBoxes(db, input.memberId, input.productId);
  if (position.freeBoxes < input.quantity) {
    throw new ReviewHttpError(
      409,
      "INSUFFICIENT_UNRESERVED_POSITION",
      "The request exceeds the sealed quantity that is not already reserved.",
    );
  }

  const id = crypto.randomUUID();
  const indicativeUnitPriceCents = 1200;
  const indicativeTotalCents = indicativeUnitPriceCents * input.quantity;
  const offerExpiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  await db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents, offer_expires_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OFFERED')
  `).bind(
    id,
    input.memberId,
    input.productId,
    input.clientRequestId,
    input.quantity,
    indicativeUnitPriceCents,
    indicativeTotalCents,
    indicativeUnitPriceCents,
    indicativeTotalCents,
    offerExpiresAt,
  ).run();

  return {
    id,
    productId: input.productId,
    quantity: input.quantity,
    status: "OFFERED",
    indicativeUnitPriceCents,
    indicativeTotalCents,
    clientRequestId: input.clientRequestId,
    createdAt: new Date().toISOString(),
  };
}

export async function acceptDeskBuyback(input: {
  memberId: string;
  buybackId: string;
  settlementMethod?: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "INSPECTION_PENDING") return existing;
  if (existing.status !== "OFFERED") {
    throw new ReviewHttpError(409, "BUYBACK_NOT_ACCEPTABLE", "This buyback does not have an active firm offer.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (existing.offerExpiresAt != null && Number(existing.offerExpiresAt) <= now) {
    throw new ReviewHttpError(410, "BUYBACK_OFFER_EXPIRED", "This firm test offer has expired. Create a new buyback request for a fresh review.");
  }
  try {
    await db.prepare(`
      UPDATE buyback_requests
      SET status = 'INSPECTION_PENDING',
        settlement_method = COALESCE(?, settlement_method),
        accepted_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'OFFERED'
    `).bind(input.settlementMethod ?? null, input.buybackId, input.memberId).run();
  } catch {
    await db.prepare(`
      UPDATE buyback_requests
      SET status = 'INSPECTION_PENDING', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'OFFERED'
    `).bind(input.buybackId, input.memberId).run();
  }
  const accepted = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!accepted || accepted.status !== "INSPECTION_PENDING") {
    throw new ReviewHttpError(409, "BUYBACK_OFFER_CHANGED", "The firm offer changed before it could be accepted.");
  }
  return accepted;
}

export async function cancelDeskBuyback(input: {
  memberId: string;
  buybackId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "CANCELLED") return existing;
  if (!["REVIEW_PENDING", "OFFERED"].includes(existing.status)) {
    throw new ReviewHttpError(409, "BUYBACK_NOT_CANCELLABLE", "Only a pending review or unaccepted firm offer can be cancelled.");
  }
  await db.prepare(`
    UPDATE buyback_requests
    SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND member_id = ? AND status IN ('REVIEW_PENDING', 'OFFERED')
  `).bind(input.buybackId, input.memberId).run();
  const cancelled = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!cancelled || cancelled.status !== "CANCELLED") {
    throw new ReviewHttpError(409, "BUYBACK_CANCEL_CHANGED", "The buyback state changed before cancellation was saved.");
  }
  return cancelled;
}

export async function insertDeskListing(input: {
  memberId: string;
  productId: string;
  quantity: number;
  askUnitPriceCents: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, product_id AS productId, quantity_listed AS quantityListed,
      quantity_available AS quantityAvailable, ask_unit_price_cents AS askUnitPriceCents,
      status, client_request_id AS clientRequestId, created_at AS createdAt
    FROM exchange_listings
    WHERE seller_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first();
  if (existing) return existing;

  const position = await purchasedBoxes(db, input.memberId, input.productId);
  if (position.freeBoxes < input.quantity) {
    throw new ReviewHttpError(409, "INSUFFICIENT_UNRESERVED_POSITION", "Those boxes are not free to list.");
  }
  const id = crypto.randomUUID();
  await db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_label, product_id,
      quantity_listed, quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, 'Member vault', ?, ?, ?, ?, 'ACTIVE')
  `).bind(
    id,
    input.memberId,
    input.clientRequestId,
    input.productId,
    input.quantity,
    input.quantity,
    input.askUnitPriceCents,
  ).run();
  return {
    id,
    sellerMemberId: input.memberId,
    sellerLabel: "Member vault",
    productId: input.productId,
    quantityListed: input.quantity,
    quantityAvailable: input.quantity,
    askUnitPriceCents: input.askUnitPriceCents,
    status: "ACTIVE",
    clientRequestId: input.clientRequestId,
  };
}

export async function handoffDeskOrder(input: {
  memberId: string;
  orderId: string;
  action: "RESERVE" | "CONFIRM";
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await getDeskOrder(db, input.orderId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "ORDER_NOT_FOUND", "The order was not found.");

  if (input.action === "RESERVE") {
    if (existing.status === "PICKUP_RESERVED" || existing.status === "READY_FOR_HANDOFF") return existing;
    if (existing.status !== "ALLOCATED" || existing.fulfillment !== "STORAGE") {
      throw new ReviewHttpError(
        409,
        "HANDOFF_NOT_AVAILABLE",
        "Only a vault-held order can request warehouse pickup.",
      );
    }
    const position = await purchasedBoxes(db, input.memberId, existing.productId);
    if (position.freeBoxes < Number(existing.quantity)) {
      throw new ReviewHttpError(
        409,
        "INSUFFICIENT_UNRESERVED_POSITION",
        "Those boxes are reserved on buyback or trade. Free them first, then request pickup.",
      );
    }
    const holdRef = existing.warehouseHoldRef || `hold:${existing.id}`;
    await db.batch([
      db.prepare(`
        UPDATE commerce_orders
        SET fulfillment = 'PICKUP',
          status = 'PICKUP_RESERVED',
          warehouse_hold_ref = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND member_id = ? AND status = 'ALLOCATED' AND fulfillment = 'STORAGE'
      `).bind(holdRef, existing.id, input.memberId),
      db.prepare(`
        INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
        VALUES (?, ?, ?, ?, 'PICKUP_RESERVE', ?, ?)
      `).bind(
        crypto.randomUUID(),
        input.memberId,
        existing.productId,
        existing.id,
        Number(existing.quantity),
        WAREHOUSE_CODE,
      ),
      db.prepare(`
        INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
        VALUES (?, ?, ?, 'ORDER', ?, 'PICKUP_RESERVED', 'order', ?)
      `).bind(
        crypto.randomUUID(),
        input.memberId,
        `handoff:${existing.id}:PICKUP_RESERVED`,
        `${existing.quantity} boxes reserved for warehouse pickup`,
        existing.id,
      ),
    ]);
    const reserved = await getDeskOrder(db, existing.id, input.memberId);
    if (!reserved || reserved.status !== "PICKUP_RESERVED") {
      throw new ReviewHttpError(409, "HANDOFF_CHANGED", "The order changed before pickup could be reserved.");
    }
    return reserved;
  }

  if (existing.status === "READY_FOR_HANDOFF") return existing;
  if (existing.status !== "PICKUP_RESERVED") {
    throw new ReviewHttpError(
      409,
      "HANDOFF_NOT_AVAILABLE",
      "Confirm handoff after the order is reserved for warehouse pickup.",
    );
  }
  const position = await db.prepare(`
    SELECT sealed_boxes AS sealedBoxes
    FROM custody_positions
    WHERE member_id = ? AND product_id = ? AND status = 'AVAILABLE'
    LIMIT 1
  `).bind(input.memberId, existing.productId).first<{ sealedBoxes: number }>();
  if (!position || Number(position.sealedBoxes) < Number(existing.quantity)) {
    throw new ReviewHttpError(409, "INSUFFICIENT_POSITION", "The vault no longer holds enough sealed boxes for this handoff.");
  }
  const holdRef = existing.warehouseHoldRef || `hold:${existing.id}`;
  await db.batch([
    db.prepare(`
      UPDATE commerce_orders
      SET status = 'READY_FOR_HANDOFF',
        warehouse_hold_ref = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'PICKUP_RESERVED'
    `).bind(holdRef, existing.id, input.memberId),
    db.prepare(`
      UPDATE custody_positions
      SET sealed_boxes = sealed_boxes - ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ? AND product_id = ? AND status = 'AVAILABLE' AND sealed_boxes >= ?
    `).bind(Number(existing.quantity), input.memberId, existing.productId, Number(existing.quantity)),
    db.prepare(`
      INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
      VALUES (?, ?, ?, ?, 'PICKUP_OUT', ?, ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      existing.productId,
      existing.id,
      Number(existing.quantity),
      WAREHOUSE_CODE,
    ),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'ORDER', ?, 'READY_FOR_HANDOFF', 'order', ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      `handoff:${existing.id}:READY_FOR_HANDOFF`,
      `${existing.quantity} boxes ready at warehouse for FFL pickup`,
      existing.id,
    ),
  ]);
  const ready = await getDeskOrder(db, existing.id, input.memberId);
  if (!ready || ready.status !== "READY_FOR_HANDOFF") {
    throw new ReviewHttpError(409, "HANDOFF_CHANGED", "The order changed before the handoff could be confirmed.");
  }
  return ready;
}

export async function insertDeskTrade(input: {
  buyerMemberId: string;
  listingId: string;
  quantity: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, listing_id AS listingId, product_id AS productId, quantity, status,
      client_request_id AS clientRequestId
    FROM exchange_trades
    WHERE buyer_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.buyerMemberId, input.clientRequestId).first<{
    id: string;
    listingId: string;
    productId: string;
    quantity: number;
    status: string;
    clientRequestId: string;
  }>();
  if (existing) return existing;

  const listing = await db.prepare(`
    SELECT id, seller_member_id AS sellerMemberId, product_id AS productId,
      quantity_available AS quantityAvailable, ask_unit_price_cents AS askUnitPriceCents, status
    FROM exchange_listings
    WHERE id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(input.listingId).first<{
    id: string;
    sellerMemberId: string | null;
    productId: string;
    quantityAvailable: number;
    askUnitPriceCents: number;
    status: string;
  }>();
  if (!listing) throw new ReviewHttpError(404, "LISTING_NOT_FOUND", "That offer is no longer open.");
  if (Number(listing.quantityAvailable) < input.quantity) {
    throw new ReviewHttpError(409, "INSUFFICIENT_LISTING_QUANTITY", "That offer does not have enough boxes left.");
  }

  const unitPriceCents = Number(listing.askUnitPriceCents);
  const merchandiseSubtotalCents = unitPriceCents * input.quantity;
  const commissionCents = Math.floor((merchandiseSubtotalCents * 300 + 5000) / 10000);
  const sellerProceedsCents = merchandiseSubtotalCents - commissionCents;
  const id = crypto.randomUUID();
  const remaining = Number(listing.quantityAvailable) - input.quantity;

  const statements = [
    db.prepare(`
      UPDATE exchange_listings
      SET quantity_available = ?,
        status = CASE WHEN ? = 0 THEN 'SOLD_OUT' ELSE status END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'ACTIVE' AND quantity_available >= ?
    `).bind(remaining, remaining, listing.id, input.quantity),
    db.prepare(`
      INSERT INTO exchange_trades (
        id, listing_id, buyer_member_id, seller_member_id, client_request_id, product_id,
        warehouse_code, state_code, quantity, unit_price_cents, merchandise_subtotal_cents,
        commission_bps, commission_cents, payment_cost_cents, tax_cents, handling_cents,
        seller_proceeds_cents, total_cents, runtime_mode, business_date, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'AZ', ?, ?, ?, 300, ?, 0, 0, 0, ?, ?, 'DEMO', date('now'), 'ALLOCATED')
    `).bind(
      id,
      listing.id,
      input.buyerMemberId,
      listing.sellerMemberId,
      input.clientRequestId,
      listing.productId,
      WAREHOUSE_CODE,
      input.quantity,
      unitPriceCents,
      merchandiseSubtotalCents,
      commissionCents,
      sellerProceedsCents,
      merchandiseSubtotalCents,
    ),
  ];

  if (listing.sellerMemberId && listing.sellerMemberId !== input.buyerMemberId) {
    statements.push(
      db.prepare(`
        UPDATE custody_positions
        SET sealed_boxes = sealed_boxes - ?, updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND product_id = ? AND status = 'AVAILABLE' AND sealed_boxes >= ?
      `).bind(input.quantity, listing.sellerMemberId, listing.productId, input.quantity),
      db.prepare(`
        INSERT OR IGNORE INTO custody_positions (
          member_id, product_id, sealed_boxes, total_cost_cents, status
        ) VALUES (?, ?, 0, 0, 'AVAILABLE')
      `).bind(input.buyerMemberId, listing.productId),
      db.prepare(`
        UPDATE custody_positions
        SET sealed_boxes = sealed_boxes + ?, updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND product_id = ? AND status = 'AVAILABLE'
      `).bind(input.quantity, input.buyerMemberId, listing.productId),
      db.prepare(`
        INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
        VALUES (?, ?, ?, NULL, 'EXCHANGE_IN', ?, ?)
      `).bind(crypto.randomUUID(), input.buyerMemberId, listing.productId, input.quantity, WAREHOUSE_CODE),
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'EXCHANGE', ?, 'ALLOCATED', 'exchange_trade', ?)
    `).bind(
      crypto.randomUUID(),
      input.buyerMemberId,
      `exchange-trade:${id}`,
      `${input.quantity} boxes accepted, paid, and moved in vault`,
      id,
    ),
  );

  try {
    await db.batch(statements);
  } catch {
    await db.batch([
      statements[0],
      db.prepare(`
        INSERT INTO exchange_trades (
          id, listing_id, buyer_member_id, client_request_id, product_id,
          warehouse_code, state_code, quantity, unit_price_cents, merchandise_subtotal_cents,
          commission_bps, commission_cents, payment_cost_cents, tax_cents, handling_cents,
          seller_proceeds_cents, total_cents, runtime_mode, business_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, 'AZ', ?, ?, ?, 300, ?, 0, 0, 0, ?, ?, 'DEMO', date('now'), 'ALLOCATED')
      `).bind(
        id,
        listing.id,
        input.buyerMemberId,
        input.clientRequestId,
        listing.productId,
        WAREHOUSE_CODE,
        input.quantity,
        unitPriceCents,
        merchandiseSubtotalCents,
        commissionCents,
        sellerProceedsCents,
        merchandiseSubtotalCents,
      ),
      statements[statements.length - 1],
    ]);
  }

  return {
    id,
    listingId: listing.id,
    productId: listing.productId,
    quantity: input.quantity,
    status: "ALLOCATED",
    clientRequestId: input.clientRequestId,
  };
}

export async function settleDeskBuyback(input: {
  memberId: string;
  buybackId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "SETTLED" || existing.status === "PAYOUT_SCHEDULED") return existing;
  if (existing.status !== "INSPECTION_PENDING") {
    throw new ReviewHttpError(409, "BUYBACK_NOT_SETTLEABLE", "Accept the firm offer before settlement.");
  }

  let settlementMethod = "AMMOSYNC_CREDIT";
  try {
    const methodRow = await db.prepare(`
      SELECT settlement_method AS settlementMethod FROM buyback_requests WHERE id = ? AND member_id = ? LIMIT 1
    `).bind(input.buybackId, input.memberId).first<{ settlementMethod: string | null }>();
    if (methodRow?.settlementMethod === "CASH_PAYOUT") settlementMethod = "CASH_PAYOUT";
  } catch {
    settlementMethod = "AMMOSYNC_CREDIT";
  }
  const amountCents = Number(existing.indicativeTotalCents);
  const nextStatus = settlementMethod === "AMMOSYNC_CREDIT" ? "SETTLED" : "PAYOUT_SCHEDULED";

  await db.prepare(`
    INSERT OR IGNORE INTO member_balances (
      member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
    ) VALUES (?, 0, 0, 0)
  `).bind(input.memberId).run();

  await db.batch([
    db.prepare(`
      UPDATE buyback_requests
      SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'INSPECTION_PENDING'
    `).bind(nextStatus, input.buybackId, input.memberId),
    db.prepare(`
      UPDATE member_balances
      SET store_credit_available_cents = store_credit_available_cents + ?,
        cash_pending_cents = cash_pending_cents + ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ?
    `).bind(
      settlementMethod === "AMMOSYNC_CREDIT" ? amountCents : 0,
      settlementMethod === "CASH_PAYOUT" ? amountCents : 0,
      input.memberId,
    ),
    db.prepare(`
      UPDATE custody_positions
      SET sealed_boxes = sealed_boxes - ?, updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ? AND product_id = ? AND status = 'AVAILABLE' AND sealed_boxes >= ?
    `).bind(Number(existing.quantity), input.memberId, existing.productId, Number(existing.quantity)),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'BUYBACK', ?, ?, 'buyback', ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      `buyback-settle:${existing.id}`,
      settlementMethod === "AMMOSYNC_CREDIT"
        ? `${existing.quantity} boxes settled as AmmoSync credit`
        : `${existing.quantity} boxes settled as cash on 14-day hold`,
      nextStatus,
      existing.id,
    ),
  ]);

  const settled = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!settled || (settled.status !== "SETTLED" && settled.status !== "PAYOUT_SCHEDULED")) {
    throw new ReviewHttpError(409, "BUYBACK_SETTLE_CHANGED", "The buyback changed before it could settle.");
  }
  return settled;
}

export async function releaseDeskBuybackHold(input: {
  memberId: string;
  buybackId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "SETTLED") return existing;
  if (existing.status !== "PAYOUT_SCHEDULED") {
    throw new ReviewHttpError(409, "PAYOUT_NOT_RELEASABLE", "This buyback does not have cash on the 14-day hold.");
  }
  const amountCents = Number(existing.indicativeTotalCents);
  await db.prepare(`
    INSERT OR IGNORE INTO member_balances (
      member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
    ) VALUES (?, 0, 0, 0)
  `).bind(input.memberId).run();
  await db.batch([
    db.prepare(`
      UPDATE member_balances
      SET cash_pending_cents = cash_pending_cents - ?,
        cash_available_cents = cash_available_cents + ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ? AND cash_pending_cents >= ?
    `).bind(amountCents, amountCents, input.memberId, amountCents),
    db.prepare(`
      UPDATE buyback_requests
      SET status = 'SETTLED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'PAYOUT_SCHEDULED'
    `).bind(input.buybackId, input.memberId),
  ]);
  const released = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!released || released.status !== "SETTLED") {
    throw new ReviewHttpError(409, "PAYOUT_RELEASE_CHANGED", "The hold changed before cash could be released.");
  }
  return released;
}

export async function requireDeskCredit(input: {
  memberId: string;
  amountCents: number;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  await db.prepare(`
    INSERT OR IGNORE INTO member_balances (
      member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
    ) VALUES (?, 0, 0, 0)
  `).bind(input.memberId).run();
  const row = await db.prepare(`
    SELECT store_credit_available_cents AS credit
    FROM member_balances WHERE member_id = ? LIMIT 1
  `).bind(input.memberId).first<{ credit: number }>();
  if (Number(row?.credit ?? 0) < input.amountCents) {
    throw new ReviewHttpError(409, "INSUFFICIENT_CREDIT", "Not enough AmmoSync credit on this account.");
  }
}

export async function spendDeskCredit(input: {
  memberId: string;
  amountCents: number;
  orderId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  if (!Number.isInteger(input.amountCents) || input.amountCents < 1) {
    throw new ReviewHttpError(400, "INVALID_AMOUNT", "Credit spend needs a positive amount.");
  }
  await db.prepare(`
    INSERT OR IGNORE INTO member_balances (
      member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
    ) VALUES (?, 0, 0, 0)
  `).bind(input.memberId).run();
  const updated = await db.prepare(`
    UPDATE member_balances
    SET store_credit_available_cents = store_credit_available_cents - ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE member_id = ? AND store_credit_available_cents >= ?
  `).bind(input.amountCents, input.memberId, input.amountCents).run();
  if (!updated.meta?.changes) {
    throw new ReviewHttpError(409, "INSUFFICIENT_CREDIT", "Not enough AmmoSync credit on this account.");
  }
  await db.prepare(`
    INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
    VALUES (?, ?, ?, 'ACCOUNT', ?, 'DEBITED', 'order', ?)
  `).bind(
    crypto.randomUUID(),
    input.memberId,
    `credit-spend:${input.orderId}`,
    `${input.amountCents} cents AmmoSync credit applied`,
    input.orderId,
  ).run();
}
