import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerBuyDesk } from "./dealer-buy-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Buy · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/buy");
  return <DealerBuyDesk email={access.identity.email} />;
}
