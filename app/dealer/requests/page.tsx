import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Signals · Dealer · AmmoSync", robots: { index: false, follow: false } };

export default function Page() {
  redirect("/dealer/signals");
}
