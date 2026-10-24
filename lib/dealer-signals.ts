import { getD1 } from "@/db";
import { env } from "cloudflare:workers";
import {
  dealerDbLive,
  getFixtureSignal,
  insertFixtureSignal,
  listFixtureSignals,
  updateFixtureSignal,
} from "@/lib/dealer-path-fixtures";
import { WAREHOUSE_CODE } from "@/lib/commerce";
import { ReviewHttpError } from "@/lib/review";
import { NETWORK_WAREHOUSES } from "@/lib/warehouse-network";

export type SignalSource = "CONSUMER_ORDER" | "DEALER_NEED" | "DEALER_OFFER" | "CUSTOMER_SEARCH";

export type DealerSignal = {
  id: string;
  source: SignalSource;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber: string;
  boxes: number;
  amountCents: number;
  warehouseCode: string;
  status: "OPEN" | "TAKEN" | "RESERVED";
  createdAt: string;
  sourceOrderId: string | null;
  takenByMemberId?: string | null;
};

function resolveWarehouse(code?: string): string {
  if (!code) return WAREHOUSE_CODE;
  if (NETWORK_WAREHOUSES.some((site) => site.code === code)) return code;
  throw new ReviewHttpError(400, "UNKNOWN_HUB", "Choose a live hub.");
}

async function ensureDealerSignals() {
  const db = getD1();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS dealer_buy_signals (
      id TEXT PRIMARY KEY NOT NULL,
      source TEXT NOT NULL,
      product_id TEXT NOT NULL,
      mpn TEXT NOT NULL,
      manufacturer TEXT NOT NULL,
      caliber TEXT NOT NULL DEFAULT '',
      boxes INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      warehouse_code TEXT NOT NULL DEFAULT 'FP-AZ-01',
      status TEXT NOT NULL DEFAULT 'OPEN',
      source_order_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      taken_by_member_id TEXT
    )
  `).run();
  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS dealer_buy_signals_order_unique
    ON dealer_buy_signals (source_order_id)
    WHERE source_order_id IS NOT NULL
  `).run();
}

function selectSignal() {
  return `
    SELECT id, source, product_id AS productId, mpn, manufacturer, caliber,
      boxes, amount_cents AS amountCents, warehouse_code AS warehouseCode,
      status, created_at AS createdAt, source_order_id AS sourceOrderId,
      taken_by_member_id AS takenByMemberId
    FROM dealer_buy_signals
  `;
}

