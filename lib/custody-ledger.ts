import { getD1 } from "@/db";
import { MERCHANT_ID, WAREHOUSE_CODE } from "@/lib/commerce";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { ReviewHttpError } from "@/lib/review";
import { ensureDemoVerifiedMerchantLotsInDb } from "@/lib/demo-verified-lot-upgrade";

const DEMO_LOT_FIXTURE_STAGED_VERSION = "commerce-fixture-v2-lots";
export const DEMO_LOT_FIXTURE_VERSION = "commerce-fixture-v3-complete";

export type CustodyAccountType =
  | "EXTERNAL"
  | "MERCHANT_AVAILABLE"
  | "MEMBER_AVAILABLE"
  | "PICKUP_RESERVED"
  | "ORDER_ESCROW"
  | "EXCHANGE_RESERVED"
  | "EXCHANGE_TRADE_ESCROW"
  | "BUYBACK_RESERVED"
  | "BUYBACK_QUARANTINE"
  | "DEALER_CONSIGNMENT";

export type CustodyCorrelationType =
  | "DEMO_SEED"
  | "ORDER_ESCROW"
  | "ORDER_STORAGE"
  | "ORDER_PICKUP"
  | "EXCHANGE_RESERVE"
  | "EXCHANGE_TRADE_ESCROW"
  | "EXCHANGE_TRADE"
  | "EXCHANGE_CANCEL"
  | "BUYBACK_RESERVE"
  | "BUYBACK_CANCEL"
  | "BUYBACK_RELEASE"
  | "BUYBACK_QUARANTINE"
  | "CONSIGNMENT_RECEIPT"
  | "ADJUSTMENT"
  | "REVERSAL";

export type CustodyAccountSpec = {
  id: string;
  accountType: CustodyAccountType;
  warehouseCode: string;
  merchantId?: string | null;
  memberId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
};

export type CustodyMutationGuard =
  | {
      table: "exchange_listings" | "exchange_trades" | "buyback_requests";
      id: string;
      status?: string;
    }
  | {
      table: "order_allocations" | "buyback_action_requests" | "buyback_settlements" | "exchange_trade_sandbox_actions";
      id: string;
      status?: never;
    };

type LotBalanceRow = {
  lotId: string;
  sealedBoxes: number;
  costBasisCents: number;
  effectiveVerificationStatus: "VERIFIED" | "QUARANTINED" | "LEGACY_UNVERIFIED" | "REJECTED";
  receivedAt: number;
};

type PlannedLotTransfer = {
  lotId: string;
  quantity: number;
  releasedCostCents: number;
  receivedCostCents: number;
};

export const custodyAccountId = {
  external: (warehouseCode = WAREHOUSE_CODE) => `custody:external:${warehouseCode}`,
  merchantAvailable: (merchantId = MERCHANT_ID, warehouseCode = WAREHOUSE_CODE) => `custody:merchant:${merchantId}:${warehouseCode}`,
  memberAvailable: (memberId: string, warehouseCode = WAREHOUSE_CODE) => `custody:member:${memberId}:${warehouseCode}`,
  pickupReserved: (orderId: string, warehouseCode = WAREHOUSE_CODE) => `custody:pickup:${orderId}:${warehouseCode}`,
  orderEscrow: (orderId: string, warehouseCode = WAREHOUSE_CODE) => `custody:order-escrow:${orderId}:${warehouseCode}`,
  exchangeReserved: (listingId: string, warehouseCode = WAREHOUSE_CODE) => `custody:exchange:${listingId}:${warehouseCode}`,
  exchangeTradeEscrow: (tradeId: string, warehouseCode = WAREHOUSE_CODE) => `custody:exchange-trade-escrow:${tradeId}:${warehouseCode}`,
  buybackReserved: (buybackId: string, warehouseCode = WAREHOUSE_CODE) => `custody:buyback:${buybackId}:${warehouseCode}`,
  buybackQuarantine: (buybackId: string, warehouseCode = WAREHOUSE_CODE) => `custody:quarantine:${buybackId}:${warehouseCode}`,
  dealerConsignment: (consignmentId: string, warehouseCode = WAREHOUSE_CODE) => `custody:dealer:${consignmentId}:${warehouseCode}`,
};

export function custodyAccountStatement(
  db: D1Database,
  account: CustodyAccountSpec,
  guard?: CustodyMutationGuard,
) {
  const guardSql = guard
    ? `WHERE EXISTS (SELECT 1 FROM ${guard.table} WHERE id = ?${guard.status ? " AND status = ?" : ""})`
    : "";
  const statement = db.prepare(`
    INSERT OR IGNORE INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id, member_id, entity_type, entity_id
    ) SELECT ?, ?, ?, ?, ?, ?, ?
    ${guardSql}
  `);
  const values = [
    account.id,
    account.accountType,
    account.warehouseCode,
    account.merchantId ?? null,
    account.memberId ?? null,
    account.entityType ?? null,
    account.entityId ?? null,
  ];
  return guard
    ? statement.bind(...values, guard.id, ...(guard.status ? [guard.status] : []))
    : statement.bind(...values);
}

