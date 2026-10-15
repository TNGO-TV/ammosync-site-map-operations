import { headers } from "next/headers";
import { portalEntryPathForHost } from "@/lib/portal-hosts";
import { redirect } from "next/navigation";
import { MarketingLanding } from "./marketing-landing";

export default async function Home() {
  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host"))
    ?.split(",", 1)[0]
    .trim()
    .split(":", 1)[0];
  const portalEntry = portalEntryPathForHost(requestHost);
  if (portalEntry) {
    redirect(portalEntry);
  }
  return <MarketingLanding />;
}
