import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Group Buy · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer GROUP BUY first-path (Ops Web M10).
 * Orientation only — no payments, pooling engines, or POS.
 * Pooling / commitment engines wire later (engines on VPS).
 */
export default async function ConsumerGroupBuyPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/group-buy");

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
      title="Group Buy"
      lede="First-path orientation for committing boxes together on community buys—volume commitments, not headcount quotas. This page explains what Group Buy is and what comes next; payments, pooling engines, and POS are not live here."
      cards={[
        {
          label: "What Group Buy is",
          title: "Volume commitments on community buys",
          body: "Group Buy is where members will commit boxes together on community buys. Commitments are about volume—boxes and lots—not headcount quotas. No live pooling or commitment workflow runs on this page yet; the path is reserved for that surface.",
        },
        {
          label: "Consumer vs dealer",
          title: "Consumers commit volume; dealers fulfill",
          body: "Consumers commit volume on community buys. Dealer and network context supports fulfillment when those workflows ship. For the public dealer network story, see /dealers.",
          href: "/dealers",
          cta: "Open dealers network",
        },
        {
          label: "How AmmoSync helps later",
          title: "Pooling & commitment engines — coming next",
          body: "AmmoSync will surface pooling and commitment engines so community volume can be coordinated before fulfillment. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Group Buy explanation and navigation back to your home. Coming next: pooling, commitment engines, payments, and POS—none of those workflows are wired on this page.",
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
