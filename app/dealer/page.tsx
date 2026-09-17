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
      lede="Sold lots stay in our vault. Signals: reserve a customer lot at your counter, or list on-hand for other licensed shops. Then wholesale buy, Bulk Batch, consign, map. Customers never see this portal. Payment to you is not live."
      cards={[
        { label: "SIGNALS", title: "Signals", body: "Customer signal → Reserve at this shop. List stock for shops. Post a shop request. Hub is where those boxes sit at your shop — not a sale and not a Four Peaks allocation. Customers never see this board. We have not paid you yet.", href: "/dealer/requests", cta: "Open Signals" },
        { label: "BUY", title: "Dealer buy", body: "Wholesale pickup from the Four Peaks Arizona locker today. Not pay-the-shop. Not List stock.", href: "/dealer/buy", cta: "Open Buy" },
        { label: "BATCH", title: "Bulk Batch", body: "FFL shops commit together, then confirm into vault or pickup. Customers cannot join.", href: "/dealer/bulk-batch", cta: "Open Bulk Batch" },
        { label: "CONSIGN", title: "Consign", body: "Send sealed lots you already have into our vault. AmmoSync inspects. Payment to you is not live. Customers never see this.", href: "/dealer/consign", cta: "Open Consign" },
        { label: "MAP", title: "Dealer map", body: "Shops that have joined, and listings you can claim.", href: "/dealer-map", cta: "Open map" },
        { label: "CLAIM", title: "Claim a location", body: "Take an unjoined shop listing.", href: "/dealer-map/claim", cta: "Open claim" },
      ]}
    />
  );
}
