import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Batch · Dealer · AmmoSync", robots: { index: false, follow: false } };

/** Old /dealer/group-buy URL — redirects only. Live path is /dealer/bulk-batch. */
export default function Page() {
  redirect("/dealer/bulk-batch");
}
