import { requireAudienceAccess } from "@/lib/audience-access";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import { CustomerDashboardHome } from "./customer-dashboard-home";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dashboard · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerAppHomePage() {
  const access = await requireAudienceAccess("CONSUMER", "/app");
  const name = access.identity.displayName || access.identity.email.split("@")[0] || "there";

  return (
    <CustomerDashboardHome
      customerName={name}
      email={access.identity.email}
      signOutHref={ownerSignOutPath("/app")}
    />
  );
}
