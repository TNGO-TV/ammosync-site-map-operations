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
      lede="Buy signals from live consumer orders, wholesale pickup, Bulk Batch, consign, then map and claim."
      cards={[
        { label: "SIGNALS", title: "Buy signals", body: "Consumer demand and shop needs. Take a fill.", href: "/dealer/requests", cta: "Open signals" },
        { label: "BUY", title: "Dealer buy", body: "Wholesale shelf. Warehouse pickup orders.", href: "/dealer/buy", cta: "Open Buy" },
        { label: "BATCH", title: "Bulk Batch", body: "FFL shops commit, then all confirm. Consumers cannot join.", href: "/dealer/bulk-batch", cta: "Open Bulk Batch" },
        { label: "CONSIGN", title: "Consign", body: "Submit sealed lots for vault inspection and listing.", href: "/dealer/consign", cta: "Open Consign" },
        { label: "MAP", title: "Dealer map", body: "Joined and claimable locations.", href: "/dealer-map", cta: "Open map" },
        { label: "CLAIM", title: "Claim a location", body: "Take an unjoined listing.", href: "/dealer-map/claim", cta: "Open claim" },
      ]}
    />
  );
}
