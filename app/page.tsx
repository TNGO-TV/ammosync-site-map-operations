import { headers } from "next/headers";
import { portalEntryPathForHost } from "@/lib/portal-hosts";
import { redirect } from "next/navigation";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { isPublicPreviewVisitor } from "@/lib/public-preview";
import { getOwnerUser, requireOwnerUser } from "@/lib/owner-user";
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

  const environment = getServerEnvironment();
  const signedInUser = await getOwnerUser();

  // Anonymous marketing visitors on public-preview hosts see the shelf; a verified
  // session is a member, so it never falls into the isolated public preview.
  if (isPublicPreviewVisitor(environment, signedInUser?.email ?? null, requestHost)) {
    return <MarketingLanding query={query} caliber={caliber} />;
  }

  // Signed-in members/owners land on their audience home; everyone else signs in first.
  const user = signedInUser ?? await requireOwnerUser("/");
  if (user) {
    redirect("/app");
  }

  return <MarketingLanding query={query} caliber={caliber} />;
}
