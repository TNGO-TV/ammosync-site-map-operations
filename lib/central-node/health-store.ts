import type { ConnectionHealth, ConnectionId } from "./contracts.ts";
import { isConnectionId } from "./contracts.ts";

export type HealthStore = {
  readAll(): Promise<ConnectionHealth[]>;
  write(record: ConnectionHealth): Promise<void>;
};

export function createMemoryHealthStore(
  seed: readonly ConnectionHealth[] = [],
): HealthStore {
  const rows = new Map<ConnectionId, ConnectionHealth>();
  for (const row of seed) rows.set(row.connectionId, row);
  return {
    async readAll() {
      return [...rows.values()];
    },
    async write(record) {
      rows.set(record.connectionId, record);
    },
  };
}

type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
      run(): Promise<unknown>;
    };
    run(): Promise<unknown>;
  };
};

const CREATE_SQL = `
  CREATE TABLE IF NOT EXISTS central_node_connection_health (
    connection_id TEXT PRIMARY KEY NOT NULL,
    ok INTEGER NOT NULL,
    checked_at TEXT NOT NULL,
    summary TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;

export function createD1HealthStore(db: D1Like): HealthStore {
  let ensured = false;
  async function ensure() {
    if (ensured) return;
    await db.prepare(CREATE_SQL).run();
    ensured = true;
  }
  return {
    async readAll() {
      await ensure();
      const rows = await db.prepare(`
        SELECT connection_id AS connectionId, ok, checked_at AS checkedAt, summary
        FROM central_node_connection_health
      `).all<{ connectionId: string; ok: number; checkedAt: string; summary: string }>();
      return (rows.results ?? []).flatMap((row) => {
        if (!isConnectionId(row.connectionId)) return [];
        return [{
          connectionId: row.connectionId,
          checkedAt: row.checkedAt,
          ok: Number(row.ok) === 1,
          summary: row.summary,
        }];
      });
    },
    async write(record) {
      await ensure();
      await db.prepare(`
        INSERT INTO central_node_connection_health (connection_id, ok, checked_at, summary, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(connection_id) DO UPDATE SET
          ok = excluded.ok,
          checked_at = excluded.checked_at,
          summary = excluded.summary,
          updated_at = CURRENT_TIMESTAMP
      `).bind(record.connectionId, record.ok ? 1 : 0, record.checkedAt, record.summary).run();
    },
  };
}
