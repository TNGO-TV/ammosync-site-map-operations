import { headers } from "next/headers";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { getCommerceModel } from "@/lib/commerce-store";
import { resolvePurchasingContext } from "@/lib/commerce-audience";
import { portalEntryPathForHost } from "@/lib/portal-hosts";
import { isPublicPreviewVisitor } from "@/lib/public-preview";
import { requireActiveMember } from "@/lib/review";
import { getOwnerUser, requireOwnerUser } from "@/lib/owner-user";
import { redirect } from "next/navigation";
import { MarketingLanding } from "./marketing-landing";
import { WorkingModel, type WorkingModelData } from "./working-model";

export const dynamic = "force-dynamic";

export default async function Home() {
  const environment = getServerEnvironment();
  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host"))
    ?.split(",", 1)[0]
    .trim()
    .split(":", 1)[0];
  const portalEntry = portalEntryPathForHost(requestHost);
  if (portalEntry) {
    // Dedicated portal hosts: never MarketingLanding / Working Model on "/".
    // Redirect into the existing gated shell (sign-in → join).
    redirect(portalEntry);
  }
  const signedInUser = await getOwnerUser();

  if (isPublicPreviewVisitor(environment, signedInUser?.email, requestHost)) {
    return <MarketingLanding />;
  }

  const authenticatedUser = signedInUser ?? await requireOwnerUser("/");
  let initialModel: WorkingModelData | null = null;
  try {
    const member = await requireActiveMember(authenticatedUser);
    const purchasingAccount = await resolvePurchasingContext(member, null);
    initialModel = await getCommerceModel(member.id, purchasingAccount);
  } catch (error) {
    console.error("initial commerce model preload failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
  const user = {
    ...authenticatedUser,
    accessMode: "AUTHENTICATED" as const,
  };

  return (
    <WorkingModel
      initialModel={initialModel}
      reviewer={{
        displayName: user.displayName,
        email: user.email,
        accessMode: user.accessMode,
      }}
    />
  );
}
