import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DashboardShellPreview } from "./preview";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dashboard shell preview · AmmoSync",
  robots: { index: false, follow: false },
};

function isLocalHost(host: string) {
  const hostname = host.split(",")[0].trim().split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export default async function DashboardShellPreviewPage() {
  const host = (await headers()).get("host") ?? "";
  if (!isLocalHost(host)) notFound();

  return <DashboardShellPreview />;
}
