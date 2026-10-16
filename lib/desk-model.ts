import { getD1 } from "@/db";
import type { PurchasingContext } from "@/lib/commerce-audience";
import { BUY_SHELF_SEED, seedBuyShelf } from "@/lib/commerce-locker";
import { readConsumerGroupBuy } from "@/lib/group-buy-seed";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

function shelfMeta(productId: string) {
  return BUY_SHELF_SEED.find((item) => item.id === productId);
}

type DeskDb = ReturnType<typeof getD1>;

const ZERO_BALANCES = {
  storeCreditAvailableCents: 0,
  cashPendingCents: 0,
  cashAvailableCents: 0,
};

async function readPositions(db: DeskDb, memberId: string) {
  try {
    const rows = await db.prepare(`
      SELECT cp.product_id AS productId,
        MAX(0,
          COALESCE(cp.sealed_boxes, 0) - COALESCE(opening.openingQty, 0)
        ) AS sealedBoxes,
        cp.total_cost_cents AS totalCostCents,
        cp.status
      FROM custody_positions cp
      LEFT JOIN (
        SELECT member_id, product_id, SUM(quantity_delta) AS openingQty
        FROM custody_movements
        WHERE member_id = ? AND movement_type = 'OPENING_BALANCE'
        GROUP BY member_id, product_id
      ) opening
        ON opening.member_id = cp.member_id
       AND opening.product_id = cp.product_id
      WHERE cp.member_id = ?
      GROUP BY cp.product_id, cp.total_cost_cents, cp.status
      HAVING sealedBoxes > 0
      ORDER BY cp.product_id ASC
    `).bind(memberId, memberId).all<{
      productId: string;
      sealedBoxes: number;
      totalCostCents: number;
      status: string;
    }>();
    return (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      const sealedBoxes = Number(row.sealedBoxes);
      const boxes = Number.isFinite(sealedBoxes) ? sealedBoxes : 0;
      const unitCents = meta?.offerPriceCents ?? 0;
      return {
        productId: row.productId,
        sealedBoxes: boxes,
        totalCostCents: Number(row.totalCostCents),
        status: row.status,
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        productName: meta?.productName ?? row.productId,
        caliber: meta?.caliber ?? "",
        specification: meta?.specification ?? "",
        packSize: meta?.packSize ?? 0,
        mpn: meta?.mpn ?? row.productId,
        marketReferenceCents: unitCents * boxes,
        availableForBuybackBoxes: boxes,
        buybackReservedBoxes: 0,
        exchangeReservedBoxes: 0,
        reservedBoxes: 0,
      };
    });
  } catch {
    return [];
  }
}

async function readOrders(db: DeskDb, memberId: string) {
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
    return (rows.results ?? []).map((row) => {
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
    return [];
  }
}

async function readBalanceRow(db: DeskDb, memberId: string) {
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
    if (!row) return null;
    return {
      storeCreditAvailableCents: Number(row.storeCreditAvailableCents),
      cashPendingCents: Number(row.cashPendingCents),
      cashAvailableCents: Number(row.cashAvailableCents),
    };
  } catch {
    return null;
  }
}

async function readBuybacks(db: DeskDb, memberId: string) {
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
    return (rows.results ?? []).map((row) => {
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
    return [];
  }
}

async function readListings(db: DeskDb, memberId: string) {
  try {
    const rows = await db.prepare(`
      SELECT id, seller_member_id AS sellerMemberId, seller_label AS sellerLabel,
        product_id AS productId, quantity_listed AS quantityListed,
        quantity_available AS quantityAvailable, ask_unit_price_cents AS askUnitPriceCents,
        status
      FROM exchange_listings
      WHERE status = 'ACTIVE'
      ORDER BY created_at DESC
      LIMIT 20
    `).all<{
      id: string;
      sellerMemberId: string | null;
      sellerLabel: string;
      productId: string;
      quantityListed: number;
      quantityAvailable: number;
      askUnitPriceCents: number;
      status: string;
    }>();
    return (rows.results ?? []).map((row) => {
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
        productName: meta?.productName ?? row.productId,
        caliber: meta?.caliber ?? "",
        mpn: meta?.mpn ?? row.productId,
        ownedByMe: row.sellerMemberId === memberId,
      };
    });
  } catch {
    return [];
  }
}

async function readTrades(db: DeskDb, memberId: string) {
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
    return (rows.results ?? []).map((row) => {
      const meta = shelfMeta(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        status: row.status,
        quantity: Number(row.quantity),
        manufacturer: meta?.manufacturer ?? "AmmoSync",
        productName: meta?.productName ?? row.productId,
        mpn: meta?.mpn ?? row.productId,
      };
    });
  } catch {
    return [];
  }
}

async function readConsignments(db: DeskDb, memberId: string) {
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
    return (rows.results ?? []).map((row) => {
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
    return [];
  }
}

export async function getDeskModel(memberId: string, purchasingAccount: PurchasingContext) {
  const db = getD1();
  const products = seedBuyShelf();

  const [positions, recentOrders, balanceRow, buybacks, listings, trades, consignments, groupBuy] = await Promise.all([
    readPositions(db, memberId),
    readOrders(db, memberId),
    readBalanceRow(db, memberId),
    readBuybacks(db, memberId),
    readListings(db, memberId),
    readTrades(db, memberId),
    readConsignments(db, memberId),
    purchasingAccount.accountId
      ? readConsumerGroupBuy(purchasingAccount.accountId)
      : Promise.resolve(null),
  ]);

  let balances = balanceRow ?? ZERO_BALANCES;
  if (!balanceRow) {
    try {
      await db.prepare(`
        INSERT OR IGNORE INTO member_balances (
          member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
        ) VALUES (?, 0, 0, 0)
      `).bind(memberId).run();
    } catch {
      // Zero buckets until the account book row exists.
    }
  }

  let mode: "DEMO" | "PILOT" | "PRODUCTION" = "DEMO";
  try {
    const resolved = resolveRuntimeMode(getServerEnvironment());
    if (resolved === "DEMO" || resolved === "PILOT" || resolved === "PRODUCTION") mode = resolved;
  } catch {
    mode = "DEMO";
  }

  return {
    environment: { mode },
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
    groupBuys: groupBuy ? [groupBuy] : [],
  };
}
