import { getD1 } from "@/db";

/** One-time: remove the old 24+30 demo portfolio so Vault is only purchased lots. */
export async function stripDemoOpeningLots(memberId: string): Promise<void> {
  const db = getD1();
  try {
    const demo = await db.prepare(
      "SELECT member_id FROM demo_accounts WHERE member_id = ? LIMIT 1",
    ).bind(memberId).first();
    if (!demo) return;
  } catch {
    return;
  }

  try {
    await db.batch([
      db.prepare(`
        UPDATE custody_positions
        SET sealed_boxes = MAX(0, sealed_boxes - 24),
          total_cost_cents = MAX(0, total_cost_cents - 33672),
          updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND product_id = 'federal-ae9ap'
      `).bind(memberId),
      db.prepare(`
        UPDATE custody_positions
        SET sealed_boxes = MAX(0, sealed_boxes - 30),
          total_cost_cents = MAX(0, total_cost_cents - 31800),
          updated_at = CURRENT_TIMESTAMP
        WHERE member_id = ? AND product_id = 'winchester-q3131a'
      `).bind(memberId),
      db.prepare(`
        DELETE FROM custody_positions
        WHERE member_id = ? AND sealed_boxes <= 0
      `).bind(memberId),
      db.prepare(`
        DELETE FROM custody_movements
        WHERE member_id = ? AND movement_type = 'OPENING_BALANCE'
      `).bind(memberId),
      db.prepare("DELETE FROM demo_accounts WHERE member_id = ?").bind(memberId),
    ]);
  } catch {
    // Book may already be clean.
  }
}
