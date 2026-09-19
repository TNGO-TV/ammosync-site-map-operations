/**
 * Dealer payout sandbox. Accrued ledger stays accrued.
 * Never marks PAID. Never a bank transfer. Payment to you is not live.
 */

import { ReviewHttpError } from "./review-error.ts";
import { listShopPayouts } from "./shop-payouts.ts";
import type { SandboxEvent, SandboxEventStore } from "./central-node/sandbox-events.ts";

export const DEALER_PAYOUT_LIVE: false = false;

export type DealerPayoutSandboxResult = {
  honesty: "sandbox";
  paymentToShopLive: false;
  bankTransfer: false;
  accruedCount: number;
  accruedCents: number;
  event: SandboxEvent;
  message: string;
};

export async function requestDealerPayoutSandbox(input: {
  store: SandboxEventStore;
  memberId: string;
  now?: Date;
}): Promise<DealerPayoutSandboxResult> {
  const payouts = await listShopPayouts(input.memberId);
  const accrued = payouts.filter((row) => row.status === "ACCRUED");
  if (accrued.length === 0) {
    throw new ReviewHttpError(
      409,
      "NO_ACCRUED_PAYOUT",
      "No accrued shop payouts to request against. Rescue a customer Flare first. Payment to you is not live. Not a bank transfer.",
    );
  }
  const accruedCents = accrued.reduce((sum, row) => sum + Number(row.amountCents ?? 0), 0);
  const now = input.now ?? new Date();
  const event = await input.store.append({
    connectionId: "dealers",
    t: now.toISOString(),
    v: 1,
    unit: "count",
    kind: "payout_sandbox_requested",
    detail: {
      memberId: input.memberId,
      accruedCount: accrued.length,
      accruedCents,
      paymentToShopLive: false,
      bankTransfer: false,
      statusKept: "ACCRUED",
    },
  });
  return {
    honesty: "sandbox",
    paymentToShopLive: DEALER_PAYOUT_LIVE,
    bankTransfer: false,
    accruedCount: accrued.length,
    accruedCents,
    event,
    message: `Sandbox payout request recorded against ${accrued.length} accrued row${accrued.length === 1 ? "" : "s"}. Ledger stays ACCRUED. Payment to you is not live. Not a bank transfer.`,
  };
}
