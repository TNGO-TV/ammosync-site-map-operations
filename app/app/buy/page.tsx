import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Buy · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer BUY first-path (Ops Web M9).
 * Orientation only — no checkout, cart, payments, or live inventory.
 * Pricing intelligence and verified-supply signals wire later (engines on VPS).
 */
export default async function ConsumerBuyPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/buy");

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
      title="Buy"
      lede="Buy is where members compare clear price signals across verified supply—not ad-weighted listings. This path explains the surface; checkout, cart, payments, and live inventory are Coming next on the VPS—not live on this Worker."
      cards={[
        {
          label: "What Buy is",
          title: "Price clarity on verified supply",
          body: "Buy is the comparison surface for clear price signals across verified supply—not sponsored or ad-weighted listings. Live prices and checkout are Coming next; this page keeps the path clear until those signals ship.",
        },
        {
          label: "How AmmoSync helps later",
          title: "Pricing intelligence & signals — coming next",
          body: "AmmoSync will surface pricing intelligence and supply signals so you can see clarity before you commit. Engines stay on the VPS; this Worker path stays orientation until those signals ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Buy explanation and navigation back to your home. Coming next: live price signals, checkout, cart, and inventory—none of those workflows are wired on this page.",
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
