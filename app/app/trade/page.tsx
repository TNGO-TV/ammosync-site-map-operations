import { requireAudienceAccess } from "@/lib/audience-access";
import { TradeDesk } from "./trade-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Float · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/trade");
  return <TradeDesk email={access.identity.email} />;
}
