import { getD1 } from "@/db";
import type { PurchasingContext } from "@/lib/commerce-audience";
import { seedBuyShelf } from "@/lib/commerce-locker";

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
    manufacturer: string;
    mpn: string;
  }> = [];
  let balances = {
    storeCreditAvailableCents: 0,
    cashPendingCents: 0,
    cashAvailableCents: 0,
  };

  try {
    const rows = await db.prepare(`
      SELECT cp.product_id AS productId, cp.sealed_boxes AS sealedBoxes,
        cp.total_cost_cents AS totalCostCents, cp.status,
        COALESCE(p.manufacturer, '') AS manufacturer,
        COALESCE(p.product_name, cp.product_id) AS productName,
        COALESCE(p.mpn, cp.product_id) AS mpn
      FROM custody_positions cp
      LEFT JOIN products p ON p.id = cp.product_id
      WHERE cp.member_id = ? AND cp.sealed_boxes > 0
      ORDER BY cp.updated_at DESC
    `).bind(memberId).all<{
      productId: string;
      sealedBoxes: number;
      totalCostCents: number;
      status: string;
      manufacturer: string;
      productName: string;
      mpn: string;
    }>();
    positions = (rows.results ?? []).map((row) => ({
      productId: row.productId,
      sealedBoxes: Number(row.sealedBoxes),
      totalCostCents: Number(row.totalCostCents),
      status: row.status,
      manufacturer: row.manufacturer,
      productName: row.productName,
      mpn: row.mpn,
      availableForBuybackBoxes: Number(row.sealedBoxes),
      buybackReservedBoxes: 0,
      exchangeReservedBoxes: 0,
    }));
  } catch {
    positions = [];
  }

  try {
    const rows = await db.prepare(`
      SELECT o.id, o.product_id AS productId, o.quantity,
        o.amount_cents AS amountCents, o.status, o.fulfillment,
        COALESCE(p.manufacturer, '') AS manufacturer,
        COALESCE(p.mpn, o.product_id) AS mpn
      FROM commerce_orders o
      LEFT JOIN products p ON p.id = o.product_id
      WHERE o.member_id = ?
      ORDER BY o.created_at DESC
      LIMIT 8
    `).bind(memberId).all<{
      id: string;
      productId: string;
      quantity: number;
      amountCents: number;
      status: string;
      fulfillment: string;
      manufacturer: string;
      mpn: string;
    }>();
    recentOrders = (rows.results ?? []).map((row) => ({
      ...row,
      quantity: Number(row.quantity),
      amountCents: Number(row.amountCents),
    }));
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
    }
  } catch {
    // Zero buckets until the account book row exists.
  }

  return {
    purchasingAccount,
    products,
    positions,
    recentOrders,
    balances,
    buybacks: [] as Array<unknown>,
  };
}
