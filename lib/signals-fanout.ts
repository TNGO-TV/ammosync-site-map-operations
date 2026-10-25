// Task 14 — Flares fan to shops by location. Hub-level only: no customer geo
// (nothing about where a person is) ever leaves this module.

// Hub anchor points (state-level centroid of each Four Peaks hub). Hub data only.
export const HUB_ANCHORS: Record<string, { lat: number; lon: number }> = {
  "FP-AZ-01": { lat: 34.2, lon: -111.7 },
  "FP-CA-01": { lat: 37.2, lon: -119.5 },
  "FP-WY-01": { lat: 43.0, lon: -107.5 },
  "FP-GA-01": { lat: 32.7, lon: -83.4 },
  "FP-FL-01": { lat: 28.6, lon: -82.4 },
};

export function hubDistanceMiles(a: string, b: string): number {
  if (a === b) return 0;
  const p = HUB_ANCHORS[a];
  const q = HUB_ANCHORS[b];
  if (!p || !q) return Number.POSITIVE_INFINITY;
  const rad = Math.PI / 180;
  const dLat = (q.lat - p.lat) * rad;
  const dLon = (q.lon - p.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(3958.8 * 2 * Math.asin(Math.sqrt(h)));
}

// Fan-out ring: same hub = 0, next-nearest hub = 1, and so on.
export function fanOutRing(shopHub: string, flareHub: string): number {
  if (shopHub === flareHub) return 0;
  const ordered = Object.keys(HUB_ANCHORS)
    .filter((code) => code !== shopHub)
    .sort((x, y) => hubDistanceMiles(shopHub, x) - hubDistanceMiles(shopHub, y));
  const index = ordered.indexOf(flareHub);
  return index === -1 ? Number.POSITIVE_INFINITY : index + 1;
}

export const MAX_FANOUT_MILES = 1500;

type FanRow = { warehouseCode: string; status: string; createdAt?: string };

// Same-hub first, then nearest hubs; Flares past MAX_FANOUT_MILES do not reach this shop
// unless they are already RESERVED/TAKEN rows (kept for history only).
export function fanOutSignals<T extends FanRow>(rows: T[], shopHub: string): Array<T & { ring: number; miles: number }> {
  return rows
    .map((row) => ({ ...row, ring: fanOutRing(shopHub, row.warehouseCode), miles: hubDistanceMiles(shopHub, row.warehouseCode) }))
    .filter((row) => row.status !== "OPEN" || row.miles <= MAX_FANOUT_MILES)
    .sort((a, b) => {
      if (a.ring !== b.ring) return a.ring - b.ring;
      const ao = a.status === "OPEN" ? 0 : 1;
      const bo = b.status === "OPEN" ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
    });
}

// Strip fields a shop does not need: who claimed, which customer order.
export function redactForShop<T extends { takenByMemberId?: string | null; sourceOrderId?: string | null }>(row: T, memberId: string) {
  const { takenByMemberId, sourceOrderId: _order, ...rest } = row;
  return { ...rest, mine: Boolean(takenByMemberId && takenByMemberId === memberId) };
}

export const SIGNALS_CAPTURE = false as const;
