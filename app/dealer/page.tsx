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
      lede="Sold lots stay in our vault. Signals first. Pay the shop is accrued on Reserve — the customer still pays AmmoSync."
      cards={[
        { label: "SIGNALS", title: "Signals", body: "Same-hub shops see a customer signal first, then the board expands. Reserve at this shop or List stock for shops. Hub is where those boxes sit. Customers never see this board.", href: "/dealer/signals", cta: "Open Signals" },
        { label: "PAY", title: "Pay the shop", body: "Accrued when you Reserve. Not a bank transfer. Customer pays AmmoSync only.", href: "/dealer/payouts", cta: "Open ledger" },
        { label: "BUY", title: "Dealer buy", body: "Wholesale pickup from a Four Peaks hub. Not pay-the-shop. Not List stock.", href: "/dealer/buy", cta: "Open Buy" },
        { label: "BATCH", title: "Bulk Batch", body: "FFL shops commit together, then confirm into vault or pickup. Customers cannot join.", href: "/dealer/bulk-batch", cta: "Open Bulk Batch" },
        { label: "CONSIGN", title: "Consign", body: "Send sealed lots you already have into our vault. Payment to you is not live.", href: "/dealer/consign", cta: "Open Consign" },
        { label: "MAP", title: "Dealer map", body: "Claim turns the shop green. Grey stays claimable.", href: "/dealer-map", cta: "Open map" },
        { label: "CLAIM", title: "Claim a location", body: "Take an unjoined shop listing.", href: "/dealer-map/claim", cta: "Open claim" },
      ]}
    />
  );
}
