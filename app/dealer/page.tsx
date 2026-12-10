import type { Metadata } from "next";
import { requireAudienceAccess } from "@/lib/audience-access";
import { DealerPortalView } from "./dealer-portal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dealer Portal (Verified FFL) · AmmoSync",
  description:
    "Verified FFL wholesale bulk/pallet desk across 6 hubs, out-of-stock dealer_buy_signals board, vault consignments, and ACH/Bank Transfer settlement.",
  robots: { index: false, follow: false },
};

export default async function DealerPortalPage() {
  await requireAudienceAccess("DEALER", "/dealer");
  return <DealerPortalView />;
}
