/**
 * Honest sandbox event log for central-node graphs.
 * Never stores secrets. Never claims live money or carrier dispatch.
 */

import type { ConnectionId, GraphPoint } from "./contracts.ts";
import { isConnectionId } from "./contracts.ts";
import { isIsoTimestamp } from "./graph-pipeline.ts";

export const SANDBOX_EVENT_CONNECTIONS = ["stripe", "delivery", "dealers"] as const;
export type SandboxEventConnectionId = (typeof SANDBOX_EVENT_CONNECTIONS)[number];

export type SandboxEvent = {
  id: string;
  connectionId: SandboxEventConnectionId;
  t: string;
  v: number;
  unit: string;
  kind: string;
  detail: Record<string, string | number | boolean | null>;
};

export type SandboxEventStore = {
  list(connectionId: SandboxEventConnectionId): Promise<SandboxEvent[]>;
  append(input: Omit<SandboxEvent, "id"> & { id?: string }): Promise<SandboxEvent>;
};

export function isSandboxEventConnectionId(value: unknown): value is SandboxEventConnectionId {
  return typeof value === "string"
    && (SANDBOX_EVENT_CONNECTIONS as readonly string[]).includes(value);
}

export function createMemorySandboxEventStore(
  seed: readonly SandboxEvent[] = [],
): SandboxEventStore {
  const rows = [...seed];
  return {
    async list(connectionId) {
      return rows
        .filter((row) => row.connectionId === connectionId)
        .sort((left, right) => left.t.localeCompare(right.t));
    },
    async append(input) {
      const event: SandboxEvent = {
        id: input.id ?? crypto.randomUUID(),
        connectionId: input.connectionId,
        t: input.t,
        v: input.v,
        unit: input.unit,
        kind: input.kind,
        detail: sanitizeDetail(input.detail),
      };
      rows.push(event);
      return event;
    },
  };
}

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
};

type D1Like = {
  prepare(sql: string): D1Statement;
};

const CREATE_SQL = `
  CREATE TABLE IF NOT EXISTS central_node_sandbox_events (
    id TEXT PRIMARY KEY NOT NULL,
    connection_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    v REAL NOT NULL,
    unit TEXT NOT NULL,
    kind TEXT NOT NULL,
    detail_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;

export function createD1SandboxEventStore(db: D1Like): SandboxEventStore {
  let ensured = false;
  async function ensure() {
    if (ensured) return;
    await db.prepare(CREATE_SQL).run();
    await db.prepare(`
      CREATE INDEX IF NOT EXISTS central_node_sandbox_events_connection_time
      ON central_node_sandbox_events (connection_id, occurred_at)
    `).run();
    ensured = true;
  }
  return {
    async list(connectionId) {
      await ensure();
      const rows = await db.prepare(`
        SELECT id, connection_id AS connectionId, occurred_at AS t, v, unit, kind, detail_json AS detailJson
        FROM central_node_sandbox_events
        WHERE connection_id = ?
        ORDER BY occurred_at ASC
        LIMIT 500
      `).bind(connectionId).all<{
        id: string;
        connectionId: string;
        t: string;
        v: number;
        unit: string;
        kind: string;
        detailJson: string;
      }>();
      return (rows.results ?? []).flatMap((row) => {
        if (!isSandboxEventConnectionId(row.connectionId)) return [];
        return [{
          id: row.id,
          connectionId: row.connectionId,
          t: row.t,
          v: Number(row.v),
          unit: row.unit,
          kind: row.kind,
          detail: parseDetail(row.detailJson),
        }];
      });
    },
    async append(input) {
      await ensure();
      const event: SandboxEvent = {
        id: input.id ?? crypto.randomUUID(),
        connectionId: input.connectionId,
        t: input.t,
        v: input.v,
        unit: input.unit,
        kind: input.kind,
        detail: sanitizeDetail(input.detail),
      };
      await db.prepare(`
        INSERT INTO central_node_sandbox_events
          (id, connection_id, occurred_at, v, unit, kind, detail_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        event.id,
        event.connectionId,
        event.t,
        event.v,
        event.unit,
        event.kind,
        JSON.stringify(event.detail),
      ).run();
      return event;
    },
  };
}

export function bucketSandboxPoints(events: readonly SandboxEvent[]): GraphPoint[] {
  const buckets = new Map<string, { v: number; unit: string }>();
  for (const event of events) {
    if (!isIsoTimestamp(event.t)) continue;
    if (typeof event.v !== "number" || !Number.isFinite(event.v)) continue;
    const unit = typeof event.unit === "string" ? event.unit.trim() : "";
    if (!unit) continue;
    const hour = `${event.t.slice(0, 13)}:00:00.000Z`;
    const prev = buckets.get(hour);
    buckets.set(hour, { v: (prev?.v ?? 0) + event.v, unit });
  }
  return [...buckets.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([t, row]) => ({ t, v: row.v, unit: row.unit }));
}

export function assertNoSecretLeak(value: unknown): void {
  const text = JSON.stringify(value);
  if (/sk_live_|sk_test_|rk_live_|rk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/i.test(text)) {
    throw new Error("Sandbox event payload must not include provider secrets.");
  }
}

function sanitizeDetail(
  detail: SandboxEvent["detail"] | undefined,
): SandboxEvent["detail"] {
  const next: SandboxEvent["detail"] = {};
  for (const [key, value] of Object.entries(detail ?? {})) {
    if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      next[key] = value;
    }
  }
  assertNoSecretLeak(next);
  return next;
}

function parseDetail(raw: string): SandboxEvent["detail"] {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return sanitizeDetail(value as SandboxEvent["detail"]);
  } catch {
    return {};
  }
}

export function asSandboxConnection(id: ConnectionId): SandboxEventConnectionId | null {
  return isSandboxEventConnectionId(id) && isConnectionId(id) ? id : null;
}
