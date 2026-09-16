import { getD1 } from "@/db";
import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import { NETWORK_WAREHOUSES, ensureWarehouseNetwork } from "@/lib/warehouse-network";

/** Per-hub on-hand. Separate from inventory_balances so Place order keeps allocating from the AZ locker. */

export type HubBalance = {
  productId: string;
  mpn: string;
  warehouseCode: string;
  state: string;
  boxes: number;
  source: "CATALOG_DISPLAY";
};

type ShelfProduct = (typeof BUY_SHELF_SEED)[number];

export async function ensureHubInventory(): Promise<void> {
  await ensureWarehouseNetwork();
  const db = getD1();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS inventory_hub_balances (
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL,
      merchant_id TEXT NOT NULL DEFAULT 'mrc_0001',
      available_boxes INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'CATALOG_DISPLAY',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (product_id, warehouse_code)
    )
  `).run();

  const inserts = BUY_SHELF_SEED.flatMap((product) =>
    product.warehouses.map((site) =>
      db.prepare(`
        INSERT OR IGNORE INTO inventory_hub_balances (
          product_id, warehouse_code, merchant_id, available_boxes, source
        ) VALUES (?, ?, 'mrc_0001', ?, 'CATALOG_DISPLAY')
      `).bind(product.id, site.code, site.boxes),
    ),
  );
  if (inserts.length) await db.batch(inserts);
}

export async function listHubInventory(): Promise<{
  warehouses: Array<{ code: string; name: string; stateCode: string; status: string }>;
  hubBalances: HubBalance[];
  allocationWarehouse: "FP-AZ-01";
  hubBalancesAreCatalogDisplay: true;
  note: string;
}> {
  await ensureHubInventory();
  const db = getD1();
  const rows = await db.prepare(`
    SELECT product_id AS productId, warehouse_code AS warehouseCode, available_boxes AS boxes
    FROM inventory_hub_balances
    WHERE merchant_id = 'mrc_0001'
    ORDER BY product_id, warehouse_code
  `).all<{ productId: string; warehouseCode: string; boxes: number }>();

  const catalogById = new Map<string, ShelfProduct>(
    BUY_SHELF_SEED.map((product) => [product.id, product]),
  );
  const warehouseByCode = new Map<string, (typeof NETWORK_WAREHOUSES)[number]>(
    NETWORK_WAREHOUSES.map((site) => [site.code, site]),
  );
  const hubBalances: HubBalance[] = (rows.results ?? []).map((row) => ({
    productId: row.productId,
    mpn: catalogById.get(row.productId)?.mpn ?? row.productId,
    warehouseCode: row.warehouseCode,
    state: warehouseByCode.get(row.warehouseCode)?.stateCode ?? "",
    boxes: Number(row.boxes),
    source: "CATALOG_DISPLAY",
  }));

  const warehouses = NETWORK_WAREHOUSES.map((site) => ({
    code: site.code,
    name: site.name,
    stateCode: site.stateCode,
    status: "ACTIVE",
  }));

  return {
    warehouses,
    hubBalances,
    allocationWarehouse: "FP-AZ-01",
    hubBalancesAreCatalogDisplay: true,
    note: "Hub map is catalog display. Place order still allocates from FP-AZ-01.",
  };
}
