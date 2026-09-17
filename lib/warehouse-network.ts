import { getD1 } from "@/db";

export const NETWORK_WAREHOUSES = [
  { code: "FP-AZ-01", name: "Four Peaks Arizona", stateCode: "AZ", roles: ["VAULT", "DISTRIBUTION", "PICKUP"] },
  { code: "FP-WY-01", name: "Four Peaks Wyoming", stateCode: "WY", roles: ["VAULT", "DISTRIBUTION", "PICKUP"] },
  { code: "FP-FL-01", name: "Four Peaks Florida", stateCode: "FL", roles: ["VAULT", "DISTRIBUTION", "PICKUP"] },
  { code: "FP-GA-01", name: "Four Peaks Georgia", stateCode: "GA", roles: ["VAULT", "DISTRIBUTION", "PICKUP"] },
  { code: "FP-CA-01", name: "Four Peaks California", stateCode: "CA", roles: ["VAULT", "DISTRIBUTION", "PICKUP"] },
] as const;

export async function ensureWarehouseNetwork(): Promise<void> {
  const db = getD1();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS warehouses (
      code TEXT PRIMARY KEY NOT NULL,
      merchant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      state_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  for (const warehouse of NETWORK_WAREHOUSES) {
    await db.prepare(`
      INSERT INTO warehouses (code, merchant_id, name, state_code, status)
      VALUES (?, 'mrc_0001', ?, ?, 'ACTIVE')
      ON CONFLICT(code) DO UPDATE SET
        name = excluded.name,
        state_code = excluded.state_code,
        status = 'ACTIVE'
    `).bind(warehouse.code, warehouse.name, warehouse.stateCode).run();
  }
}

export async function listWarehouseNetwork() {
  await ensureWarehouseNetwork();
  const rows = await getD1().prepare(`
    SELECT code, name, state_code AS stateCode, status
    FROM warehouses
    WHERE merchant_id = 'mrc_0001' AND status = 'ACTIVE'
    ORDER BY state_code
  `).all<{ code: string; name: string; stateCode: string; status: string }>();
  return rows.results ?? [];
}
