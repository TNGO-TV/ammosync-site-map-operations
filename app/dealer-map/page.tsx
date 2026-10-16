import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerMapUi } from "./dealer-map-ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer map · AmmoSync",
  description:
    "Find a licensed dealer by name, city or street. Each dealer shows as a name and a dot. Grey until claimed. Not a live FFL headcount.",
  robots: { index: false, follow: false },
};

export default async function DealerMapPage() {
  await requireAudienceAccess("DEALER", "/dealer-map");
  return <DealerMapUi />;
}
