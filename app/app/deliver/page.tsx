import { requireAudienceAccess } from "@/lib/audience-access";
import { DeliverDesk } from "./deliver-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Deliver · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/deliver");
  return <DeliverDesk email={access.identity.email} />;
}
