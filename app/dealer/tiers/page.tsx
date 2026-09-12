import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer tiers · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Read-only dealer ladder overview (Ops Web M8).
 * Schema has no dealer tier field on purchasing_accounts (CONSUMER|DEALER only),
 * so "You are here" uses Verified as the default entry label — not a computed rank.
 */
export default async function DealerTiersOverviewPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/tiers");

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
      title="Dealer tiers"
      lede="Read-only ladder of five dealer participation levels and what each unlocks. Engines, questionnaires, POS, and bank connections are out of scope here. Membership stores CONSUMER|DEALER only—no stored dealer tier—so Verified is shown as the default entry “you are here” label, not a computed rank."
      cards={[
        {
          label: "Entry · You are here (default)",
          title: "Verified",
          body: "Contribution: FFL/business confirmation. Unlock: basic AmmoSync access. Default entry label when no stored tier exists on the membership record.",
        },
        {
          label: "Ladder 2",
          title: "Buying Group",
          body: "Contribution: commercial profile current. Unlock: group buys / allocated opportunities.",
        },
        {
          label: "Ladder 3",
          title: "Connected",
          body: "Contribution: regular/live sales & inventory data. Unlock: tailored alerts, benchmarks, replenishment analysis.",
        },
        {
          label: "Ladder 4 · Future unlock",
          title: "Performance",
          body: "Contribution: sales/inventory/accounting/bank connection. Unlock: Tervory Advisor / business-performance analysis (described only—questionnaire, POS, and bank wiring stay out of scope).",
        },
        {
          label: "Ladder 5",
          title: "Strategic",
          body: "Contribution: full live-data participation + programme engagement. Unlock: forecasting, early opportunities, strategic programmes.",
        },
        {
          label: "Network",
          title: "Back to dealer portal",
          body: "Return to the dealer network entry—map, claim, directory, and this tiers overview.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
