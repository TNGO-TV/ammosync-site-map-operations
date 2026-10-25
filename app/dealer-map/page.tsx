import { requireOwnerUser } from "@/lib/owner-user";
import { DealerMapUi } from "./dealer-map-ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer map · AmmoSync",
  description:
    "Internal closest-dealership lookup for pickup and delivery. Search-only. Not a dealer or consumer portal.",
  robots: { index: false, follow: false },
};

export default async function DealerMapPage() {
  await requireOwnerUser("/dealer-map");
  return <DealerMapUi />;
}
