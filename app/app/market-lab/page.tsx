import { requireAudienceAccess } from "@/lib/audience-access";
import { listMarketLabFeed } from "@/lib/market-lab-feed";
import { MarketLabDesk } from "./market-lab-desk";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Market Lab · Client · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerMarketLabPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/market-lab");
  return <MarketLabDesk email={access.identity.email} briefs={listMarketLabFeed()} />;
}
