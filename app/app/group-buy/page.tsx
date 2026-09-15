import { requireAudienceAccess } from "@/lib/audience-access";
import { GroupBuyDesk } from "./group-buy-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Group Buy · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/group-buy");
  return <GroupBuyDesk email={access.identity.email} />;
}
