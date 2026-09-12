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
      lede="Network entry for dealers—open the directory, claim an unjoined location, review the participation tiers ladder, open the questionnaire / tier-gate orientation, open POS read-only sales & inventory feed orientation, open Group Buy orientation for network/community volume buys, open Stock request orientation for partner fulfillment signals, and track claim status beside the existing green joined / grey claimable map."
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
          label: "Directory",
          title: "Full map",
          body: "Browse search, Nevada pilot pins, and participation legend without inventing a second map system.",
          href: "/dealer-map",
          cta: "Browse directory",
        },
        {
          label: "Tiers",
          title: "Participation ladder",
          body: "Read-only overview of Verified → Buying Group → Connected → Performance → Strategic unlocks. Default entry label is Verified (no stored dealer tier field yet).",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Questionnaire",
          title: "Tier-gate questionnaire",
          body: "Dealer-side first-path orientation for the questionnaire that later gates higher tier benefits. Scoring, answer persistence unlocks, POS, and payments are not live here.",
          href: "/dealer/questionnaire",
          cta: "Open Questionnaire",
        },
        {
          label: "POS",
          title: "Read-only sales & inventory feed",
          body: "Dealer-side first-path orientation for later read-only POS / sales & inventory visibility. Real POS integrations, credential vault, sync, and payments are not live here.",
          href: "/dealer/pos",
          cta: "Open POS",
        },
        {
          label: "Group Buy",
          title: "Network & community volume buys",
          body: "Dealer-side first-path orientation for FFL host/fulfill/allocate roles on buying-group opportunities. Pairs with consumer Group Buy. Payments, pooling, POS, and commission are not live here.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Stock request",
          title: "Network stock requests",
          body: "Dealer-side first-path orientation for signaling needed stock into the network and partner FFL fulfillment. Payments, POS, matching, and commission calc are not live here.",
          href: "/dealer/requests",
          cta: "Open Stock request",
        },
      ]}
    />
  );
}
