import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dealer portal · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerPortalShellPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer");

  return (
    <AudienceShell
      audience="dealer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
      title="Dealer dashboard"
      lede="Incoming customer orders, wholesale buy, Bulk Batch, consign stock, then the map."
      cards={[
        { label: "DEMAND", title: "Incoming demand", body: "Customer orders land here. Claim one if your shop will source the boxes.", href: "/dealer/requests", cta: "Open demand" },
        { label: "BUY", title: "Dealer buy", body: "Buy sealed boxes from the warehouse. Pickup.", href: "/dealer/buy", cta: "Open Buy" },
        { label: "BATCH", title: "Bulk Batch", body: "FFL shops commit together, then confirm. Customers cannot join.", href: "/dealer/bulk-batch", cta: "Open Bulk Batch" },
        { label: "CONSIGN", title: "Consign", body: "Send sealed lots you already have for vault inspection.", href: "/dealer/consign", cta: "Open Consign" },
        { label: "MAP", title: "Dealer map", body: "Shops that have joined, and listings you can claim.", href: "/dealer-map", cta: "Open map" },
        { label: "CLAIM", title: "Claim a location", body: "Take an unjoined shop listing.", href: "/dealer-map/claim", cta: "Open claim" },
      ]}
    />
  );
}
