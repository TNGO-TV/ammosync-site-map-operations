import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Store · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Consumer STORE first-path (Ops Web M14).
 * Orientation only — no warehouse engines, inventory engines, or payments.
 * Vault / lot-identity / custody engines wire later (engines on VPS).
 */
export default async function ConsumerStorePage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/store");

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
      title="Store"
      lede="First-path orientation for keeping sealed inventory in verified vault positions with intact lot identity—not a live warehouse dashboard and not payments. This page explains what Store is and what comes next; warehouse, vault inventory, lot workflows, and payments are not live here."
      cards={[
        {
          label: "What Store is",
          title: "Verified vault and sealed-lot custody",
          body: "Store is where members will keep sealed inventory in verified vault positions with intact lot identity. This is verified vault / sealed-lot custody for members—not a live warehouse dashboard and not payments. No live warehouse or vault-inventory workflows run on this page yet; the path is reserved for that surface.",
        },
        {
          label: "How AmmoSync helps later",
          title: "Vault, lot-identity & custody engines — coming next",
          body: "AmmoSync will surface vault, lot-identity, and custody engines so sealed inventory stays in verified positions with intact lot identity. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this CONSUMER-gated Store explanation and navigation back to your home. Coming next: warehouse engines, vault inventory, lot workflows, and payments—none of those workflows are wired on this page.",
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
          title: "Deliver",
          body: "Route purchases and exits through compliant custody and FFL handoff paths. Deliver is also a first-path orientation page.",
          href: "/app/deliver",
          cta: "Open Deliver",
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
