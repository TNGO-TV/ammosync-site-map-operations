import {
  CONNECTION_IDS,
  type ConnectionHealth,
  type ConnectionId,
  type ConnectionRecord,
  type ConnectionStatus,
} from "./contracts.ts";

type CatalogEntry = Omit<ConnectionRecord, "lastHealth">;

/**
 * Code-owned catalog. Last health may be persisted; status may not be
 * promoted by environment variables or a health row.
 */
export const CONNECTION_CATALOG: Readonly<Record<ConnectionId, CatalogEntry>> = {
  stripe: {
    id: "stripe",
    status: "sandbox",
    label: "Stripe",
    opsSummary: "Customer pays AmmoSync only. Sandbox Checkout may attach later. PRODUCTION capture is off.",
    audience: "client",
    customerVisible: true,
    plug: {
      attach: "Implement the Stripe adapter behind this slot with sk_test_ only. Keep createCheckout on the existing sandbox helper. Do not add sk_live_ capture paths.",
      doNot: "No PRODUCTION capture. No fake DEMO money movement. No secrets in the repo.",
    },
  },
  delivery: {
    id: "delivery",
    status: "planned",
    label: "Delivery",
    opsSummary: "Four Peaks hub custody (FP-*) then deliver. Carrier dispatch is not live.",
    audience: "client",
    customerVisible: true,
    plug: {
      attach: "Replace the delivery stub with a warehouse/carrier sandbox that reports hub custody and delivery events as graph series. Hub display stays on the FP-* layer.",
      doNot: "No real carrier dispatch from this stub. Hub pins are catalog/ops display, not a consumer dealer map.",
    },
  },
  "tervory-base": {
    id: "tervory-base",
    status: "planned",
    label: "Tervory Base",
    opsSummary: "Base engine feed slot. HTTPS job-snapshot / handoff only. Engines stay on the VPS.",
    audience: "operations",
    customerVisible: false,
    plug: {
      attach: "When Base is ready, attach through the existing Tervory Site HTTPS bridge (GET /v1/overview or GET /v1/health). This slot does not rewrite Tiger or Market Lab.",
      doNot: "Do not invent national registry writes from AmmoSync Site. Do not run the engine on this Worker.",
    },
  },
  "tervory-tiger": {
    id: "tervory-tiger",
    status: "planned",
    label: "Tervory Tiger",
    opsSummary: "Tiger engine feed slot. Independent of Base and Market Lab.",
    audience: "operations",
    customerVisible: false,
    plug: {
      attach: "Attach Tiger through the same HTTPS job-snapshot / handoff contract. Swap only this adapter.",
      doNot: "Do not write the national FFL database from this node. Do not reuse the Base adapter.",
    },
  },
  "tervory-market-lab": {
    id: "tervory-market-lab",
    status: "planned",
    label: "Tervory Market Lab",
    opsSummary: "Market Lab engine feed slot. AmmoSync-authored briefs stay separate until Tervory ingest is attached.",
    audience: "operations",
    customerVisible: false,
    plug: {
      attach: "When Market Lab ingest is ready, hand snapshots into this slot. Published NEWS briefs already live in the feeds table with source=TERVORY reserved.",
      doNot: "Do not invent live headlines or hub counts on this Worker. Do not scrape third-party wires here.",
    },
  },
  dealers: {
    id: "dealers",
    status: "sandbox",
    label: "Dealers",
    opsSummary: "Signals, Reserve/Claim, and Bulk Batch stay on the dealer portal. Customers never see dealer sell.",
    audience: "dealer",
    customerVisible: false,
    plug: {
      attach: "Graph series from dealer desks attach here with audience=dealer. Existing /dealer/signals and /dealer/bulk-batch stay the desks.",
      doNot: "Never mix onto /app. Customer pays AmmoSync only. Shop never checkout. Do not train Flare/Rescue as desk words.",
    },
  },
} as const;

export function listConnectionIds(): readonly ConnectionId[] {
  return CONNECTION_IDS;
}

export function getCatalogEntry(id: ConnectionId): CatalogEntry {
  return CONNECTION_CATALOG[id];
}

export function mergeHealth(
  entry: CatalogEntry,
  health: ConnectionHealth | null | undefined,
): ConnectionRecord {
  if (health && health.connectionId !== entry.id) {
    throw new Error("Health row does not match connection id.");
  }
  return {
    ...entry,
    lastHealth: health ?? null,
  };
}

export function listConnections(
  healthById: Readonly<Partial<Record<ConnectionId, ConnectionHealth>>> = {},
): ConnectionRecord[] {
  return CONNECTION_IDS.map((id) => mergeHealth(CONNECTION_CATALOG[id], healthById[id]));
}

export function connectionById(
  id: ConnectionId,
  health?: ConnectionHealth | null,
): ConnectionRecord {
  return mergeHealth(CONNECTION_CATALOG[id], health);
}

/** Health persistence cannot change the code-owned status. */
export function resolvePublishedStatus(id: ConnectionId, _storedStatus?: string | null): ConnectionStatus {
  return CONNECTION_CATALOG[id].status;
}

export function healthByConnectionId(
  rows: readonly ConnectionHealth[],
): Partial<Record<ConnectionId, ConnectionHealth>> {
  const next: Partial<Record<ConnectionId, ConnectionHealth>> = {};
  for (const row of rows) {
    next[row.connectionId] = row;
  }
  return next;
}
