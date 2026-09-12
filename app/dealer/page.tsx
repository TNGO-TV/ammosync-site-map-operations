import { redirect } from "next/navigation";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { getOwnerUser } from "@/lib/owner-user";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dealer portal · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerPortalShellPage() {
  const user = await getOwnerUser();
  if (!user) {
    redirect(ownerSignInPath("/dealer"));
  }

  return (
    <AudienceShell
      audience="dealer"
      user={user}
      title="Dealer dashboard"
      lede="Placeholder shell for dealer operations—demand intake, claim status, map presence, and fulfillment handoffs will land here."
      cards={[
        {
          label: "Demand",
          title: "Incoming interest",
          body: "Community-buy and consumer demand routed to your shop will appear here.",
        },
        {
          label: "Presence",
          title: "Map & claim",
          body: "Directory listing, claim review, and profile completeness live beside the public map.",
        },
        {
          label: "Fulfillment",
          title: "Handoffs",
          body: "FFL delivery and vault release steps will share this dealer chrome.",
        },
      ]}
    />
  );
}
