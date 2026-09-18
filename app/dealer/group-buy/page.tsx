import { requireAudienceAccess } from "@/lib/audience-access";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Batch · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  await requireAudienceAccess("DEALER", "/dealer/group-buy");
  // Dealer Pool is the Bulk Batch desk (DealerPoolDesk); this gated route redirects
  // to the canonical /dealer/bulk-batch surface.
  redirect("/dealer/bulk-batch");
}