export async function prepareLotTransferStatements(input: {
  db: D1Database;
  fromAccountId: string;
  toAccountId: string;
  productId: string;
  quantity: number;
  receivedCost: "PRESERVE" | number;
  correlationType: CustodyCorrelationType;
  correlationId: string;
  dedupePrefix: string;
  requestId: string;
  actorMemberId?: string | null;
  guard?: CustodyMutationGuard;
  sourceStatusPolicy?: "AVAILABLE" | "QUARANTINE_DESTINATION";
  verifiedOnly?: boolean;
}) {
  const allocations = await planLotTransfers(input);
  const occurredAt = Math.floor(Date.now() / 1000);
  const statements = await Promise.all(allocations.map(async (allocation, index) => {
    const evidenceSha256 = await sha256(JSON.stringify({
      correlationId: input.correlationId,
      correlationType: input.correlationType,
      fromAccountId: input.fromAccountId,
      lotId: allocation.lotId,
      quantity: allocation.quantity,
      receivedCostCents: allocation.receivedCostCents,
      releasedCostCents: allocation.releasedCostCents,
      requestId: input.requestId,
      toAccountId: input.toAccountId,
    }));
    const guardSql = input.guard
      ? `WHERE EXISTS (SELECT 1 FROM ${input.guard.table} WHERE id = ?${input.guard.status ? " AND status = ?" : ""})`
      : "";
    const statement = input.db.prepare(`
      INSERT INTO custody_lot_transfers (
        id, dedupe_key, lot_id, from_account_id, to_account_id,
        quantity, released_cost_cents, received_cost_cents,
        correlation_type, correlation_id, request_id, actor_member_id,
        evidence_sha256, occurred_at
      ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      ${guardSql}
    `);
    const values = [
      crypto.randomUUID(),
      `${input.dedupePrefix}:${allocation.lotId}:${index}`,
      allocation.lotId,
      input.fromAccountId,
      input.toAccountId,
      allocation.quantity,
      allocation.releasedCostCents,
      allocation.receivedCostCents,
      input.correlationType,
      input.correlationId,
      input.requestId,
      input.actorMemberId ?? null,
      evidenceSha256,
      occurredAt,
    ];
    return input.guard
      ? statement.bind(...values, input.guard.id, ...(input.guard.status ? [input.guard.status] : []))
      : statement.bind(...values);
  }));
  return { allocations, statements };
}

export async function requireLotCoverage(input: {
  db: D1Database;
  accountId: string;
  productId: string;
  quantity: number;
}): Promise<void> {
  await planLotTransfers({
    db: input.db,
    fromAccountId: input.accountId,
    productId: input.productId,
    quantity: input.quantity,
    receivedCost: "PRESERVE",
  });
}

export async function getLotBackedAvailableBoxes(input: {
  db: D1Database;
  accountId: string;
  productId: string;
}): Promise<number> {
  const requireVerified = resolveRuntimeMode(getServerEnvironment()) !== "DEMO";
  const row = await input.db.prepare(`
    SELECT COALESCE(SUM(balance.sealed_boxes), 0) AS sealedBoxes
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND lot.product_id = ? AND balance.sealed_boxes > 0
      AND COALESCE((
        SELECT event.verification_status
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) ${requireVerified ? "= 'VERIFIED'" : "IN ('VERIFIED', 'LEGACY_UNVERIFIED')"}
  `).bind(input.accountId, input.productId).first<{ sealedBoxes: number }>();
  return Number(row?.sealedBoxes ?? 0);
}

async function getAccountProductBoxes(
  db: D1Database,
  accountId: string,
  productId: string,
): Promise<number> {
  const row = await db.prepare(`
    SELECT COALESCE(SUM(balance.sealed_boxes), 0) AS sealedBoxes
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND lot.product_id = ?
  `).bind(accountId, productId).first<{ sealedBoxes: number }>();
  return Number(row?.sealedBoxes ?? 0);
}

