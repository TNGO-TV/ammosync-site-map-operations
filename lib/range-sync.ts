import { getD1 } from "@/db";
import { ReviewHttpError } from "./review";

export type RangeDay = {
  id: string;
  memberId: string;
  productId: string;
  boxes: number;
  rangeDate: string;
  handoff: "RANGE_ISSUE" | "DELIVER";
  status: "BOOKED";
  createdAt: string;
};

async function ensureRangeDays() {
  await getD1().prepare(`
    CREATE TABLE IF NOT EXISTS range_days (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      boxes INTEGER NOT NULL,
      range_date TEXT NOT NULL,
      handoff TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'BOOKED',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

export async function listRangeDays(memberId: string): Promise<RangeDay[]> {
  await ensureRangeDays();
  const rows = await getD1().prepare(`
    SELECT id, member_id AS memberId, product_id AS productId, boxes,
      range_date AS rangeDate, handoff, status, created_at AS createdAt
    FROM range_days WHERE member_id = ? ORDER BY range_date DESC LIMIT 50
  `).bind(memberId).all<RangeDay>();
  return rows.results ?? [];
}

export async function bookRangeDay(input: {
  memberId: string;
  productId: string;
  boxes: number;
  rangeDate: string;
  handoff: "RANGE_ISSUE" | "DELIVER";
}): Promise<RangeDay> {
  await ensureRangeDays();
  if (input.boxes < 1 || input.boxes > 50) {
    throw new ReviewHttpError(400, "INVALID_QUANTITY", "Book 1 to 50 boxes from your vault.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.rangeDate)) {
    throw new ReviewHttpError(400, "INVALID_DATE", "Use a calendar date.");
  }
  const id = crypto.randomUUID();
  await getD1().prepare(`
    INSERT INTO range_days (id, member_id, product_id, boxes, range_date, handoff, status)
    VALUES (?, ?, ?, ?, ?, ?, 'BOOKED')
  `).bind(id, input.memberId, input.productId, input.boxes, input.rangeDate, input.handoff).run();
  return {
    id,
    memberId: input.memberId,
    productId: input.productId,
    boxes: input.boxes,
    rangeDate: input.rangeDate,
    handoff: input.handoff,
    status: "BOOKED",
    createdAt: new Date().toISOString(),
  };
}
