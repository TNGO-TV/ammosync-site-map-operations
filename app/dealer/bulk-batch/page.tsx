import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerPoolDesk } from "../group-buy/dealer-pool-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Batch · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/bulk-batch");
  return <DealerPoolDesk email={access.identity.email} />;
}
