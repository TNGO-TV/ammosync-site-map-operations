// In-memory fixtures for /dealer until Zenas OKs D1 (DEALER_DB_LIVE=1).
// No Coolify / distributor key. No demo chrome in UI copy.
import type { DealerSignal } from "./dealer-signals.ts";
import type { ShopPayout } from "./shop-payouts.ts";
import { BUY_SHELF_SEED } from "./buy-shelf-catalog.ts";
import { WAREHOUSE_CODE } from "./commerce.ts";

export function dealerDbLive(env: Record<string, unknown> | undefined): boolean {
  return env?.DEALER_DB_LIVE === "1" || env?.DEALER_DB_LIVE === true;
}

const first = BUY_SHELF_SEED[0];
const second = BUY_SHELF_SEED[1] ?? BUY_SHELF_SEED[0];

const seedSignals: DealerSignal[] = [
  {
    id: "fixture-signal-need-1",
    source: "DEALER_NEED",
    productId: first.id,
    mpn: first.mpn,
    manufacturer: first.manufacturer,
    caliber: first.caliber,
    boxes: 20,
    amountCents: 0,
    warehouseCode: WAREHOUSE_CODE,
    status: "OPEN",
    createdAt: "2026-10-18T12:00:00.000Z",
    sourceOrderId: null,
  },
  {
    id: "fixture-signal-offer-1",
    source: "DEALER_OFFER",
    productId: second.id,
    mpn: second.mpn,
    manufacturer: second.manufacturer,
    caliber: second.caliber,
    boxes: 40,
    amountCents: 0,
    warehouseCode: WAREHOUSE_CODE,
    status: "OPEN",
    createdAt: "2026-10-18T12:05:00.000Z",
    sourceOrderId: null,
  },
  {
    id: "fixture-signal-flare-1",
    source: "CUSTOMER_SEARCH",
    productId: first.id,
    mpn: first.mpn,
    manufacturer: first.manufacturer,
    caliber: first.caliber,
    boxes: 5,
    amountCents: first.offerPriceCents * 5,
    warehouseCode: WAREHOUSE_CODE,
    status: "OPEN",
    createdAt: "2026-10-18T12:10:00.000Z",
    sourceOrderId: "fixture-order-1",
  },
];

const signals: DealerSignal[] = seedSignals.map((s) => ({ ...s }));
const payouts: ShopPayout[] = [];

export function listFixtureSignals(): DealerSignal[] {
  return signals.map((s) => ({ ...s }));
}

export function insertFixtureSignal(row: DealerSignal): DealerSignal {
  signals.unshift(row);
  return { ...row };
}

export function updateFixtureSignal(id: string, patch: Partial<DealerSignal>): DealerSignal | null {
  const idx = signals.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  signals[idx] = { ...signals[idx], ...patch };
  return { ...signals[idx] };
}

export function getFixtureSignal(id: string): DealerSignal | null {
  return signals.find((s) => s.id === id) ?? null;
}

export function listFixturePayouts(memberId: string): ShopPayout[] {
  return payouts.filter((p) => p.memberId === memberId).map((p) => ({ ...p }));
}

export function accrueFixturePayout(input: {
  signalId: string;
  memberId: string;
  boxes: number;
  amountCents?: number;
}): ShopPayout {
  const existing = payouts.find((p) => p.signalId === input.signalId);
  if (existing) return { ...existing };
  const row: ShopPayout = {
    id: `fixture-payout-${input.signalId}`,
    signalId: input.signalId,
    memberId: input.memberId,
    boxes: input.boxes,
    amountCents: input.amountCents ?? 0,
    status: "ACCRUED",
    createdAt: new Date().toISOString(),
  };
  payouts.unshift(row);
  return { ...row };
}
