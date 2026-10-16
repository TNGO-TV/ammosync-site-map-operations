import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerMapUi } from "./dealer-map-ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer map · AmmoSync",
  description:
    "ATF name and premise address file. Grey until claimed. Green when the shop joins AmmoSync. Not a live FFL headcount.",
  robots: { index: false, follow: false },
};

export default async function DealerMapPage() {
  await requireAudienceAccess("DEALER", "/dealer-map");
  return <DealerMapUi />;
}
