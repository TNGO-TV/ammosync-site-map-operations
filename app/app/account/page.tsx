import { requireAudienceAccess } from "@/lib/audience-access";
import { AccountDesk } from "./account-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/account");
  return <AccountDesk email={access.identity.email} name={access.identity.displayName ?? access.identity.email} />;
}
