import { headers } from "next/headers";
import { portalEntryPathForHost } from "@/lib/portal-hosts";
import { getOwnerUser } from "@/lib/owner-user";
import { OWNER_SESSION_COOKIE } from "@/lib/owner-google-session";
import { redirect } from "next/navigation";
import { MarketingLanding } from "./marketing-landing";

export const dynamic = "force-dynamic";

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
  const cookie = requestHeaders.get("cookie") ?? "";
  if (cookie.includes(OWNER_SESSION_COOKIE) && await getOwnerUser()) {
    redirect("/app");
  }
  const params = searchParams ? await searchParams : {};
  const query = typeof params.q === "string" ? params.q : "";
  const caliber = typeof params.caliber === "string" ? params.caliber : "All";
  return <MarketingLanding query={query} caliber={caliber} />;
}