async function planLotTransfers(input: {
  db: D1Database;
  fromAccountId: string;
  productId: string;
  quantity: number;
  receivedCost: "PRESERVE" | number;
  sourceStatusPolicy?: "AVAILABLE" | "QUARANTINE_DESTINATION";
  verifiedOnly?: boolean;
}): Promise<PlannedLotTransfer[]> {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new ReviewHttpError(400, "INVALID_LOT_QUANTITY", "Custody transfers require a positive whole-box quantity.");
  }
  if (input.receivedCost !== "PRESERVE" && (!Number.isInteger(input.receivedCost) || input.receivedCost < 0)) {
    throw new ReviewHttpError(400, "INVALID_LOT_COST", "Custody transfers require a non-negative whole-cent cost basis.");
  }
  const requireVerified = input.verifiedOnly === true
    || resolveRuntimeMode(getServerEnvironment()) !== "DEMO";
  const balances = await input.db.prepare(`
    SELECT balance.lot_id AS lotId, balance.sealed_boxes AS sealedBoxes,
      balance.cost_basis_cents AS costBasisCents,
      COALESCE((
        SELECT event.verification_status
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) AS effectiveVerificationStatus,
      lot.received_at AS receivedAt
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND lot.product_id = ?
      AND balance.sealed_boxes > 0
    ORDER BY lot.received_at ASC, lot.id ASC
  `).bind(input.fromAccountId, input.productId).all<LotBalanceRow>();

  const eligibleStatuses = input.sourceStatusPolicy === "QUARANTINE_DESTINATION"
    ? (requireVerified
        ? ["VERIFIED", "QUARANTINED", "REJECTED"]
        : ["VERIFIED", "QUARANTINED", "LEGACY_UNVERIFIED", "REJECTED"])
    : (requireVerified ? ["VERIFIED"] : ["VERIFIED", "LEGACY_UNVERIFIED"]);
  const eligibleBalances = (balances.results ?? []).filter((balance) =>
    eligibleStatuses.includes(balance.effectiveVerificationStatus));
  const available = eligibleBalances.reduce((sum, balance) => sum + Number(balance.sealedBoxes), 0);
  if (available < input.quantity) {
    throw new ReviewHttpError(
      409,
      input.sourceStatusPolicy === "QUARANTINE_DESTINATION"
        ? "QUARANTINE_LOT_COVERAGE_REQUIRED"
        : (requireVerified ? "VERIFIED_LOT_COVERAGE_REQUIRED" : "LOT_COVERAGE_REQUIRED"),
      input.sourceStatusPolicy === "QUARANTINE_DESTINATION"
        ? "The requested quantity is not fully backed by exact-lot custody eligible for quarantine."
        : (requireVerified
            ? "The requested quantity is not fully backed by verified exact-lot custody."
            : "The requested quantity is not fully backed by the Demo lot ledger."),
    );
  }

  let remaining = input.quantity;
  const planned = eligibleBalances.flatMap((balance) => {
    if (remaining <= 0) return [];
    const balanceQuantity = Number(balance.sealedBoxes);
    const quantity = Math.min(remaining, balanceQuantity);
    const balanceCost = Number(balance.costBasisCents);
    const releasedCostCents = quantity === balanceQuantity
      ? balanceCost
      : Math.min(balanceCost, Math.round(balanceCost * quantity / balanceQuantity));
    remaining -= quantity;
    return [{
      lotId: balance.lotId,
      quantity,
      releasedCostCents,
      receivedCostCents: releasedCostCents,
    }];
  });
  if (input.receivedCost !== "PRESERVE") {
    const receivedCosts = allocateIntegerByQuantity(input.receivedCost, planned.map((item) => item.quantity));
    planned.forEach((item, index) => { item.receivedCostCents = receivedCosts[index]; });
  }
  return planned;
}

