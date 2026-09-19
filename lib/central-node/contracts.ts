/**
 * AmmoSync central-node connection contracts.
 * Status is code-owned. Environment strings cannot promote a stub to live.
 */

export const CONNECTION_IDS = [
  "stripe",
  "delivery",
  "tervory-base",
  "tervory-tiger",
  "tervory-market-lab",
  "dealers",
] as const;

export type ConnectionId = (typeof CONNECTION_IDS)[number];

export const CONNECTION_STATUSES = ["planned", "sandbox", "live"] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const GRAPH_AUDIENCES = ["operations", "client", "dealer"] as const;
export type GraphAudience = (typeof GRAPH_AUDIENCES)[number];

export const GRAPH_HONESTY = ["empty", "sandbox", "live"] as const;
export type GraphHonesty = (typeof GRAPH_HONESTY)[number];

export type ConnectionHealth = {
  connectionId: ConnectionId;
  checkedAt: string;
  ok: boolean;
  summary: string;
};

export type ConnectionPlug = {
  /** How a completed vendor attaches without rewriting this node. */
  attach: string;
  /** Hard refusals for this slot. */
  doNot: string;
};

export type ConnectionRecord = {
  id: ConnectionId;
  status: ConnectionStatus;
  label: string;
  opsSummary: string;
  audience: GraphAudience;
  customerVisible: boolean;
  lastHealth: ConnectionHealth | null;
  plug: ConnectionPlug;
};

export type GraphPoint = {
  t: string;
  v: number;
  unit: string;
};

export type GraphSeries = {
  id: string;
  connectionId: ConnectionId;
  metric: string;
  label: string;
  audience: GraphAudience;
  honesty: GraphHonesty;
  points: GraphPoint[];
  emptyReason?: string;
};

export type AdapterSeries = {
  metric: string;
  unit: string;
  label: string;
  audience: GraphAudience;
  honesty: Exclude<GraphHonesty, "live">;
  points: GraphPoint[];
  emptyReason?: string;
};

export interface ConnectionAdapter {
  readonly id: ConnectionId;
  health(now?: Date): Promise<ConnectionHealth>;
  series(now?: Date): Promise<AdapterSeries>;
}

export function isConnectionId(value: unknown): value is ConnectionId {
  return typeof value === "string" && (CONNECTION_IDS as readonly string[]).includes(value);
}

export function isConnectionStatus(value: unknown): value is ConnectionStatus {
  return typeof value === "string" && (CONNECTION_STATUSES as readonly string[]).includes(value);
}

export function isGraphAudience(value: unknown): value is GraphAudience {
  return typeof value === "string" && (GRAPH_AUDIENCES as readonly string[]).includes(value);
}

/** PRODUCTION Stripe capture stays off for this node. No status can enable it. */
export function stripeProductionCaptureAllowed(_status?: ConnectionStatus): false {
  return false;
}

export function assertNeverLiveHonestyFromStub(honesty: GraphHonesty): void {
  if (honesty === "live") {
    throw new Error("Central-node stubs cannot publish live graph honesty.");
  }
}
