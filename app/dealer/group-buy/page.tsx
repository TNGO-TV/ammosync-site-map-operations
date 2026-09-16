import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerPoolDesk } from "./dealer-pool-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Licensed Buy · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/group-buy");
  return <DealerPoolDesk email={access.identity.email} />;
}