export async function ensureDemoLotFoundation(memberId: string): Promise<void> {
  if (resolveRuntimeMode(getServerEnvironment()) !== "DEMO") {
    throw new ReviewHttpError(503, "DEMO_FIXTURE_BLOCKED", "Demo lot fixtures cannot be created outside Demo mode.");
  }
  const db = getD1();
  const demoAccount = await db.prepare(`
    SELECT fixture_version AS fixtureVersion
    FROM demo_accounts WHERE member_id = ? LIMIT 1
  `).bind(memberId).first<{ fixtureVersion: string }>();
  if (demoAccount?.fixtureVersion === DEMO_LOT_FIXTURE_VERSION) return;
  const needsLegacyPositionSnapshot = demoAccount?.fixtureVersion !== DEMO_LOT_FIXTURE_STAGED_VERSION;
  const [inventory, positions] = await Promise.all([
    needsLegacyPositionSnapshot
      ? db.prepare(`
          SELECT ib.product_id AS productId, ib.available_boxes AS sealedBoxes,
            ib.warehouse_code AS warehouseCode, p.pack_size AS roundsPerBox,
            p.mpn
          FROM inventory_balances ib JOIN products p ON p.id = ib.product_id
          WHERE ib.merchant_id = ? AND ib.available_boxes > 0
          ORDER BY ib.product_id
        `).bind(MERCHANT_ID).all<{
          productId: string; sealedBoxes: number; warehouseCode: string;
          roundsPerBox: number; mpn: string;
        }>()
      : Promise.resolve({ results: [] as Array<{
          productId: string; sealedBoxes: number; warehouseCode: string;
          roundsPerBox: number; mpn: string;
        }> }),
    needsLegacyPositionSnapshot
      ? db.prepare(`
          SELECT cp.product_id AS productId, cp.sealed_boxes AS sealedBoxes,
            cp.total_cost_cents AS totalCostCents, p.pack_size AS roundsPerBox, p.mpn
          FROM custody_positions cp JOIN products p ON p.id = cp.product_id
          WHERE cp.member_id = ? AND cp.sealed_boxes > 0
          ORDER BY cp.product_id
        `).bind(memberId).all<{
          productId: string; sealedBoxes: number; totalCostCents: number;
          roundsPerBox: number; mpn: string;
        }>()
      : Promise.resolve({ results: [] as Array<{
          productId: string; sealedBoxes: number; totalCostCents: number;
          roundsPerBox: number; mpn: string;
        }> }),
  ]);
  const externalId = custodyAccountId.external();
  const merchantId = custodyAccountId.merchantAvailable();
  const memberAccountId = custodyAccountId.memberAvailable(memberId);
  const statements: D1PreparedStatement[] = [
    custodyAccountStatement(db, { id: externalId, accountType: "EXTERNAL", warehouseCode: WAREHOUSE_CODE }),
    custodyAccountStatement(db, { id: merchantId, accountType: "MERCHANT_AVAILABLE", warehouseCode: WAREHOUSE_CODE, merchantId: MERCHANT_ID }),
    custodyAccountStatement(db, { id: memberAccountId, accountType: "MEMBER_AVAILABLE", warehouseCode: WAREHOUSE_CODE, memberId }),
  ];
  const occurredAt = Math.floor(Date.now() / 1000);

  for (const row of inventory.results ?? []) {
    const rowExternalId = custodyAccountId.external(row.warehouseCode);
    const rowMerchantId = custodyAccountId.merchantAvailable(MERCHANT_ID, row.warehouseCode);
    const lotId = `lot:demo:merchant:${row.productId}`;
    statements.push(
      custodyAccountStatement(db, {
        id: rowExternalId,
        accountType: "EXTERNAL",
        warehouseCode: row.warehouseCode,
      }),
      custodyAccountStatement(db, {
        id: rowMerchantId,
        accountType: "MERCHANT_AVAILABLE",
        warehouseCode: row.warehouseCode,
        merchantId: MERCHANT_ID,
      }),
      db.prepare(`
        INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, declared_boxes,
          rounds_per_box, received_at
        ) VALUES (?, ?, ?, ?, 'LEGACY_UNVERIFIED', ?, 'LEGACY_UNVERIFIED', ?, ?, ?)
      `).bind(
        lotId,
        row.productId,
        row.warehouseCode,
        `LEGACY-${row.mpn}-DEMO-STOCK`,
        `demo-stock-v2:${row.productId}`,
        Number(row.sealedBoxes),
        Number(row.roundsPerBox),
        occurredAt,
      ),
      await openingTransferStatement(db, {
        lotId,
        fromAccountId: rowExternalId,
        toAccountId: rowMerchantId,
        quantity: Number(row.sealedBoxes),
        receivedCostCents: 0,
        dedupeKey: `demo-lot-stock:${row.productId}:v2`,
        correlationId: row.productId,
        requestId: "demo-lot-stock-v2",
        occurredAt,
      }),
    );
  }
  for (const row of positions.results ?? []) {
    const lotId = `lot:demo:member-v21:${memberId}:${row.productId}`;
    statements.push(
      db.prepare(`
        INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, evidence_sha256, declared_boxes,
          rounds_per_box, received_at
        ) VALUES (?, ?, ?, ?, 'SUPPLIER_RECEIPT', ?, 'VERIFIED', ?, ?, ?, ?)
      `).bind(
        lotId,
        row.productId,
        WAREHOUSE_CODE,
        `DEMO-VERIFIED-${row.mpn}-${memberId}`.slice(0, 120),
        `demo-member-v21:${memberId}:${row.productId}`,
        "d4f41a2d4c15ee206ff4a43f21042deeca48c3709440671c8517b61c853acf21",
        Number(row.sealedBoxes),
        Number(row.roundsPerBox),
        occurredAt,
      ),
      await openingTransferStatement(db, {
        lotId,
        fromAccountId: externalId,
        toAccountId: memberAccountId,
        quantity: Number(row.sealedBoxes),
        receivedCostCents: Number(row.totalCostCents),
        dedupeKey: `demo-lot-member:${memberId}:${row.productId}:v21`,
        correlationId: memberId,
        requestId: "demo-lot-member-v21",
        occurredAt,
      }),
    );
  }
  statements.push(db.prepare(`
    UPDATE demo_accounts SET fixture_version = 'commerce-fixture-v2-lots'
    WHERE member_id = ?
  `).bind(memberId));
  await db.batch(statements);
  await ensureDemoVerifiedMerchantLotsInDb(db, {
    merchantId: MERCHANT_ID,
    accountIds: custodyAccountId,
  });
  await ensureDemoWorkflowBackfill(db, memberId);
  await db.prepare(`
    UPDATE demo_accounts SET fixture_version = ?
    WHERE member_id = ? AND fixture_version = ?
  `).bind(DEMO_LOT_FIXTURE_VERSION, memberId, DEMO_LOT_FIXTURE_STAGED_VERSION).run();
}

