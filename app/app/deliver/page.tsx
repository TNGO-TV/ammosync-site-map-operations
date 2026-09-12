import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Deliver · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer DELIVER first-path (Ops Web M13).
 * Orientation only — no logistics, carriers, or payments.
 * Custody / FFL-handoff / compliant-routing engines wire later (engines on VPS).
 */
export default async function ConsumerDeliverPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/deliver");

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
      title="Deliver"
      lede="First-path orientation for routing purchases and exits through compliant custody and FFL handoff paths—not live shipping tracking, not a carrier dashboard, and not payments. This page explains what Deliver is and what comes next; logistics and carrier workflows are not live here."
      cards={[
        {
          label: "What Deliver is",
          title: "Compliant custody and FFL handoff",
          body: "Deliver is where members will route purchases and exits through compliant custody and FFL handoff paths. This is a delivery-path orientation surface—not live shipping tracking and not a carrier dashboard. No live logistics or handoff workflows run on this page yet; the path is reserved for that surface.",
        },
        {
          label: "How AmmoSync helps later",
          title: "Custody & FFL-handoff engines — coming next",
          body: "AmmoSync will surface custody, FFL-handoff, and compliant-routing engines so purchases and exits leave through clear delivery paths. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Deliver explanation and navigation back to your home. Coming next: logistics, carrier integrations, custody/FFL-handoff workflows, and payments—none of those workflows are wired on this page.",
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
          title: "Trade",
          body: "Move eligible sealed lots privately through AmmoSync-verified counterparties. Trade is also a first-path orientation page.",
          href: "/app/trade",
          cta: "Open Trade",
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