export async function recordBuySignal(input: {
  source: SignalSource;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber?: string;
  boxes: number;
  amountCents?: number;
  warehouseCode?: string;
  sourceOrderId?: string | null;
}): Promise<void> {
  try {
    await ensureDealerSignals();
    await getD1().prepare(`
      INSERT OR IGNORE INTO dealer_buy_signals (
        id, source, product_id, mpn, manufacturer, caliber, boxes, amount_cents,
        warehouse_code, status, source_order_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).bind(
      crypto.randomUUID(),
      input.source,
      input.productId,
      input.mpn,
      input.manufacturer,
      input.caliber ?? "",
      input.boxes,
      input.amountCents ?? 0,
      input.warehouseCode ?? WAREHOUSE_CODE,
      input.sourceOrderId ?? null,
    ).run();
  } catch {
    // Demand feed must not fail the consumer order.
  }
}

export async function backfillSignalsFromOrders(): Promise<void> {
  await ensureDealerSignals();
  const db = getD1();
  const rows = await db.prepare(`
    SELECT orders.id, orders.product_id AS productId, orders.quantity AS boxes,
      orders.amount_cents AS amountCents, product.mpn, product.manufacturer, product.caliber
    FROM commerce_orders orders
    LEFT JOIN products product ON product.id = orders.product_id
    ORDER BY orders.created_at DESC
    LIMIT 50
  `).all<{
    id: string;
    productId: string;
    boxes: number;
    amountCents: number;
    mpn: string | null;
    manufacturer: string | null;
    caliber: string | null;
  }>();
  for (const row of rows.results ?? []) {
    await recordBuySignal({
      source: "CONSUMER_ORDER",
      productId: row.productId,
      mpn: row.mpn ?? row.productId,
      manufacturer: row.manufacturer ?? "AmmoSync",
      caliber: row.caliber ?? "",
      boxes: Number(row.boxes),
      amountCents: Number(row.amountCents),
      sourceOrderId: row.id,
    });
  }
}

export async function listDealerSignals(): Promise<DealerSignal[]> {
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) return listFixtureSignals();
  await ensureDealerSignals();
  await backfillSignalsFromOrders();
  const rows = await getD1().prepare(`${selectSignal()} ORDER BY created_at DESC LIMIT 100`).all<DealerSignal>();
  return rows.results ?? [];
}

async function insertShopRow(source: "DEALER_NEED" | "DEALER_OFFER", input: {
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber?: string;
  boxes: number;
  warehouseCode?: string;
}): Promise<DealerSignal> {
  if (input.boxes < 1 || input.boxes > 500) {
    throw new ReviewHttpError(400, "INVALID_QUANTITY", "Need 1 to 500 boxes.");
  }
  const warehouseCode = resolveWarehouse(input.warehouseCode);
  const id = crypto.randomUUID();
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) {
    return insertFixtureSignal({
      id,
      source,
      productId: input.productId,
      mpn: input.mpn,
      manufacturer: input.manufacturer,
      caliber: input.caliber ?? "",
      boxes: input.boxes,
      amountCents: 0,
      warehouseCode,
      status: "OPEN",
      createdAt: new Date().toISOString(),
      sourceOrderId: null,
    });
  }
  await getD1().prepare(`
    INSERT INTO dealer_buy_signals (
      id, source, product_id, mpn, manufacturer, caliber, boxes, amount_cents, warehouse_code, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'OPEN')
  `).bind(
    id,
    source,
    input.productId,
    input.mpn,
    input.manufacturer,
    input.caliber ?? "",
    input.boxes,
    warehouseCode,
  ).run();
  const row = await getD1().prepare(`${selectSignal()} WHERE id = ?`).bind(id).first<DealerSignal>();
  if (!row) throw new ReviewHttpError(500, "SIGNAL_FAILED", "The row was not saved.");
  return row;
}

export async function postDealerNeed(input: {
  memberId: string;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber?: string;
  boxes: number;
  warehouseCode?: string;
}): Promise<DealerSignal> {
  return insertShopRow("DEALER_NEED", input);
}

export async function postDealerOffer(input: {
  memberId: string;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber?: string;
  boxes: number;
  warehouseCode?: string;
}): Promise<DealerSignal> {
  return insertShopRow("DEALER_OFFER", input);
}

export async function postCustomerSearchSignal(input: {
  memberId: string;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber?: string;
  boxes: number;
  warehouseCode?: string;
}): Promise<DealerSignal> {
  if (input.boxes < 1 || input.boxes > 500) {
    throw new ReviewHttpError(400, "INVALID_QUANTITY", "Need 1 to 500 boxes.");
  }
  const warehouseCode = resolveWarehouse(input.warehouseCode);
  const id = crypto.randomUUID();
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) {
    return insertFixtureSignal({
      id,
      source: "CUSTOMER_SEARCH",
      productId: input.productId,
      mpn: input.mpn,
      manufacturer: input.manufacturer,
      caliber: input.caliber ?? "",
      boxes: input.boxes,
      amountCents: 0,
      warehouseCode,
      status: "OPEN",
      createdAt: new Date().toISOString(),
      sourceOrderId: null,
    });
  }
  await ensureDealerSignals();
  await getD1().prepare(`
    INSERT INTO dealer_buy_signals (
      id, source, product_id, mpn, manufacturer, caliber, boxes, amount_cents, warehouse_code, status
    ) VALUES (?, 'CUSTOMER_SEARCH', ?, ?, ?, ?, ?, 0, ?, 'OPEN')
  `).bind(
    id,
    input.productId,
    input.mpn,
    input.manufacturer,
    input.caliber ?? "",
    input.boxes,
    warehouseCode,
  ).run();
  const row = await getD1().prepare(`${selectSignal()} WHERE id = ?`).bind(id).first<DealerSignal>();
  if (!row) throw new ReviewHttpError(500, "SIGNAL_FAILED", "The signal was not saved.");
  return row;
}

export async function takeDealerSignal(id: string, memberId: string): Promise<DealerSignal> {
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) {
    const current = getFixtureSignal(id);
    if (!current) throw new ReviewHttpError(404, "SIGNAL_NOT_FOUND", "That signal was not found.");
    if (current.status !== "OPEN") {
      throw new ReviewHttpError(409, "SIGNAL_UNAVAILABLE", "That signal is already claimed.");
    }
    const nextStatus = current.source === "CUSTOMER_SEARCH" ? "RESERVED" : "TAKEN";
    const row = updateFixtureSignal(id, { status: nextStatus, takenByMemberId: memberId });
    if (!row) throw new ReviewHttpError(404, "SIGNAL_NOT_FOUND", "That signal was not found.");
    return row;
  }
  await ensureDealerSignals();
  const current = await getD1().prepare(`${selectSignal()} WHERE id = ?`).bind(id).first<DealerSignal>();
  if (!current) throw new ReviewHttpError(404, "SIGNAL_NOT_FOUND", "That signal was not found.");
  if (current.status !== "OPEN") {
    throw new ReviewHttpError(409, "SIGNAL_UNAVAILABLE", "That signal is already claimed.");
  }
  const nextStatus = current.source === "CUSTOMER_SEARCH" ? "RESERVED" : "TAKEN";
  const updated = await getD1().prepare(`
    UPDATE dealer_buy_signals
    SET status = ?, taken_by_member_id = ?
    WHERE id = ? AND status = 'OPEN'
  `).bind(nextStatus, memberId, id).run();
  if (!updated.meta.changes) {
    throw new ReviewHttpError(409, "SIGNAL_UNAVAILABLE", "That signal is already claimed.");
  }
  const row = await getD1().prepare(`${selectSignal()} WHERE id = ?`).bind(id).first<DealerSignal>();
  if (!row) throw new ReviewHttpError(404, "SIGNAL_NOT_FOUND", "That signal was not found.");
  return row;
}
