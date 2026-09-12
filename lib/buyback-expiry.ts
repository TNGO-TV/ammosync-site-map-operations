import { WAREHOUSE_CODE } from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";

type ExpirableBuyback = {
  id: string;
  memberId: string;
  productId: string;
  quantity: number;
  status: string;
  offerExpiresAt: number | null;
  manufacturer: string;
  mpn: string;
};

export async function expireBuybackOffer(
  db: D1Database,
  buybackId: string,
  options: { requestId?: string; now?: number } = {},
): Promise<boolean> {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const buyback = await db.prepare(`
    SELECT b.id, b.member_id AS memberId, b.product_id AS productId,
      b.quantity, b.status, b.offer_expires_at AS offerExpiresAt,
      p.manufacturer, p.mpn
    FROM buyback_requests b
    JOIN products p ON p.id = b.product_id
    WHERE b.id = ? AND b.status IN ('OFFERED', 'EXPIRED')
    LIMIT 1
  `).bind(buybackId).first<ExpirableBuyback>();
  if (!buyback) return false;
  if (buyback.status === "OFFERED" && Number(buyback.offerExpiresAt ?? 0) > now) return false;

  const existingRelease = await db.prepare(`
    SELECT id FROM custody_lot_transfers
    WHERE correlation_type = 'BUYBACK_RELEASE' AND correlation_id = ?
      AND dedupe_key LIKE ?
    LIMIT 1
  `).bind(buybackId, `buyback:${buybackId}:expire-release:%`).first();
  if (buyback.status === "EXPIRED" && existingRelease) return true;

  const reservation = await db.prepare(`
    SELECT EXISTS (
      SELECT 1 FROM custody_lot_transfers
      WHERE correlation_type = 'BUYBACK_RESERVE' AND correlation_id = ?
    ) AS present
  `).bind(buybackId).first<{ present: number }>();
  if (Number(reservation?.present ?? 0) === 0) {
    await db.batch([
      db.prepare(`
        UPDATE buyback_requests
        SET status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'OFFERED'
          AND COALESCE(offer_expires_at, 0) <= ?
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_transfers
            WHERE correlation_type = 'BUYBACK_RESERVE' AND correlation_id = ?
          )
      `).bind(buybackId, now, buybackId),
      db.prepare(`
        INSERT OR IGNORE INTO activity_events (
          id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
        )
        SELECT ?, member_id, ?, 'BUYBACK', ?,
          'Firm offer expired · legacy request closed', 'buyback', id
        FROM buyback_requests
        WHERE id = ? AND status = 'EXPIRED'
          AND NOT EXISTS (
            SELECT 1 FROM custody_lot_transfers
            WHERE correlation_type = 'BUYBACK_RESERVE' AND correlation_id = ?
          )
      `).bind(
        `buyback-expired-${buybackId}`,
        `buyback-expired:${buybackId}`,
        `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
        buybackId,
        buybackId,
      ),
    ]);
    const legacyExpired = await db.prepare("SELECT status FROM buyback_requests WHERE id = ? LIMIT 1")
      .bind(buybackId).first<{ status: string }>();
    if (legacyExpired?.status === "EXPIRED") return true;
    // A concurrent upgrade reservation won the race. Continue through the
    // normal release path so those exact lots cannot be stranded.
  }

  const memberAccount = {
    id: custodyAccountId.memberAvailable(buyback.memberId),
    accountType: "MEMBER_AVAILABLE" as const,
    warehouseCode: WAREHOUSE_CODE,
    memberId: buyback.memberId,
  };
  const expiryGuard = { table: "buyback_requests" as const, id: buybackId, status: "EXPIRED" };
  const requestId = options.requestId ?? `buyback-expire:${buybackId}`;
  const lotTransfer = await prepareLotTransferStatements({
    db,
    fromAccountId: custodyAccountId.buybackReserved(buybackId),
    toAccountId: memberAccount.id,
    productId: buyback.productId,
    quantity: Number(buyback.quantity),
    receivedCost: "PRESERVE",
    correlationType: "BUYBACK_RELEASE",
    correlationId: buybackId,
    dedupePrefix: `buyback:${buybackId}:expire-release`,
    requestId,
    guard: expiryGuard,
  });
  await db.batch([
    db.prepare(`
      UPDATE buyback_requests
      SET status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'OFFERED' AND COALESCE(offer_expires_at, 0) <= ?
    `).bind(buybackId, now),
    custodyAccountStatement(db, memberAccount, expiryGuard),
    ...lotTransfer.statements,
    db.prepare(`
      INSERT OR IGNORE INTO activity_events (
        id, member_id, dedupe_key, category, detail, state, entity_type, entity_id
      )
      SELECT ?, member_id, ?, 'BUYBACK', ?,
        'Firm offer expired · quantity released', 'buyback', id
      FROM buyback_requests
      WHERE id = ? AND status = 'EXPIRED'
    `).bind(
      `buyback-expired-${buybackId}`,
      `buyback-expired:${buybackId}`,
      `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
      buybackId,
    ),
  ]);
  const expired = await db.prepare("SELECT status FROM buyback_requests WHERE id = ? LIMIT 1")
    .bind(buybackId).first<{ status: string }>();
  return expired?.status === "EXPIRED";
}

export async function expireDueBuybackOffers(
  db: D1Database,
  options: { memberId?: string; limit?: number; now?: number } = {},
): Promise<number> {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 100)));
  const result = options.memberId
    ? await db.prepare(`
        SELECT id FROM buyback_requests
        WHERE member_id = ? AND status = 'OFFERED' AND COALESCE(offer_expires_at, 0) <= ?
        ORDER BY offer_expires_at ASC, id ASC LIMIT ?
      `).bind(options.memberId, now, limit).all<{ id: string }>()
    : await db.prepare(`
        SELECT id FROM buyback_requests
        WHERE status = 'OFFERED' AND COALESCE(offer_expires_at, 0) <= ?
        ORDER BY offer_expires_at ASC, id ASC LIMIT ?
      `).bind(now, limit).all<{ id: string }>();
  let expiredCount = 0;
  for (const row of result.results ?? []) {
    if (await expireBuybackOffer(db, row.id, { now })) expiredCount += 1;
  }
  return expiredCount;
}
