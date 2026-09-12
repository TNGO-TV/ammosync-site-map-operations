import { headers } from "next/headers";
import { requireAudienceAccess } from "@/lib/audience-access";
import { portalMappingForHost } from "@/lib/portal-hosts";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer desk · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerPortalShellPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer");

  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "")
    .split(",", 1)[0]
    .trim();
  const portal = portalMappingForHost(requestHost);
  const onDealerPortalHost = portal?.kind === "dealer";

  const membershipNote = access.membership
    ? `${access.membership.accountType} membership`
    : access.accessVia === "owner"
      ? "Owner privilege"
      : "DEALER membership";

  const accessChipValue =
    access.accessVia === "owner"
      ? "Owner privilege (allowlist)"
      : membershipNote;

  return (
    <AudienceShell
      audience="dealer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={membershipNote}
      deskMode
      roleLabelOverride={onDealerPortalHost ? "Dealer portal" : "Dealer desk"}
      title="Dealer desk"
      lede={
        onDealerPortalHost
          ? "Signed-in home on the dealer portal—status, next actions, and seven network paths. Open any card for the path; connectors, scoring, and engines stay Coming next on the VPS."
          : "Your signed-in dealer desk—status, next actions, and seven network paths (map, claim, tiers, questionnaire, POS, Group Buy, stock request). Open any card for the path; connectors and engines stay Coming next on the VPS."
      }
      statusChips={[
        { label: "Signed in", value: access.identity.email },
        { label: "Access", value: accessChipValue },
        {
          label: "Auth",
          value: `${access.identity.authProvider} · session live`,
        },
        {
          label: "Surface",
          value: onDealerPortalHost ? "dealers.ammosync.com · /dealer" : "Dealer desk · /dealer",
        },
      ]}
      nextActionsTitle="Next actions"
      nextActions={[
        {
          label: "Open map / claim",
          body: "Discover joined and unjoined locations, then claim a grey listing when you are ready to join the network.",
          href: "/dealer-map",
          cta: "Go to dealer map",
          badge: "Live orientation",
        },
        {
          label: "Review tiers + questionnaire",
          body: "See the participation ladder and the tier-gate questionnaire before scoring and unlocks land on the VPS.",
          href: "/dealer/tiers",
          cta: "Go to tiers",
          badge: "Live orientation",
        },
        {
          label: "Check POS · Group Buy · stock",
          body: "Sales/inventory feed, host/fulfill/allocate roles, and network stock requests stay orientation shells—use them to learn the Connected story.",
          href: "/dealer/pos",
          cta: "Go to POS",
          badge: "Live orientation",
        },
        {
          label: "Public network story",
          body: "Anyone can read the dealers network narrative and map teaser—useful when sharing AmmoSync with a shop that has not signed in yet.",
          href: "/dealers",
          cta: "Open public story",
          badge: "Public",
        },
        {
          label: "Expect engines later",
          body: "POS connectors, scoring, pooling, matching, and commission stay Coming next on the VPS—this desk is orientation-honest, not a live dealer engine.",
          badge: "Coming next · VPS",
        },
      ]}
      workflowNote="What happens next: open map/claim or a Live dealer path from Next actions or the cards below. POS connectors, scoring, pooling, and commission stay Coming next on the VPS—this desk orients; it does not run dealer engines."
      cards={[
        {
          label: "Network",
          title: "Dealer map",
          body: "Green markers are joined AmmoSync locations. Grey markers are unjoined and claimable from the directory detail pane. Use the map as the network discovery desk before you claim.",
          href: "/dealer-map",
          cta: "Open dealer map",
          meta: "Orientation live · claim / fulfillment engines Coming next on VPS",
        },
        {
          label: "Claim",
          title: "Claim a location",
          body: "Select an unjoined listing on the map, then submit or re-check claim status. DEALER members and owners can act on the claim path—this is how a grey pin becomes yours.",
          href: "/dealer-map/claim",
          cta: "Open claim path",
          meta: "Orientation live · claim workflow engines Coming next on VPS",
        },
        {
          label: "Tiers",
          title: "Participation ladder",
          body: "Verified → Buying Group → Connected → Performance → Strategic. Default entry label is Verified until a stored tier exists. Climb the ladder as connectors and questionnaire unlocks land.",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
          meta: "Orientation live · scoring / tier engine Coming next on VPS",
        },
        {
          label: "Questionnaire",
          title: "Tier-gate questionnaire",
          body: "The questionnaire that later gates higher-tier benefits. Walk the questions now to understand the story—scoring and unlock persistence are Coming next, not live on this Worker.",
          href: "/dealer/questionnaire",
          cta: "Open Questionnaire",
          meta: "Orientation live · scoring / unlock persistence Coming next on VPS",
        },
        {
          label: "POS",
          title: "Sales & inventory feed",
          body: "Read-only sales and inventory visibility for the Connected/Performance story. Learn what the feed will show before real POS connectors sync from the VPS.",
          href: "/dealer/pos",
          cta: "Open POS",
          meta: "Orientation live · POS connectors / sync Coming next on VPS",
        },
        {
          label: "Group Buy",
          title: "Host · fulfill · allocate",
          body: "FFL roles on buying-group opportunities—pair with consumer Group Buy for network volume. Host, fulfill, and allocate stay orientation until payments and pooling land.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
          meta: "Orientation live · pooling / payments / allocation Coming next on VPS",
        },
        {
          label: "Stock request",
          title: "Network stock requests",
          body: "Signal needed stock into the network and partner FFL fulfillment. Use this path to learn the request story—matching and commission calc stay Coming next on the VPS.",
          href: "/dealer/requests",
          cta: "Open Stock request",
          meta: "Orientation live · matching / commission Coming next on VPS",
        },
      ]}
    />
  );
}
