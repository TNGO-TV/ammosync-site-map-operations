import { notFound } from "next/navigation";
import { requireAudienceAccess } from "@/lib/audience-access";
import { getMarketLabBrief, listMarketLabFeed } from "@/lib/market-lab-feed";
import { MarketLabDesk } from "../market-lab-desk";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { slug } = await params;
  const brief = getMarketLabBrief(slug);
  return {
    title: brief ? `${brief.title} · Market Lab · AmmoSync` : "Market Lab · AmmoSync",
    robots: { index: false, follow: false },
  };
}

export default async function ConsumerMarketLabBriefPage({ params }: { params: Params }) {
  const { slug } = await params;
  const brief = getMarketLabBrief(slug);
  if (!brief) notFound();
  const access = await requireAudienceAccess("CONSUMER", `/app/market-lab/${slug}`);
  return (
    <MarketLabDesk
      email={access.identity.email}
      briefs={listMarketLabFeed()}
      brief={brief}
    />
  );
}
