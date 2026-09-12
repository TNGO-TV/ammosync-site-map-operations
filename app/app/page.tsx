import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Consumer app · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerAppShellPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app");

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
      title="Consumer dashboard"
      lede="Placeholder shell for the AmmoSync consumer experience—offers, vault positions, group buys, and eligible exits will land here."
      cards={[
        {
          label: "Offers",
          title: "Buy signals",
          body: "Ranked price signals and comparable options will appear in this pane.",
        },
        {
          label: "Vault",
          title: "Stored lots",
          body: "Verified custody balances and cost basis will surface once membership opens.",
        },
        {
          label: "Exits",
          title: "Trade & buyback",
          body: "Private eligible listings and buyback requests will share this workspace.",
        },
      ]}
    />
  );
}