export async function ensureDemoDealerConsignmentLot(consignmentId: string): Promise<void> {
  if (resolveRuntimeMode(getServerEnvironment()) !== "DEMO") {
    throw new ReviewHttpError(503, "DEMO_FIXTURE_BLOCKED", "Demo consignment lots cannot be created outside Demo mode.");
  }
  const db = getD1();
  await ensureDemoDealerConsignmentLotInDb(db, consignmentId);
}

async function ensureDemoDealerConsignmentLotInDb(db: D1Database, consignmentId: string): Promise<void> {
  const consignment = await db.prepare(`
    SELECT c.id, c.submitted_by_member_id AS memberId, c.product_id AS productId,
      c.warehouse_code AS warehouseCode,
      CASE
        WHEN c.status = 'SUBMITTED' THEN c.quantity
        WHEN c.status = 'LISTED' AND listing.status IN ('ACTIVE', 'PAUSED')
          THEN listing.quantity_available
        ELSE 0
      END AS quantity,
      c.ask_unit_price_cents AS askUnitPriceCents, p.pack_size AS roundsPerBox,
      p.mpn
    FROM dealer_consignments c
    JOIN products p ON p.id = c.product_id
    LEFT JOIN exchange_listings listing ON listing.source_consignment_id = c.id
    WHERE c.id = ? LIMIT 1
  `).bind(consignmentId).first<{
    id: string;
    memberId: string;
    productId: string;
    warehouseCode: string;
    quantity: number;
    askUnitPriceCents: number;
    roundsPerBox: number;
    mpn: string;
  }>();
  if (!consignment) {
    throw new ReviewHttpError(404, "CONSIGNMENT_NOT_FOUND", "The dealer consignment was not found.");
  }
  if (Number(consignment.quantity) <= 0) return;
  const externalAccountId = custodyAccountId.external(consignment.warehouseCode);
  const dealerAccountId = custodyAccountId.dealerConsignment(consignment.id, consignment.warehouseCode);
  const lotId = `lot:demo:dealer:${consignment.id}`;
  const occurredAt = Math.floor(Date.now() / 1000);
  await db.batch([
    custodyAccountStatement(db, {
      id: externalAccountId,
      accountType: "EXTERNAL",
      warehouseCode: consignment.warehouseCode,
    }),
    custodyAccountStatement(db, {
      id: dealerAccountId,
      accountType: "DEALER_CONSIGNMENT",
      warehouseCode: consignment.warehouseCode,
      memberId: consignment.memberId,
      entityType: "dealer_consignment",
      entityId: consignment.id,
    }),
    db.prepare(`
      INSERT OR IGNORE INTO sealed_inventory_lots (
        id, product_id, warehouse_code, manufacturer_lot_code, source_type,
        source_reference, verification_status, declared_boxes,
        rounds_per_box, received_at
      ) VALUES (?, ?, ?, ?, 'DEALER_CONSIGNMENT', ?, 'LEGACY_UNVERIFIED', ?, ?, ?)
    `).bind(
      lotId,
      consignment.productId,
      consignment.warehouseCode,
      `LEGACY-${consignment.mpn}-${consignment.id}`.slice(0, 120),
      `demo-consignment-v2:${consignment.id}`,
      Number(consignment.quantity),
      Number(consignment.roundsPerBox),
      occurredAt,
    ),
    await openingTransferStatement(db, {
      lotId,
      fromAccountId: externalAccountId,
      toAccountId: dealerAccountId,
      quantity: Number(consignment.quantity),
      receivedCostCents: Number(consignment.quantity) * Number(consignment.askUnitPriceCents),
      dedupeKey: `demo-lot-dealer:${consignment.id}:v2`,
      correlationId: consignment.id,
      requestId: `demo-lot-${consignment.id}`,
      occurredAt,
    }),
  ]);
}

