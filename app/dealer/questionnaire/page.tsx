import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Questionnaire · Dealer · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerQuestionnairePage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/questionnaire");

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
      title="Questionnaire"
      lede="Tier-gate path later. Scoring and unlocks are not live on this page."
      cards={[
        {
          label: "Nearby",
          title: "Signals",
          body: "Reserve a customer lot at your counter, or list on-hand for other licensed shops.",
          href: "/dealer/signals",
          cta: "Open Signals",
        },
        {
          label: "Nearby",
          title: "Bulk Batch",
          body: "FFL shops commit together, then confirm into vault or pickup. Customers cannot join.",
          href: "/dealer/bulk-batch",
          cta: "Open Bulk Batch",
        },
        {
          label: "Nearby",
          title: "Dealer map",
          body: "ATF name and address first. Claim turns the pin green.",
          href: "/dealer-map",
          cta: "Open dealer map",
        },
        {
          label: "Home",
          title: "Back to dealer portal",
          body: "Return to Signals, Buy, Bulk Batch, Consign, and Map.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
