import { headers } from "next/headers";
import { portalEntryPathForHost } from "@/lib/portal-hosts";
import { redirect } from "next/navigation";
import { MarketingLanding } from "./marketing-landing";

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host"))
    ?.split(",", 1)[0]
    .trim()
    .split(":", 1)[0];
  const portalEntry = portalEntryPathForHost(requestHost);
  if (portalEntry) {
    redirect(portalEntry);
  }
  const params = searchParams ? await searchParams : {};
  const query = typeof params.q === "string" ? params.q : "";
  const caliber = typeof params.caliber === "string" ? params.caliber : "All";
  return <MarketingLanding query={query} caliber={caliber} />;
}
