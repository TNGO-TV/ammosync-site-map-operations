import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Trade · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer TRADE first-path (Ops Web M11).
 * Orientation only — no marketplace listing engines, payments, or live trade execution.
 * Trade coordination / verification engines wire later (engines on VPS).
 */
export default async function ConsumerTradePage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/trade");

  return (
    <AudienceShell
      audience="consumer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
      title="Trade"
      lede="First-path orientation for moving eligible sealed lots privately through AmmoSync-verified counterparties—private lot movement, not a public marketplace browse. This page explains what Trade is and what comes next; marketplace listing engines, payments, and live trade execution are not live here."
      cards={[
        {
          label: "What Trade is",
          title: "Private sealed-lot movement",
          body: "Trade is where members will move eligible sealed lots privately through AmmoSync-verified counterparties. This is a private lot-movement / counterparty path—not a public marketplace browse. No live listings or trade execution run on this page yet; the path is reserved for that surface.",
        },
        {
          label: "How AmmoSync helps later",
          title: "Trade coordination & verification — coming next",
          body: "AmmoSync will surface trade coordination and verification engines so sealed lots can move through verified counterparties with clear custody. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Trade explanation and navigation back to your home. Coming next: marketplace listing engines, payments, and live trade execution—none of those workflows are wired on this page.",
        },
        {
          label: "Nearby",
          title: "Buy",
          body: "Compare clear price signals across verified supply—not ad-weighted listings. Buy is also a first-path orientation page.",
          href: "/app/buy",
          cta: "Open Buy",
        },
        {
          label: "Nearby",
          title: "Group Buy",
          body: "Commit boxes together on community buys—volume commitments, not headcount quotas. Group Buy is also a first-path orientation page.",
          href: "/app/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Nearby",
          title: "Buyback",
          body: "Request an illustrated exit price with inspection and settlement when you need out. Buyback is also a first-path orientation page.",
          href: "/app/buyback",
          cta: "Open Buyback",
        },
        {
          label: "Nearby",
          title: "Deliver",
          body: "Route purchases and exits through compliant custody and FFL handoff paths. Deliver is also a first-path orientation page.",
          href: "/app/deliver",
          cta: "Open Deliver",
        },
        {
          label: "Nearby",
          title: "Store",
          body: "Keep sealed inventory in verified vault positions with intact lot identity. Store is also a first-path orientation page.",
          href: "/app/store",
          cta: "Open Store",
        },
        {
          label: "Nearby",
          title: "Dealers network",
          body: "Public dealer network story and map teaser—joined dealers vs claimable locations.",
          href: "/dealers",
          cta: "Open /dealers",
        },
        {
          label: "Home",
          title: "Back to consumer home",
          body: "Return to your AmmoSync account summary and the six offer tiles.",
          href: "/app",
          cta: "Back to /app",
        },
      ]}
    />
  );
}
