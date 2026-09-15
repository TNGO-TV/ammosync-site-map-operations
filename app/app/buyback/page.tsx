import { requireAudienceAccess } from "@/lib/audience-access";
import { BuybackDesk } from "./buyback-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Buyback · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/buyback");
  return <BuybackDesk email={access.identity.email} />;
}
