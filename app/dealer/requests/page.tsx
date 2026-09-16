import { requireAudienceAccess } from "@/lib/audience-access";
import { SignalsDesk } from "./signals-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Buy signals · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/requests");
  return <SignalsDesk email={access.identity.email} />;
}
