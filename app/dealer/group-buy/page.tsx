import { redirect } from "next/navigation";
import { requireAudienceAccess } from "@/lib/audience-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Batch · Dealer · AmmoSync", robots: { index: false, follow: false } };

/** Old group-buy alias — DEALER gate then redirect to live Bulk Batch. */
export default async function Page() {
  await requireAudienceAccess("DEALER", "/dealer/bulk-batch");
  redirect("/dealer/bulk-batch");
}
