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
      lede="Sold ammo stays in our vault. Signals show shops what to restock. Then wholesale buy, Bulk Batch, consign, map."
      cards={[
        { label: "SIGNALS", title: "Signals", body: "What just sold. Claim a restock so your shop can put more of that SKU into our vault.", href: "/dealer/requests", cta: "Open Signals" },
        { label: "BUY", title: "Dealer buy", body: "Buy sealed boxes from our warehouse into the network.", href: "/dealer/buy", cta: "Open Buy" },
        { label: "BATCH", title: "Bulk Batch", body: "FFL shops commit together, then confirm into our vault or pickup. Customers cannot join.", href: "/dealer/bulk-batch", cta: "Open Bulk Batch" },
        { label: "CONSIGN", title: "Consign", body: "Send sealed lots you already have into our vault.", href: "/dealer/consign", cta: "Open Consign" },
        { label: "MAP", title: "Dealer map", body: "Shops that have joined, and listings you can claim.", href: "/dealer-map", cta: "Open map" },
        { label: "CLAIM", title: "Claim a location", body: "Take an unjoined shop listing.", href: "/dealer-map/claim", cta: "Open claim" },
      ]}
    />
  );
}
