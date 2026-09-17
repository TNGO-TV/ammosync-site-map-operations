import { requireAudienceAccess } from "@/lib/audience-access";
import { PayoutsDesk } from "./payouts-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pay the shop · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/payouts");
  return <PayoutsDesk email={access.identity.email} />;
}
