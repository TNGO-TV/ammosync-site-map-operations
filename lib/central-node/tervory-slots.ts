import type { ConnectionId } from "./contracts.ts";

/**
 * Three distinct Tervory feed slots. Engines attach without rewriting the node.
 * Transport matches Tervory Site: HTTPS job-snapshot / handoff (GET /v1/overview,
 * GET /v1/health). This node never writes the national registry.
 */

export const TERVORY_ENGINE_SLOTS = ["base", "tiger", "market-lab"] as const;
export type TervoryEngineSlot = (typeof TERVORY_ENGINE_SLOTS)[number];

export const TERVORY_SLOT_CONNECTIONS = {
  base: "tervory-base",
  tiger: "tervory-tiger",
  "market-lab": "tervory-market-lab",
} as const satisfies Record<TervoryEngineSlot, ConnectionId>;

export const TERVORY_HANDOFF_PATHS = {
  overview: "/v1/overview",
  health: "/v1/health",
} as const;

export type TervoryHandoffSnapshot = {
  slot: TervoryEngineSlot;
  connectionId: ConnectionId;
  transport: "https-job-snapshot";
  path: typeof TERVORY_HANDOFF_PATHS.overview | typeof TERVORY_HANDOFF_PATHS.health;
  status: "UNATTACHED" | "STANDBY" | "READY";
  jobId: string | null;
  observedAt: string;
  writeAuthority: "NONE";
  nationalDbWrites: "forbidden";
  payload: Record<string, unknown> | null;
  detail: string;
};

export function tervoryConnectionId(slot: TervoryEngineSlot): ConnectionId {
  return TERVORY_SLOT_CONNECTIONS[slot];
}

export function listTervorySlots(): ReadonlyArray<{
  slot: TervoryEngineSlot;
  connectionId: ConnectionId;
  handoffPath: typeof TERVORY_HANDOFF_PATHS.overview;
}> {
  return TERVORY_ENGINE_SLOTS.map((slot) => ({
    slot,
    connectionId: TERVORY_SLOT_CONNECTIONS[slot],
    handoffPath: TERVORY_HANDOFF_PATHS.overview,
  }));
}

export function requireTervoryHttpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password
    || url.pathname !== "/" || url.search || url.hash) {
    return null;
  }
  return url.origin;
}

function unattached(slot: TervoryEngineSlot, now: Date, detail: string): TervoryHandoffSnapshot {
  return {
    slot,
    connectionId: TERVORY_SLOT_CONNECTIONS[slot],
    transport: "https-job-snapshot",
    path: TERVORY_HANDOFF_PATHS.overview,
    status: "UNATTACHED",
    jobId: null,
    observedAt: now.toISOString(),
    writeAuthority: "NONE",
    nationalDbWrites: "forbidden",
    payload: null,
    detail,
  };
}

/**
 * HTTPS GET snapshot only. No POST, no reconciliations, no national writes.
 * Without an origin the slot stays reserved. A fetcher is required to leave
 * UNATTACHED so stubs cannot pretend an engine is live.
 */
export async function pullTervoryJobSnapshot(input: {
  slot: TervoryEngineSlot;
  engineOrigin?: string;
  fetcher?: typeof fetch;
  now?: Date;
}): Promise<TervoryHandoffSnapshot> {
  const now = input.now ?? new Date();
  const origin = requireTervoryHttpsOrigin(input.engineOrigin);
  if (!origin) {
    return unattached(
      input.slot,
      now,
      "Slot reserved. Attach through the existing Tervory Site HTTPS bridge (GET /v1/overview). This node does not write the national registry.",
    );
  }
  if (!input.fetcher) {
    return unattached(
      input.slot,
      now,
      `HTTPS origin reserved at ${origin}. No snapshot fetch until the ${input.slot} engine attaches a fetcher. National DB writes stay forbidden.`,
    );
  }

  const path = TERVORY_HANDOFF_PATHS.overview;
  const response = await input.fetcher(`${origin}${path}`, {
    method: "GET",
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    return unattached(input.slot, now, "Engine returned a redirect. Snapshot refused.");
  }
  if (!response.ok) {
    await response.body?.cancel();
    return unattached(input.slot, now, `Engine overview returned HTTP ${response.status}.`);
  }

  let payload: Record<string, unknown> | null = null;
  try {
    const value: unknown = await response.json();
    if (value && typeof value === "object" && !Array.isArray(value)) {
      payload = value as Record<string, unknown>;
    }
  } catch {
    payload = null;
  }

  const engineStatus = payload && typeof payload.status === "string" ? payload.status : "";
  const status = engineStatus === "READY" || engineStatus === "STANDBY"
    ? engineStatus
    : "STANDBY";

  return {
    slot: input.slot,
    connectionId: TERVORY_SLOT_CONNECTIONS[input.slot],
    transport: "https-job-snapshot",
    path,
    status,
    jobId: payload && typeof payload.jobId === "string" ? payload.jobId : null,
    observedAt: now.toISOString(),
    writeAuthority: "NONE",
    nationalDbWrites: "forbidden",
    payload,
    detail: `Read-only ${input.slot} snapshot. No national DB write was attempted.`,
  };
}
