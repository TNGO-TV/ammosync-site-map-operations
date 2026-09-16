import { getD1 } from "@/db";
import type { PurchasingContext } from "@/lib/commerce-audience";
import { BUY_SHELF_SEED, seedBuyShelf } from "@/lib/commerce-locker";

function shelfMeta(productId: string) {
  return BUY_SHELF_SEED.find((item) => item.id === productId);
}

export async function getDeskModel(memberId: string, purchasingAccount: PurchasingContext) {
  const db = getD1();
  const products = seedBuyShelf();
  let positions: Array<{
    productId: string;
    sealedBoxes: number;
    totalCostCents: number;
    status: string;
    manufacturer: string;
    productName: string;
    mpn: string;
    availableForBuybackBoxes: number;
    buybackReservedBoxes: number;
    exchangeReservedBoxes: number;
  }> = [];
  let recentOrders: Array<{
    id: string;
    productId: string;
    quantity: number;
    amountCents: number;
    status: string;
    fulfillment: string;
    warehouseHoldRef: string | null;
    paymentAuthorizationRef: string | null;
    manufacturer: string;
    mpn: string;
  }> = [];
  let balances = {
    storeCreditAvailableCents: 0,
    cashPendingCents: 0,
    cashAvailableCents: 0,
  };
  let buybacks: Array<Record<string, unknown>> = [];
  let listings: Array<Record<string, unknown>> = [];
  let trades: Array<Record<string, unknown>> = [];
  let consignments: Array<Record<string, unknown>> = [];

  try {
    const rows = await db.prepare(`
      SELECT cp.product_id AS productId,
        MAX(0,
          COALESCE(cp.sealed_boxes, 0) - COALESCE((
            SELECT SUM(movement.quantity_delta)
            FROM custody_movements movement
            WHERE movement.member_id = cp.member_id
              AND movement.product_id = cp.product_id
              AND movement.movement_type = 'OPENING_BALANCE'
          ), 0)
        ) AS sealedBoxes,
        cp.total_cost_cents AS totalCostCents,
        cp.status
      FROM custody_positions cp
      WHERE cp.member_id = ?
      GROUP BY cp.product_id, cp.total_cost_cents, cp.status
      HAVING sealedBoxes > 0
      ORDER BY cp.product_id ASC
    `).bind(memberId).all<{
      productId: string;
      sealedBoxes: number;
      totalCostCents: number;
      status: string;
    }>();
    positions = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      const sealedBoxes = Number(row.sealedBoxes);
      return {
        productId: row.productId,
        sealedBoxes,
        totalCostCents: Number(row.totalCostCents),
        status: row.status,
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        productName: meta?.productName ?? row.productId,
        mpn: meta?.mpn ?? row.productId,
        availableForBuybackBoxes: sealedBoxes,
        buybackReservedBoxes: 0,
        exchangeReservedBoxes: 0,
      };
    });
  } catch {
    positions = [];
  }

  try {
    const rows = await db.prepare(`
      SELECT id, product_id AS productId, quantity,
        amount_cents AS amountCents, status, fulfillment,
        warehouse_hold_ref AS warehouseHoldRef,
        payment_authorization_ref AS paymentAuthorizationRef
      FROM commerce_orders
      WHERE member_id = ?
      ORDER BY created_at DESC
      LIMIT 8
    `).bind(memberId).all<{
      id: string;
      productId: string;
      quantity: number;
      amountCents: number;
      status: string;
      fulfillment: string;
      warehouseHoldRef: string | null;
      paymentAuthorizationRef: string | null;
    }>();
    recentOrders = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        quantity: Number(row.quantity),
        amountCents: Number(row.amountCents),
        status: row.status,
        fulfillment: row.fulfillment,
        warehouseHoldRef: row.warehouseHoldRef,
        paymentAuthorizationRef: row.paymentAuthorizationRef,
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    recentOrders = [];
  }

  try {
    const row = await db.prepare(`
      SELECT store_credit_available_cents AS storeCreditAvailableCents,
        cash_pending_cents AS cashPendingCents,
        cash_available_cents AS cashAvailableCents
      FROM member_balances WHERE member_id = ? LIMIT 1
    `).bind(memberId).first<{
      storeCreditAvailableCents: number;
      cashPendingCents: number;
      cashAvailableCents: number;
    }>();
    if (row) {
      balances = {
        storeCreditAvailableCents: Number(row.storeCreditAvailableCents),
        cashPendingCents: Number(row.cashPendingCents),
        cashAvailableCents: Number(row.cashAvailableCents),
      };
    } else {
      await db.prepare(`
        INSERT OR IGNORE INTO member_balances (
          member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
        ) VALUES (?, 0, 0, 0)
      `).bind(memberId).run();
    }
  } catch {
    // Zero buckets until the account book row exists.
  }

  try {
    const rows = await db.prepare(`
      SELECT id, product_id AS productId, quantity, status,
        indicative_total_cents AS indicativeTotalCents
      FROM buyback_requests
      WHERE member_id = ?
      ORDER BY created_at DESC
      LIMIT 12
    `).bind(memberId).all<{
      id: string;
      productId: string;
      quantity: number;
      status: string;
      indicativeTotalCents: number | null;
    }>();
    buybacks = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        quantity: Number(row.quantity),
        status: row.status,
        indicativeTotalCents: Number(row.indicativeTotalCents ?? 0),
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    buybacks = [];
  }

  try {
    const rows = await db.prepare(`
      SELECT id, seller_member_id AS sellerMemberId, seller_label AS sellerLabel,
        product_id AS productId, quantity_listed AS quantityListed,
        quantity_available AS quantityAvailable, ask_unit_price_cents AS askUnitPriceCents,
        status
      FROM exchange_listings
      WHERE (seller_member_id = ? OR seller_member_id IS NULL) AND status = 'ACTIVE'
      ORDER BY created_at DESC
      LIMIT 20
    `).bind(memberId).all<{
      id: string;
      sellerMemberId: string | null;
      sellerLabel: string;
      productId: string;
      quantityListed: number;
      quantityAvailable: number;
      askUnitPriceCents: number;
      status: string;
    }>();
    listings = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        sellerMemberId: row.sellerMemberId,
        sellerLabel: row.sellerLabel || `${meta?.manufacturer ?? "AmmoSync"} ${meta?.mpn ?? row.productId}`,
        productId: row.productId,
        quantityListed: Number(row.quantityListed),
        quantityAvailable: Number(row.quantityAvailable),
        askUnitPriceCents: Number(row.askUnitPriceCents),
        status: row.status,
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    listings = [];
  }

  try {
    const rows = await db.prepare(`
      SELECT id, product_id AS productId, status, quantity
      FROM exchange_trades
      WHERE buyer_member_id = ? OR seller_member_id = ?
      ORDER BY created_at DESC
      LIMIT 12
    `).bind(memberId, memberId).all<{
      id: string;
      productId: string;
      status: string;
      quantity: number;
    }>();
    trades = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        status: row.status,
        quantity: Number(row.quantity),
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    trades = [];
  }

  try {
    const rows = await db.prepare(`
      SELECT id, product_id AS productId, quantity,
        ask_unit_price_cents AS askUnitPriceCents, status
      FROM dealer_consignments
      WHERE submitted_by_member_id = ?
      ORDER BY created_at DESC
      LIMIT 12
    `).bind(memberId).all<{
      id: string;
      productId: string;
      quantity: number;
      askUnitPriceCents: number;
      status: string;
    }>();
    consignments = (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        quantity: Number(row.quantity),
        askUnitPriceCents: Number(row.askUnitPriceCents),
        status: row.status,
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    consignments = [];
  }

  return {
    purchasingAccount,
    products,
    positions,
    recentOrders,
    balances,
    buybacks,
    listings,
    trades,
    consignments,
    exchange: { listings, trades, consignments },
    groupBuys: [] as Array<unknown>,
  };
}