async function ensureDemoWorkflowBackfill(db: D1Database, memberId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const [pickups, listings, buybacks, receipts, dealerListings] = await Promise.all([
    db.prepare(`
      SELECT orders.id, orders.product_id AS productId,
        orders.quantity, orders.amount_cents AS amountCents,
        allocation.warehouse_code AS warehouseCode,
        product.pack_size AS roundsPerBox, product.mpn
      FROM commerce_orders orders
      JOIN order_allocations allocation ON allocation.order_id = orders.id
      JOIN products product ON product.id = orders.product_id
      WHERE orders.member_id = ? AND orders.status = 'PICKUP_RESERVED'
        AND orders.fulfillment = 'PICKUP'
        AND allocation.allocation_type = 'PICKUP'
        AND allocation.state = 'RESERVED'
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers transfer
          WHERE (transfer.correlation_type = 'ORDER_PICKUP'
              AND transfer.correlation_id = orders.id)
            OR transfer.dedupe_key = 'demo-backfill:pickup:' || orders.id || ':v2'
        )
      ORDER BY orders.created_at, orders.id
    `).bind(memberId).all<{
      id: string;
      productId: string;
      quantity: number;
      amountCents: number;
      warehouseCode: string;
      roundsPerBox: number;
      mpn: string;
    }>(),
    db.prepare(`
      SELECT listing.id, listing.product_id AS productId,
        listing.warehouse_code AS warehouseCode,
        listing.quantity_available AS quantity, listing.status
      FROM exchange_listings listing
      WHERE listing.seller_member_id = ?
        AND listing.status IN ('ACTIVE', 'PAUSED')
        AND listing.quantity_available > 0
      ORDER BY listing.created_at, listing.id
    `).bind(memberId).all<{
      id: string;
      productId: string;
      warehouseCode: string;
      quantity: number;
      status: string;
    }>(),
    db.prepare(`
      SELECT buyback.id, buyback.product_id AS productId,
        buyback.quantity, buyback.status
      FROM buyback_requests buyback
      WHERE buyback.member_id = ?
        AND (
          buyback.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
          OR (buyback.status = 'OFFERED' AND buyback.offer_expires_at > ?)
        )
      ORDER BY buyback.created_at, buyback.id
    `).bind(memberId, now).all<{
      id: string;
      productId: string;
      quantity: number;
      status: string;
    }>(),
    db.prepare(`
      SELECT receipt.id, receipt.buyback_id AS buybackId,
        receipt.product_id AS productId, receipt.quantity,
        receipt.warehouse_code AS warehouseCode, receipt.state,
        buyback.member_id AS memberId, product.pack_size AS roundsPerBox,
        product.mpn,
        COALESCE(settlement.amount_cents, buyback.offer_total_cents, 0) AS receivedCostCents
      FROM buyback_receipts receipt
      JOIN buyback_requests buyback ON buyback.id = receipt.buyback_id
      JOIN products product ON product.id = receipt.product_id
      LEFT JOIN buyback_settlements settlement ON settlement.buyback_id = buyback.id
      WHERE buyback.member_id = ? AND receipt.state IN ('QUARANTINE', 'REJECTED')
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers transfer
          WHERE (transfer.correlation_type = 'BUYBACK_QUARANTINE'
              AND transfer.correlation_id = receipt.buyback_id)
            OR transfer.dedupe_key = 'demo-backfill:buyback-receipt:' || receipt.id || ':v2'
        )
      ORDER BY receipt.created_at, receipt.id
    `).bind(memberId).all<{
      id: string;
      buybackId: string;
      productId: string;
      quantity: number;
      warehouseCode: string;
      state: "QUARANTINE" | "REJECTED";
      memberId: string;
      roundsPerBox: number;
      mpn: string;
      receivedCostCents: number;
    }>(),
    db.prepare(`
      SELECT DISTINCT consignment.id
      FROM dealer_consignments consignment
      JOIN exchange_listings listing ON listing.source_consignment_id = consignment.id
      WHERE consignment.status = 'LISTED'
        AND listing.status IN ('ACTIVE', 'PAUSED')
        AND listing.quantity_available > 0
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers transfer
          WHERE transfer.dedupe_key = 'demo-lot-dealer:' || consignment.id || ':v2'
        )
      ORDER BY consignment.id
    `).all<{ id: string }>(),
  ]);

  for (const pickup of pickups.results ?? []) {
    const externalAccountId = custodyAccountId.external(pickup.warehouseCode);
    const reservedAccount = {
      id: custodyAccountId.pickupReserved(pickup.id, pickup.warehouseCode),
      accountType: "PICKUP_RESERVED" as const,
      warehouseCode: pickup.warehouseCode,
      memberId,
      entityType: "order",
      entityId: pickup.id,
    };
    const lotId = `lot:demo:pickup:${pickup.id}`;
    await db.batch([
      custodyAccountStatement(db, {
        id: externalAccountId,
        accountType: "EXTERNAL",
        warehouseCode: pickup.warehouseCode,
      }),
      custodyAccountStatement(db, reservedAccount),
      db.prepare(`
        INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, declared_boxes,
          rounds_per_box, received_at
        ) VALUES (?, ?, ?, ?, 'LEGACY_UNVERIFIED', ?, 'LEGACY_UNVERIFIED', ?, ?, ?)
      `).bind(
        lotId,
        pickup.productId,
        pickup.warehouseCode,
        `LEGACY-${pickup.mpn}-PICKUP-${pickup.id}`.slice(0, 120),
        `demo-pickup-v2:${pickup.id}`,
        Number(pickup.quantity),
        Number(pickup.roundsPerBox),
        now,
      ),
      await openingTransferStatement(db, {
        lotId,
        fromAccountId: externalAccountId,
        toAccountId: reservedAccount.id,
        quantity: Number(pickup.quantity),
        receivedCostCents: Number(pickup.amountCents),
        dedupeKey: `demo-backfill:pickup:${pickup.id}:v2`,
        correlationId: pickup.id,
        requestId: `demo-pickup:${pickup.id}`,
        occurredAt: now,
      }),
    ]);
  }

  for (const listing of listings.results ?? []) {
    const sourceAccountId = custodyAccountId.memberAvailable(memberId, listing.warehouseCode);
    const reservedAccountId = custodyAccountId.exchangeReserved(listing.id, listing.warehouseCode);
    const reservedBoxes = await getAccountProductBoxes(db, reservedAccountId, listing.productId);
    if (reservedBoxes === Number(listing.quantity)) continue;
    if (reservedBoxes !== 0) {
      throw new ReviewHttpError(
        409,
        "LEGACY_RESERVATION_PARTIAL",
        "A legacy Exchange listing has partial exact-lot custody and requires operations reconciliation.",
      );
    }
    const reservedAccount = {
      id: reservedAccountId,
      accountType: "EXCHANGE_RESERVED" as const,
      warehouseCode: listing.warehouseCode,
      memberId,
      entityType: "exchange_listing",
      entityId: listing.id,
    };
    const guard = { table: "exchange_listings" as const, id: listing.id, status: listing.status };
    try {
      const available = await getLotBackedAvailableBoxes({ db, accountId: sourceAccountId, productId: listing.productId });
      if (available < Number(listing.quantity)) {
        throw new ReviewHttpError(
          409,
          "LEGACY_RESERVATION_OVERCOMMITTED",
          "A legacy Exchange listing exceeds available exact-lot custody and requires operations reconciliation.",
        );
      }
      const transfer = await prepareLotTransferStatements({
        db,
        fromAccountId: sourceAccountId,
        toAccountId: reservedAccount.id,
        productId: listing.productId,
        quantity: Number(listing.quantity),
        receivedCost: "PRESERVE",
        correlationType: "EXCHANGE_RESERVE",
        correlationId: listing.id,
        dedupePrefix: `demo-backfill:exchange:${listing.id}`,
        requestId: `demo-backfill:${listing.id}`,
        actorMemberId: memberId,
        guard,
      });
      await db.batch([
        custodyAccountStatement(db, reservedAccount, guard),
        ...transfer.statements,
      ]);
    } catch (error) {
      const racedBoxes = await getAccountProductBoxes(db, reservedAccount.id, listing.productId);
      if (racedBoxes !== Number(listing.quantity)) throw error;
    }
  }

  for (const buyback of buybacks.results ?? []) {
    const sourceAccountId = custodyAccountId.memberAvailable(memberId);
    const reservedAccountId = custodyAccountId.buybackReserved(buyback.id);
    const reservedBoxes = await getAccountProductBoxes(db, reservedAccountId, buyback.productId);
    if (reservedBoxes === Number(buyback.quantity)) continue;
    if (reservedBoxes !== 0) {
      throw new ReviewHttpError(
        409,
        "LEGACY_RESERVATION_PARTIAL",
        "A legacy buyback has partial exact-lot custody and requires operations reconciliation.",
      );
    }
    const reservedAccount = {
      id: reservedAccountId,
      accountType: "BUYBACK_RESERVED" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId,
      entityType: "buyback",
      entityId: buyback.id,
    };
    const guard = { table: "buyback_requests" as const, id: buyback.id, status: buyback.status };
    try {
      const available = await getLotBackedAvailableBoxes({ db, accountId: sourceAccountId, productId: buyback.productId });
      if (available < Number(buyback.quantity)) {
        throw new ReviewHttpError(
          409,
          "LEGACY_RESERVATION_OVERCOMMITTED",
          "A legacy buyback exceeds available exact-lot custody and requires operations reconciliation.",
        );
      }
      const transfer = await prepareLotTransferStatements({
        db,
        fromAccountId: sourceAccountId,
        toAccountId: reservedAccount.id,
        productId: buyback.productId,
        quantity: Number(buyback.quantity),
        receivedCost: "PRESERVE",
        correlationType: "BUYBACK_RESERVE",
        correlationId: buyback.id,
        dedupePrefix: `demo-backfill:buyback:${buyback.id}`,
        requestId: `demo-backfill:${buyback.id}`,
        actorMemberId: memberId,
        guard,
      });
      await db.batch([
        custodyAccountStatement(db, reservedAccount, guard),
        ...transfer.statements,
      ]);
    } catch (error) {
      const racedBoxes = await getAccountProductBoxes(db, reservedAccount.id, buyback.productId);
      if (racedBoxes !== Number(buyback.quantity)) throw error;
    }
  }

  for (const receipt of receipts.results ?? []) {
    const externalAccountId = custodyAccountId.external(receipt.warehouseCode);
    const quarantineAccount = {
      id: custodyAccountId.buybackQuarantine(receipt.buybackId, receipt.warehouseCode),
      accountType: "BUYBACK_QUARANTINE" as const,
      warehouseCode: receipt.warehouseCode,
      memberId: receipt.memberId,
      entityType: "buyback",
      entityId: receipt.buybackId,
    };
    const lotId = `lot:demo:buyback-receipt:${receipt.id}`;
    const verificationStatus = receipt.state === "REJECTED" ? "REJECTED" : "QUARANTINED";
    await db.batch([
      custodyAccountStatement(db, {
        id: externalAccountId,
        accountType: "EXTERNAL",
        warehouseCode: receipt.warehouseCode,
      }),
      custodyAccountStatement(db, quarantineAccount),
      db.prepare(`
        INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, declared_boxes,
          rounds_per_box, received_at
        ) VALUES (?, ?, ?, ?, 'BUYBACK_RECEIPT', ?, ?, ?, ?, ?)
      `).bind(
        lotId,
        receipt.productId,
        receipt.warehouseCode,
        `LEGACY-${receipt.mpn}-BUYBACK-${receipt.id}`.slice(0, 120),
        `demo-buyback-receipt-v2:${receipt.id}`,
        verificationStatus,
        Number(receipt.quantity),
        Number(receipt.roundsPerBox),
        now,
      ),
      await openingTransferStatement(db, {
        lotId,
        fromAccountId: externalAccountId,
        toAccountId: quarantineAccount.id,
        quantity: Number(receipt.quantity),
        receivedCostCents: Number(receipt.receivedCostCents),
        dedupeKey: `demo-backfill:buyback-receipt:${receipt.id}:v2`,
        correlationId: receipt.buybackId,
        requestId: `demo-receipt:${receipt.id}`,
        occurredAt: now,
      }),
    ]);
  }

  for (const consignment of dealerListings.results ?? []) {
    await ensureDemoDealerConsignmentLotInDb(db, consignment.id);
  }
}

