import { requireAudienceAccess } from "@/lib/audience-access";
import { StoreDesk } from "./store-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Store · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/store");
  return <StoreDesk email={access.identity.email} />;
}
