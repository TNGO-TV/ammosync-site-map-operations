import { getD1 } from "@/db";
import { env } from "cloudflare:workers";
import { accrueFixturePayout, dealerDbLive, listFixturePayouts } from "@/lib/dealer-path-fixtures";

export type ShopPayout = {
  id: string;
  signalId: string;
  memberId: string;
  boxes: number;
  amountCents: number;
  status: "ACCRUED" | "PAID";
  createdAt: string;
};

async function ensureShopPayouts() {
  await getD1().prepare(`
    CREATE TABLE IF NOT EXISTS shop_payouts (
      id TEXT PRIMARY KEY NOT NULL,
      signal_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      boxes INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACCRUED',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  await getD1().prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS shop_payouts_signal_unique ON shop_payouts (signal_id)
  `).run();
}

export async function accrueShopPayout(input: {
  signalId: string;
  memberId: string;
  boxes: number;
  amountCents?: number;
}): Promise<ShopPayout> {
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) {
    return accrueFixturePayout(input);
  }
  await ensureShopPayouts();
  const existing = await getD1().prepare(`
    SELECT id, signal_id AS signalId, member_id AS memberId, boxes,
      amount_cents AS amountCents, status, created_at AS createdAt
    FROM shop_payouts WHERE signal_id = ? LIMIT 1
  `).bind(input.signalId).first<ShopPayout>();
  if (existing) return existing;
  const id = crypto.randomUUID();
  await getD1().prepare(`
    INSERT INTO shop_payouts (id, signal_id, member_id, boxes, amount_cents, status)
    VALUES (?, ?, ?, ?, ?, 'ACCRUED')
  `).bind(id, input.signalId, input.memberId, input.boxes, input.amountCents ?? 0).run();
  return {
    id,
    signalId: input.signalId,
    memberId: input.memberId,
    boxes: input.boxes,
    amountCents: input.amountCents ?? 0,
    status: "ACCRUED",
    createdAt: new Date().toISOString(),
  };
}

export async function listShopPayouts(memberId: string): Promise<ShopPayout[]> {
  if (!dealerDbLive(env as unknown as Record<string, unknown>)) {
    return listFixturePayouts(memberId);
  }
  await ensureShopPayouts();
  const rows = await getD1().prepare(`
    SELECT id, signal_id AS signalId, member_id AS memberId, boxes,
      amount_cents AS amountCents, status, created_at AS createdAt
    FROM shop_payouts WHERE member_id = ? ORDER BY created_at DESC LIMIT 50
  `).bind(memberId).all<ShopPayout>();
  return rows.results ?? [];
}
