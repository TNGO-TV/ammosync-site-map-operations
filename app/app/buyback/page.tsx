import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Buyback · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer BUYBACK first-path (Ops Web M12).
 * Orientation only — no payments or appraisal engines.
 * Appraisal / illustrated-exit / inspection engines wire later (engines on VPS).
 */
export default async function ConsumerBuybackPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/buyback");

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
      title="Buyback"
      lede="First-path orientation for requesting an illustrated exit price with inspection and settlement when you need out—an exit path, not a buy catalog or a live appraisal form. This page explains what Buyback is and what comes next; payments and appraisal engines are not live here."
      cards={[
        {
          label: "What Buyback is",
          title: "Illustrated exit when you need out",
          body: "Buyback is where members will request an illustrated exit price with inspection and settlement when they need out. This is an exit / sell-back path—not a buy catalog and not a live appraisal form. No live quotes or settlement run on this page yet; the path is reserved for that surface.",
        },
        {
          label: "How AmmoSync helps later",
          title: "Appraisal & inspection engines — coming next",
          body: "AmmoSync will surface appraisal, illustrated-exit, and inspection engines so surplus lots can leave through a clear settlement path. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Buyback explanation and navigation back to your home. Coming next: payments, appraisal engines, and inspection/settlement workflows—none of those workflows are wired on this page.",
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
