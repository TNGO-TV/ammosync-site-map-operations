import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer portal · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerPortalShellPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer");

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
      title="Dealer dashboard"
      lede="Network entry for dealers—open the map, claim a location, review tiers, the questionnaire, POS, Group Buy, or Stock request. These are first-path orientation pages."
      cards={[
        {
          label: "Network",
          title: "Map teaser",
          body: "Green markers are joined AmmoSync locations. Grey markers are unjoined and claimable from the directory detail pane.",
          href: "/dealer-map",
          cta: "Open dealer map",
        },
        {
          label: "Claim",
          title: "Claim & status",
          body: "Select an unjoined listing on the map to open /dealer-map/claim. DEALER members and owners can submit or re-check claim status there.",
          href: "/dealer-map/claim",
          cta: "Open claim path",
        },
        {
          label: "Tiers",
          title: "Participation ladder",
          body: "Read-only overview of Verified → Buying Group → Connected → Performance → Strategic unlocks. Default entry label is Verified.",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Questionnaire",
          title: "Tier-gate questionnaire",
          body: "Orientation for the questionnaire that later gates higher tier benefits. Scoring and unlocks are not live here.",
          href: "/dealer/questionnaire",
          cta: "Open Questionnaire",
        },
        {
          label: "POS",
          title: "Read-only sales & inventory feed",
          body: "Orientation for later read-only sales and inventory visibility. Real POS connections are not live here.",
          href: "/dealer/pos",
          cta: "Open POS",
        },
        {
          label: "Group Buy",
          title: "Network & community volume buys",
          body: "Orientation for FFL host, fulfill, and allocate roles on buying-group opportunities. Pairs with consumer Group Buy.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Stock request",
          title: "Network stock requests",
          body: "Orientation for signaling needed stock into the network and partner FFL fulfillment.",
          href: "/dealer/requests",
          cta: "Open Stock request",
        },
        {
          label: "Public story",
          title: "Dealers network story",
          body: "Public page anyone can read—the dealer network story and map teaser.",
          href: "/dealers",
          cta: "Open public story",
        },
      ]}
    />
  );
}
