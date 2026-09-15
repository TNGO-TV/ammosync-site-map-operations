import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vault · Consumer · AmmoSync", robots: { index: false, follow: false } };

export default function Page() {
  redirect("/app/vault");
}
