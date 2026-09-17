import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Consumer app · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerAppHomePage() {
  const access = await requireAudienceAccess("CONSUMER", "/app");
  const membershipNote = access.membership
    ? `${access.membership.accountType} membership`
    : access.accessVia === "owner"
      ? "Owner privilege"
      : null;

  return (
    <AudienceShell
      audience="consumer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={membershipNote}
      title="Your AmmoSync home"
      lede="Member paths plus your account: vault lots, credit, cash on the 14-day hold, and cash free to withdraw."
      cards={[
        { label: "BUY", title: "Buy", body: "Shelf, cart, quote, place order.", href: "/app/buy", cta: "Open Buy" },
        { label: "GROUP BUY", title: "Group Buy", body: "Roster commits. All confirm. Then the buy proceeds.", href: "/app/group-buy", cta: "Open Group Buy" },
        { label: "RANGE", title: "RangeSync", body: "Book a range day. Allocate vault boxes. Partner ranges come later.", href: "/app/range", cta: "Open RangeSync" },
        { label: "TRADE", title: "Trade", body: "Offer, accept, pay, confirm, custody moves.", href: "/app/trade", cta: "Open Trade" },
        { label: "BUYBACK", title: "Buyback", body: "Sell sealed vault boxes to AmmoSync.", href: "/app/buyback", cta: "Open Buyback" },
        { label: "DELIVER", title: "Deliver", body: "Vault hold or warehouse pickup handoff.", href: "/app/deliver", cta: "Open Deliver" },
        { label: "VAULT", title: "Vault", body: "Physical lots in your vault.", href: "/app/vault", cta: "Open Vault" },
        { label: "ACCOUNT", title: "Account", body: "Lots plus money. Credit, 14-day hold, withdrawable cash.", href: "/app/account", cta: "Open Account" },
      ]}
    />
  );
}
