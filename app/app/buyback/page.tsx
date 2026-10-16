import { redirect } from "next/navigation";
import { requireAudienceAccess } from "@/lib/audience-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Buyback · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default async function Page() {
  await requireAudienceAccess("CONSUMER", "/app/buyback");
  redirect("/app");
}