async function openingTransferStatement(db: D1Database, input: {
  lotId: string;
  fromAccountId: string;
  toAccountId: string;
  quantity: number;
  receivedCostCents: number;
  dedupeKey: string;
  correlationId: string;
  requestId: string;
  occurredAt: number;
  requiredTransferDedupeKey?: string;
}) {
  const evidenceSha256 = await sha256(JSON.stringify(input));
  return db.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id,
      quantity, released_cost_cents, received_cost_cents,
      correlation_type, correlation_id, request_id,
      evidence_sha256, occurred_at
    )
    SELECT ?, ?, ?, ?, ?, ?, 0, ?, 'DEMO_SEED', ?, ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
    ) AND (
      ? IS NULL OR EXISTS (
        SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
      )
    )
  `).bind(
    crypto.randomUUID(),
    input.dedupeKey,
    input.lotId,
    input.fromAccountId,
    input.toAccountId,
    input.quantity,
    input.receivedCostCents,
    input.correlationId,
    input.requestId,
    evidenceSha256,
    input.occurredAt,
    input.dedupeKey,
    input.requiredTransferDedupeKey ?? null,
    input.requiredTransferDedupeKey ?? null,
  );
}

function allocateIntegerByQuantity(total: number, quantities: number[]): number[] {
  const quantityTotal = quantities.reduce((sum, quantity) => sum + quantity, 0);
  let remaining = total;
  return quantities.map((quantity, index) => {
    if (index === quantities.length - 1) return remaining;
    const allocation = Math.floor(total * quantity / quantityTotal);
    remaining -= allocation;
    return allocation;
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
