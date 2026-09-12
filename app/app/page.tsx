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
      lede="Six real paths for members—Buy, Group Buy, Trade, Buyback, Deliver, and Store. Open any card to learn the path; checkout, pooling, and engines stay Coming next on the VPS."
      cards={[
        {
          label: "BUY",
          title: "Buy",
          body: "Compare clear price signals across verified supply—not ad-weighted listings—so you know when an offer is actually strong.",
          href: "/app/buy",
          cta: "Open Buy",
        },
        {
          label: "GROUP BUY",
          title: "Group Buy",
          body: "Commit boxes together on community buys—volume commitments, not headcount quotas—when collective demand unlocks better supply.",
          href: "/app/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "TRADE",
          title: "Trade",
          body: "Move eligible sealed lots privately through AmmoSync-verified counterparties—no meetups, no exchanging personal details.",
          href: "/app/trade",
          cta: "Open Trade",
        },
        {
          label: "BUYBACK",
          title: "Buyback",
          body: "Request an illustrated exit price with inspection and settlement when you need a transparent path out of a position.",
          href: "/app/buyback",
          cta: "Open Buyback",
        },
        {
          label: "DELIVER",
          title: "Deliver",
          body: "Route purchases and exits through compliant custody and FFL handoff—not fragile peer-to-peer shipping.",
          href: "/app/deliver",
          cta: "Open Deliver",
        },
        {
          label: "STORE",
          title: "Store",
          body: "Keep sealed inventory in verified vault positions so cost basis, lot identity, and availability stay intact.",
          href: "/app/store",
          cta: "Open Store",
        },
      ]}
    />
  );
}
