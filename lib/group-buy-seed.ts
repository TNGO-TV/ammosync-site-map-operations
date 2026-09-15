import { getD1 } from "@/db";

const CAMPAIGN_ID = "gbc-consumer-federal-ae9ap";

export async function ensureConsumerGroupBuyCampaign(): Promise<void> {
  const db = getD1();
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.batch([
      db.prepare(`
        INSERT OR IGNORE INTO group_buy_campaigns (
          id, audience, title, status, opening_threshold_boxes,
          minimum_commitment_boxes, commitment_increment_boxes, maximum_commitment_boxes,
          opens_at, closes_at, runtime_mode, offer_id, product_id, merchant_id
        ) VALUES (?, 'CONSUMER', ?, 'OPEN', 8, 4, 4, 40, ?, ?, 'DEMO', ?, ?, 'mrc_0001')
      `).bind(
        CAMPAIGN_ID,
        "Federal AE9AP community buy",
        now - 60,
        now + 14 * 24 * 60 * 60,
        "offer-consumer-federal-ae9ap",
        "federal-ae9ap",
      ),
      db.prepare(`
        INSERT OR IGNORE INTO group_buy_tiers (
          campaign_id, sequence, threshold_boxes, price_per_box_cents
        ) VALUES (?, 1, 8, 1380)
      `).bind(CAMPAIGN_ID),
    ]);
  } catch {
    // First signed-in write still applying campaign tables.
  }
}
