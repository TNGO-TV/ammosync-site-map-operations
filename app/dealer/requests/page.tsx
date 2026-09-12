import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Stock request · Dealer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Dealer STOCK REQUEST first-path (Ops Web M17).
 * Orientation only — no payments, POS, matching engine, or commission engines.
 * Network differentiator: partner fulfillment / stock-request story (product truth;
 * engines stay on VPS).
 */
export default async function DealerStockRequestPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/requests");

  return (
    <AudienceShell
      audience="dealer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
      title="Stock request"
      lede="Dealer-side first-path for network stock requests—signal what you need, and partner FFLs can fulfill across the network. This page explains the path at a high level. Payments, POS, matching, and commission engines are not live here."
      cards={[
        {
          label: "What a stock request is",
          title: "Ask the network for stock",
          body: "A stock request is how a dealer signals needed inventory into the AmmoSync dealer network—so partner locations can fulfill when you do not have the SKU on hand. It is not a POS ticket and not a live matching desk on this page.",
        },
        {
          label: "Partner fulfillment",
          title: "How partners fulfill (high level)",
          body: "At a high level: you publish what you need; joined partner FFLs see opportunities to supply; handoff stays compliant FFL-to-FFL. Exact matching, routing, and commission math ship later on VPS engines—not on this Worker path.",
        },
        {
          label: "Dealer vs consumer",
          title: "Consumers buy; dealers request & fulfill",
          body: "Consumers compare clear price signals on /app/buy. Dealers request stock and participate in partner fulfillment from this dealer path. Open consumer Buy only to see that framing—it is explanation-only from here.",
          href: "/app/buy",
          cta: "See consumer Buy",
        },
        {
          label: "How AmmoSync helps later",
          title: "Matching & request engines — coming next",
          body: "AmmoSync will surface request matching and partner-fulfillment engines so network demand can find supply. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this DEALER-gated stock-request explanation and navigation back to the dealer portal. Coming next: payments, POS, matching engine, and commission engines—none of those workflows are wired on this page.",
        },
        {
          label: "Nearby",
          title: "Group Buy",
          body: "Dealer-side orientation for network/community volume buys—host, fulfill, allocate. Pairs with consumer Group Buy.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Nearby",
          title: "Tiers",
          body: "Read-only participation ladder (Verified → Buying Group → Connected → Performance → Strategic).",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Nearby",
          title: "Dealer map",
          body: "Green joined / grey claimable map and directory for the dealer network.",
          href: "/dealer-map",
          cta: "Open dealer map",
        },
        {
          label: "Nearby",
          title: "Public dealers story",
          body: "Public network narrative and map teaser—joined dealers vs claimable locations.",
          href: "/dealers",
          cta: "Open /dealers",
        },
        {
          label: "Home",
          title: "Back to dealer portal",
          body: "Return to the dealer network entry—map, claim, directory, tiers, Group Buy, and this stock-request path.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
