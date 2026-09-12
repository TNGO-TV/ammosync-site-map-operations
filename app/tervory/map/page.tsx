import { notFound } from "next/navigation";
import { requireOwnerUser } from "@/lib/owner-user";
import { isTervoryOwnerEmail } from "@/lib/tervory/access";
import { DealerMap } from "@/app/dealer-map/dealer-map";
export const dynamic = "force-dynamic";
export default async function OwnerDealerMapPage() {
  const user = await requireOwnerUser("/tervory/map");
  if (!isTervoryOwnerEmail(user.email)) notFound();
  return <DealerMap owner />;
}
