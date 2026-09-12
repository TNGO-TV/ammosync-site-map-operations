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
      lede="Account summary and offer entry points for members—open Buy, Trade, Group Buy, Buyback, Deliver, or Store. Buy, Trade, Group Buy, Buyback, and Deliver are first-path orientation pages; only Store remains a navigation stub until workflow engines wire later."
      cards={[
        {
          label: "BUY",
          title: "Buy",
          body: "Compare clear price signals across verified supply—not ad-weighted listings.",
          href: "/app/buy",
          cta: "Open Buy",
        },
        {
          label: "TRADE",
          title: "Trade",
          body: "Move eligible sealed lots privately through AmmoSync-verified counterparties.",
          href: "/app/trade",
          cta: "Open Trade",
        },
        {
          label: "GROUP BUY",
          title: "Group Buy",
          body: "Commit boxes together on community buys—volume commitments, not headcount quotas.",
          href: "/app/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "BUYBACK",
          title: "Buyback",
          body: "Request an illustrated exit price with inspection and settlement when you need out.",
          href: "/app/buyback",
          cta: "Open Buyback",
        },
        {
          label: "DELIVER",
          title: "Deliver",
          body: "Route purchases and exits through compliant custody and FFL handoff paths.",
          href: "/app/deliver",
          cta: "Open Deliver",
        },
        {
          label: "STORE",
          title: "Store",
          body: "Keep sealed inventory in verified vault positions with intact lot identity.",
          href: "/app/store",
          cta: "Open Store",
        },
      ]}
    />
  );
}
