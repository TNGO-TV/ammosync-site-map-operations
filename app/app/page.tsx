import { redirect } from "next/navigation";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { getOwnerUser } from "@/lib/owner-user";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Consumer app · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerAppShellPage() {
  const user = await getOwnerUser();
  if (!user) {
    redirect(ownerSignInPath("/app"));
  }

  return (
    <AudienceShell
      audience="consumer"
      user={user}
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
