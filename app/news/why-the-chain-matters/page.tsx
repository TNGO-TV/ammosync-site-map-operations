import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { NewsBrief } from "../news-brief";

export const dynamic = "force-dynamic";

const brief = getMarketLabBrief("why-the-chain-matters")!;

export const metadata = {
  title: `${brief.title} · Market Lab · AmmoSync`,
  description: brief.dek,
  robots: { index: true, follow: true },
};

export default function WhyTheChainMattersPage() {
  return <NewsBrief brief={brief} />;
}
