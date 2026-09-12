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
      lede="First-path orientation for comparing clear price signals across verified supply—not ad-weighted listings. This page explains what Buy is and what comes next; checkout, cart, payments, and live inventory are not live here."
      cards={[
        {
          label: "What Buy is",
          title: "Price clarity on verified supply",
          body: "Buy is where members will compare clear price signals across verified supply—not sponsored or ad-weighted listings. No live prices are shown on this page yet; the path is reserved for that comparison surface.",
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
          label: "Nearby paths",
          title: "Other consumer offers",
          body: "Deliver and Store remain nearby offer stubs from your home. Group Buy is also a first-path orientation page. Open stubs for orientation only—do not expect deeper workflows yet.",
          href: "/app/deliver",
          cta: "Open Deliver",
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
          title: "Store",
          body: "Keep sealed inventory in verified vault positions with intact lot identity. Still a stub path.",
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
