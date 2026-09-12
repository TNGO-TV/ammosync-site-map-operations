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
      lede="Network desk for shops—map discovery, claim a grey listing, climb tiers, run the questionnaire, POS orientation, Group Buy, and stock requests. Open any card for the path; connectors and engines stay Coming next on the VPS."
      cards={[
        {
          label: "Network",
          title: "Dealer map",
          body: "Green markers are joined AmmoSync locations. Grey markers are unjoined and claimable from the directory detail pane.",
          href: "/dealer-map",
          cta: "Open dealer map",
        },
        {
          label: "Claim",
          title: "Claim a location",
          body: "Select an unjoined listing on the map, then submit or re-check claim status. DEALER members and owners can act on the claim path.",
          href: "/dealer-map/claim",
          cta: "Open claim path",
        },
        {
          label: "Tiers",
          title: "Participation ladder",
          body: "Verified → Buying Group → Connected → Performance → Strategic. Default entry label is Verified until a stored tier exists.",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Questionnaire",
          title: "Tier-gate questionnaire",
          body: "The questionnaire that later gates higher-tier benefits. Scoring and unlock persistence are Coming next—not live on this Worker.",
          href: "/dealer/questionnaire",
          cta: "Open Questionnaire",
        },
        {
          label: "POS",
          title: "Sales & inventory feed",
          body: "Read-only sales and inventory visibility for the Connected/Performance story. Real POS connectors stay Coming next on the VPS.",
          href: "/dealer/pos",
          cta: "Open POS",
        },
        {
          label: "Group Buy",
          title: "Host · fulfill · allocate",
          body: "FFL roles on buying-group opportunities—pair with consumer Group Buy for network volume. Payments and pooling stay Coming next.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Stock request",
          title: "Network stock requests",
          body: "Signal needed stock into the network and partner FFL fulfillment. Matching and commission calc stay Coming next on the VPS.",
          href: "/dealer/requests",
          cta: "Open Stock request",
        },
        {
          label: "Public story",
          title: "Dealers network story",
          body: "Public page anyone can read—network narrative, why dealers join, and the anonymous map teaser.",
          href: "/dealers",
          cta: "Open public story",
        },
      ]}
    />
  );
}
