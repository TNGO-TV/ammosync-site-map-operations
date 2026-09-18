import { requireAudienceAccess } from "@/lib/audience-access";
import { redirect } from "next/navigation";
import { DealerPoolDesk } from "./dealer-pool-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Batch · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/group-buy");
  if (access) {
    redirect("/dealer/bulk-batch");
  }
  return <DealerPoolDesk email={access.identity.email} />;
}
