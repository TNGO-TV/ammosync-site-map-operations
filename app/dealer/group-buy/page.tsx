import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Group Buy · Dealer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Dealer GROUP BUY first-path (Ops Web M15).
 * Orientation only — no payments, pooling, POS, commission.
 */
export default async function DealerGroupBuyPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/group-buy");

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
      title="Group Buy"
      lede="Dealer-side first-path orientation for network/community volume buys—FFLs host, fulfill, and participate in allocated buying-group opportunities. Pairs with consumer Group Buy (volume commitments). Payments, pooling engines, POS, and commission are not live here."
      cards={[
        {
          label: "What dealer Group Buy is",
          title: "FFL role in network volume buys",
          body: "Dealer Group Buy is the FFL/dealer role in community and network volume buys—host, fulfill, and allocate buying-group opportunities. It is not a consumer commit-box surface; that orientation lives on the consumer Group Buy path.",
        },
        {
          label: "Dealer vs consumer",
          title: "Consumers commit volume; dealers fulfill",
          body: "Consumers commit volume on /app/group-buy. Dealers fulfill and join buying-group opportunities from this dealer path. The consumer page is explanation-only from here—open it to see the volume-commitment framing.",
          href: "/app/group-buy",
          cta: "See consumer Group Buy",
        },
        {
          label: "How AmmoSync helps later",
          title: "Pooling & allocation engines — coming next",
          body: "AmmoSync will surface pooling, commitment, and allocation engines so network volume can be coordinated before fulfillment. Engines stay on the VPS; this Worker path stays orientation until those engines ship. Not live on this page.",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this DEALER-gated Group Buy explanation and navigation back to the dealer portal. Coming next: payments, pooling, POS, and commission—none of those workflows are wired on this page.",
        },
        {
          label: "Nearby",
          title: "Tiers",
          body: "Read-only participation ladder (Verified → Buying Group → Connected → Performance → Strategic). Buying Group unlock describes group buys / allocated opportunities.",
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
          body: "Return to the dealer network entry—map, claim, directory, tiers, and this Group Buy path.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
