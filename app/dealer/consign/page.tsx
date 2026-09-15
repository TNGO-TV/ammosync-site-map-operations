import { requireAudienceAccess } from "@/lib/audience-access";
import { ConsignDesk } from "./consign-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Consign · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("DEALER", "/dealer/consign");
  return <ConsignDesk email={access.identity.email} />;
}
