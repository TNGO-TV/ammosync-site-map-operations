"use client";

import { DealerBulkBatchDesk } from "../bulk-batch/dealer-bulk-batch-desk";

/**
 * Dealer Pool is the Bulk Batch desk. The two roster actions are Commit and
 * Confirm share; the live surface lives at /dealer/bulk-batch, so /dealer/group-buy
 * redirects there. This thin wrapper keeps the historical Pool naming resolvable.
 */
export function DealerPoolDesk({ email }: { email: string }) {
  return <DealerBulkBatchDesk email={email} />;
}
