import { requireOwnerUser } from "@/lib/owner-user";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import { OperationsDashboardHome } from "./operations-dashboard-home";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Mission Control · Operations · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function OperationsHubPage() {
  const user = await requireOwnerUser("/operations");
  const name = user.displayName || user.email.split("@")[0] || "there";

  return (
    <OperationsDashboardHome
      operatorName={name}
      email={user.email}
      signOutHref={ownerSignOutPath("/operations")}
    />
  );
}
