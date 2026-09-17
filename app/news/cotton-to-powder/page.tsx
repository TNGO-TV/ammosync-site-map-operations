import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { NewsBrief } from "../news-brief";

export const dynamic = "force-dynamic";

const brief = getMarketLabBrief("cotton-to-powder")!;

export const metadata = {
  title: `${brief.title} · Market Lab · AmmoSync`,
  description: brief.dek,
  robots: { index: true, follow: true },
};

export default function CottonToPowderPage() {
  return <NewsBrief brief={brief} />;
}
