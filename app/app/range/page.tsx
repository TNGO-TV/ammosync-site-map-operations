import { requireAudienceAccess } from "@/lib/audience-access";
import { RangeDesk } from "./range-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "RangeSync · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  const access = await requireAudienceAccess("CONSUMER", "/app/range");
  return <RangeDesk email={access.identity.email} />;
}
