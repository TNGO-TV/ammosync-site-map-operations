import { requireAudienceAccess } from "@/lib/audience-access";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import { DealerDashboardHome } from "./dealer-dashboard-home";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dealer dashboard · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function DealerPortalShellPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer");
  const name = access.identity.displayName || access.identity.email.split("@")[0] || "there";

  return (
    <DealerDashboardHome
      dealerName={name}
      email={access.identity.email}
      signOutHref={ownerSignOutPath("/dealer")}
    />
  );
}
