import { getD1 } from "@/db";
import { ensureCommerceLockerSafe } from "@/lib/commerce-locker";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";

let readyInIsolate = false;

export async function ensureLockersOnce(): Promise<void> {
  if (readyInIsolate) return;
  const db = getD1();
  try {
    const offer = await db.prepare(
      "SELECT id FROM commerce_offers WHERE id = 'offer-consumer-federal-ae9ap' LIMIT 1",
    ).first();
    if (offer) {
      try {
        await db.prepare("SELECT 1 AS ok FROM commerce_quotes LIMIT 1").first();
      } catch {
        await ensurePlaceOrderLocker();
      }
      readyInIsolate = true;
      return;
    }
  } catch {
    // Catalog is not on this isolate yet.
  }
  await ensureCommerceLockerSafe();
  await ensurePlaceOrderLocker();
  readyInIsolate = true;
}
