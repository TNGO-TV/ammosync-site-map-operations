import { getD1 } from "@/db";
import { ensureDefaultConsumerAccount, resolvePurchasingContext } from "@/lib/commerce-audience";
import { ensureCommerceLockerSafe } from "@/lib/commerce-locker";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { errorResponse, jsonResponse, requireOperationsMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await ensureCommerceLockerSafe();
    await ensurePlaceOrderLocker();
    const member = await requireOperationsMember();
    await ensureDefaultConsumerAccount(member);
    const account = await resolvePurchasingContext(member, "CONSUMER");
    const db = getD1();
    const quotes = await db.prepare("SELECT COUNT(*) AS n FROM commerce_quotes").first<{ n: number }>();
    const orders = await db.prepare("SELECT COUNT(*) AS n FROM commerce_orders").first<{ n: number }>();
    const lots = await db.prepare("SELECT COUNT(*) AS n FROM sealed_inventory_lots").first<{ n: number }>();
    const products = await db.prepare("SELECT COUNT(*) AS n FROM products").first<{ n: number }>();
    return jsonResponse({
      ok: true,
      memberId: member.id,
      accountId: account.accountId,
      canTransact: account.canTransact,
      products: Number(products?.n ?? 0),
      quotes: Number(quotes?.n ?? 0),
      orders: Number(orders?.n ?? 0),
      lots: Number(lots?.n ?? 0),
      requestId,
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
